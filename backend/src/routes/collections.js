import express from 'express';
import Collection from '../models/Collection.js';
import Customer from '../models/Customer.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireBusinessAccess } from '../middleware/roles.js';
import Joi from 'joi';
import { collectionAppliedAmount } from '../utils/customerFinancials.js';
import {
  assertCollectionCustomerIdUnchanged,
  ownershipValidationFailureResponse,
  validateLinkedCollectionInvoice
} from '../utils/collectionOwnership.js';
import { planLinkedCollectionPutInvoiceDeltas } from '../utils/invoiceFinancials.js';
import { InvoiceVersionConflictError } from '../utils/invoicePaidDeltaAtomic.js';
import { CollectionVersionConflictError } from '../utils/collectionVersionConflict.js';
import { CustomerVersionConflictError } from '../utils/customerFinancialConcurrency.js';
import {
  deleteCollectionFinancialSequential,
  deleteCollectionFinancialTransactional,
  putCollectionFinancialSequential,
  putCollectionFinancialTransactional
} from '../utils/collectionFinancialTransaction.js';
import {
  assertCollectionFinancialMutationsAllowed,
  runCollectionFinancialTransaction,
  TransactionsNotAvailableError,
  useCollectionFinancialTransactionPath
} from '../utils/collectionTransactionConfig.js';
import {
  hashCollectionCreatePayload,
  IdempotencyPayloadConflictError,
  normalizeInvoiceIdForHash,
  parseIdempotencyKeyHeader,
  postCollectionWithFinancials
} from '../utils/collectionIdempotency.js';
import {
  normalizeReceiptReference,
  ReceiptReferenceConflictError,
  ReceiptReferenceInvalidError
} from '../utils/receiptIdentity.js';
import { HistoricalPaidReceiptMutationBlockedError } from '../utils/invoiceReceiptMutationGuard.js';
import { UnexplainedStoredInvoicePaidError } from '../utils/invoiceCanonicalFinancials.js';
import { InvoiceNotFoundError } from '../utils/invoiceReceiptCoordination.js';

const router = express.Router();

router.use(authMiddleware);

const collectionSchema = Joi.object({
  customerId: Joi.string().required(),
  amount: Joi.number().min(0).required(),
  discount: Joi.number().min(0).optional().default(0),
  paymentDate: Joi.date().optional(),
  paymentMethod: Joi.string().valid('cash', 'bank', 'upi', 'cheque', 'other').optional(),
  notes: Joi.string().allow('').optional(),
  invoiceId: Joi.string().allow(null, '').optional(),
  receiptReference: Joi.string().trim().max(128).allow(null, '').optional()
});

function normalizeInvoiceId(invoiceId) {
  if (invoiceId == null || invoiceId === '') return null;
  const s = String(invoiceId).trim();
  return s === '' ? null : s;
}

function assertDiscountWithinAmount(amount, discount = 0) {
  const d = Number(discount) || 0;
  const a = Number(amount) || 0;
  if (d > a) {
    return 'Discount cannot be greater than amount';
  }
  return null;
}

function handleCollectionRouteError(res, err, context = 'collection operation') {
  if (err instanceof InvoiceVersionConflictError) {
    return res.status(409).json({ message: err.message });
  }
  if (err instanceof IdempotencyPayloadConflictError) {
    return res.status(409).json({ message: err.message });
  }
  if (err instanceof CollectionVersionConflictError) {
    return res.status(409).json({ message: err.message });
  }
  if (err instanceof CustomerVersionConflictError) {
    return res.status(409).json({ message: err.message });
  }
  if (err instanceof TransactionsNotAvailableError) {
    return res.status(503).json({ message: err.message });
  }
  if (err instanceof ReceiptReferenceConflictError) {
    return res.status(409).json({ message: err.message });
  }
  if (err instanceof ReceiptReferenceInvalidError) {
    return res.status(400).json({ message: err.message });
  }
  if (err instanceof InvoiceNotFoundError || err.statusCode === 404) {
    return res.status(404).json({ message: err.message });
  }
  if (
    err instanceof HistoricalPaidReceiptMutationBlockedError ||
    err instanceof UnexplainedStoredInvoicePaidError
  ) {
    return res.status(409).json({ message: err.message });
  }
  console.error(`Error during ${context}:`, err);
  return res.status(500).json({
    message: `Failed to complete ${context}`,
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
}

// GET /collections - Get all collections with filters
router.get('/', async (req, res) => {
  try {
    const { customerId, startDate, endDate, enteredBy } = req.query;

    const filter = {};
    if (customerId) filter.customerId = customerId;
    if (enteredBy) filter.enteredBy = enteredBy;
    if (startDate || endDate) {
      filter.paymentDate = {};
      if (startDate) filter.paymentDate.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filter.paymentDate.$lte = end;
      }
    }

    const collections = await Collection.find(filter)
      .populate('customerId', 'name contacts')
      .populate('enteredBy', 'username role')
      .populate('invoiceId', 'billNumber')
      .sort({ paymentDate: -1, createdAt: -1 })
      .lean();

    res.json(collections);
  } catch (err) {
    console.error('Error fetching collections:', err);
    res.status(500).json({ message: 'Failed to fetch collections' });
  }
});

// GET /collections/:id - Get a single collection
router.get('/:id', async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id)
      .populate('customerId', 'name contacts billingAddress')
      .populate('enteredBy', 'username role')
      .populate('invoiceId', 'billNumber totals')
      .lean();

    if (!collection) {
      return res.status(404).json({ message: 'Collection not found' });
    }

    res.json(collection);
  } catch (err) {
    console.error('Error fetching collection:', err);
    res.status(500).json({ message: 'Failed to fetch collection' });
  }
});

// POST /collections - Create a new collection
router.post('/', requireBusinessAccess, async (req, res) => {
  try {
    const { error, value } = collectionSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }
    const discountErr = assertDiscountWithinAmount(value.amount, value.discount);
    if (discountErr) return res.status(400).json({ message: discountErr });

    const appliedAmount = collectionAppliedAmount(value);

    const customer = await Customer.findById(value.customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const ownershipCheck = await validateLinkedCollectionInvoice(
      value.customerId,
      value.invoiceId
    );
    if (!ownershipCheck.ok) {
      return ownershipValidationFailureResponse(res, ownershipCheck);
    }

    const collectionData = {
      customerId: value.customerId,
      amount: value.amount,
      discount: value.discount ?? 0,
      paymentDate: value.paymentDate ? new Date(value.paymentDate) : new Date(),
      paymentMethod: value.paymentMethod || 'cash',
      notes: value.notes || '',
      enteredBy: req.user.id,
      invoiceId: normalizeInvoiceId(value.invoiceId),
      receiptReference: normalizeReceiptReference(value.receiptReference)
    };

    const linkedInvoiceId = normalizeInvoiceId(value.invoiceId);

    const idempotencyParsed = parseIdempotencyKeyHeader(req.get('Idempotency-Key'));
    if (idempotencyParsed.error) {
      return res.status(400).json({ message: idempotencyParsed.error });
    }

    const requestHash = idempotencyParsed.key
      ? hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(value.invoiceId))
      : null;

    const { collection, replay } = await postCollectionWithFinancials({
      collectionData,
      appliedAmount,
      linkedInvoiceId,
      idempotencyKey: idempotencyParsed.key,
      requestHash
    });

    const populatedCollection = await Collection.findById(collection._id)
      .populate('customerId', 'name contacts')
      .populate('enteredBy', 'username role')
      .populate('invoiceId', 'billNumber')
      .lean();

    res.status(replay ? 200 : 201).json(populatedCollection);
  } catch (err) {
    return handleCollectionRouteError(res, err, 'collection creation');
  }
});

// PUT /collections/:id - Update a collection
router.put('/:id', requireBusinessAccess, async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id);
    if (!collection) {
      return res.status(404).json({ message: 'Collection not found' });
    }

    const { error, value } = collectionSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }
    const discountErr = assertDiscountWithinAmount(value.amount, value.discount);
    if (discountErr) return res.status(400).json({ message: discountErr });

    const oldInvoiceId = normalizeInvoiceId(collection.invoiceId);
    const newInvoiceId = normalizeInvoiceId(value.invoiceId);

    const oldApplied = collectionAppliedAmount(collection);
    const newApplied = collectionAppliedAmount({
      amount: value.amount,
      discount: value.discount ?? collection.discount ?? 0
    });
    const amountDiff = newApplied - oldApplied;

    const customerGuard = assertCollectionCustomerIdUnchanged(
      collection.customerId,
      value.customerId
    );
    if (!customerGuard.ok) {
      return ownershipValidationFailureResponse(res, customerGuard);
    }

    const ownershipCheck = await validateLinkedCollectionInvoice(
      collection.customerId,
      value.invoiceId
    );
    if (!ownershipCheck.ok) {
      return ownershipValidationFailureResponse(res, ownershipCheck);
    }

    const invoiceDeltas = planLinkedCollectionPutInvoiceDeltas(
      oldInvoiceId,
      newInvoiceId,
      oldApplied,
      newApplied
    );

    const updates = {
      customerId: value.customerId,
      amount: value.amount,
      discount: value.discount ?? 0,
      paymentMethod: value.paymentMethod || collection.paymentMethod || 'cash',
      notes: value.notes ?? '',
      paymentDate: value.paymentDate ? new Date(value.paymentDate) : collection.paymentDate,
      invoiceId: normalizeInvoiceId(value.invoiceId)
    };

    const expectedVersion = collection.__v;

    await assertCollectionFinancialMutationsAllowed();

    if (useCollectionFinancialTransactionPath()) {
      await runCollectionFinancialTransaction((session) =>
        putCollectionFinancialTransactional({
          collectionId: collection._id,
          expectedVersion,
          updates,
          amountDiff,
          invoiceDeltas,
          session
        })
      );
    } else {
      await putCollectionFinancialSequential({
        collectionId: collection._id,
        expectedVersion,
        updates,
        amountDiff,
        invoiceDeltas
      });
    }

    const populatedCollection = await Collection.findById(collection._id)
      .populate('customerId', 'name contacts')
      .populate('enteredBy', 'username role')
      .populate('invoiceId', 'billNumber')
      .lean();

    res.json(populatedCollection);
  } catch (err) {
    return handleCollectionRouteError(res, err, 'collection update');
  }
});

// DELETE /collections/:id - Delete a collection
router.delete('/:id', requireBusinessAccess, async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id);
    if (!collection) {
      return res.status(404).json({ message: 'Collection not found' });
    }

    const applied = collectionAppliedAmount(collection);
    const linkedInvoiceId = normalizeInvoiceId(collection.invoiceId);

    await assertCollectionFinancialMutationsAllowed();

    if (useCollectionFinancialTransactionPath()) {
      await runCollectionFinancialTransaction((session) =>
        deleteCollectionFinancialTransactional(collection, applied, linkedInvoiceId, session)
      );
    } else {
      await deleteCollectionFinancialSequential(collection, applied, linkedInvoiceId);
    }

    res.json({ message: 'Collection deleted successfully' });
  } catch (err) {
    return handleCollectionRouteError(res, err, 'collection deletion');
  }
});

export default router;