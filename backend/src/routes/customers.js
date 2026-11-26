import express from 'express';
import Joi from 'joi';
import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Invoice from '../models/Invoice.js';
import Collection from '../models/Collection.js';
import { blockStaffWrites } from '../middleware/roles.js';
import {
  buildCustomerFinancials,
  buildSingleCustomerFinancials,
  buildCustomerPaginationMeta,
  customerListProjections,
  getTodayMidnightMs,
  indexCollectionAmountsByCustomer,
  indexInvoicesByCustomer,
  parseCustomerListQuery
} from '../utils/customerFinancials.js';

const router = express.Router();
router.use(blockStaffWrites);

const nameSort = { collation: { locale: 'en', strength: 2 }, sort: { name: 1 } };

const optionalNumber = Joi.alternatives()
  .try(Joi.number(), Joi.string())
  .allow(null, '')
  .custom((value) => {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  });

const schema = Joi.object({
  name: Joi.string().trim().min(2).required(),
  contacts: Joi.object({
    email: Joi.string()
      .allow('', null)
      .custom((value) => {
        if (value == null || value === '') return '';
        const s = String(value).trim();
        const { error } = Joi.string().email().validate(s);
        return error ? '' : s;
      }),
    phone: Joi.alternatives()
      .try(Joi.string(), Joi.number())
      .allow('', null)
      .custom((value) => {
        if (value == null || value === '') return '';
        return String(value).trim();
      })
  }).optional(),
  billingAddress: Joi.string().allow('', null),
  notes: Joi.string().allow('', null),
  manualPreviousBalance: optionalNumber,
  manualTodaysPurchase: optionalNumber,
  manualTotal: optionalNumber,
  manualReceivedAmount: optionalNumber,
  manualBalance: optionalNumber
});

function customerBaseQuery() {
  return Customer.find()
    .collation(nameSort.collation)
    .sort(nameSort.sort)
    .select(customerListProjections.fullCustomer);
}

async function loadInvoiceCollectionMaps(customerIds = null) {
  const invoiceFilter = customerIds?.length ? { customerId: { $in: customerIds } } : {};
  const collectionFilter = customerIds?.length ? { customerId: { $in: customerIds } } : {};

  const [allInvoices, allCollections] = await Promise.all([
    Invoice.find(invoiceFilter).select(customerListProjections.invoice).lean(),
    Collection.find(collectionFilter).select(customerListProjections.collection).lean()
  ]);

  return {
    invoicesByCustomer: indexInvoicesByCustomer(allInvoices),
    collectionsByCustomer: indexCollectionAmountsByCustomer(allCollections)
  };
}

async function attachFinancials(customers, customerIds = null) {
  const todayMs = getTodayMidnightMs();
  const ids = customerIds || customers.map((c) => c._id);
  const { invoicesByCustomer, collectionsByCustomer } = await loadInvoiceCollectionMaps(ids);
  return buildCustomerFinancials(
    customers,
    invoicesByCustomer,
    collectionsByCustomer,
    todayMs
  );
}

router.get('/', async (req, res) => {
  try {
    const lite = req.query.lite === '1' || req.query.lite === 'true';
    const listQuery = parseCustomerListQuery(req.query);

    if (lite) {
      const customers = await Customer.find()
        .collation(nameSort.collation)
        .sort(nameSort.sort)
        .select(customerListProjections.lite)
        .lean();
      return res.json(customers);
    }

    if (listQuery.paginated) {
      const [total, customers] = await Promise.all([
        Customer.countDocuments(),
        customerBaseQuery().skip(listQuery.skip).limit(listQuery.limit).lean()
      ]);

      const customerIds = customers.map((c) => c._id);
      const customersWithFinancials = await attachFinancials(customers, customerIds);

      return res.json({
        data: customersWithFinancials,
        ...buildCustomerPaginationMeta({
          page: listQuery.page,
          limit: listQuery.limit,
          total
        })
      });
    }

    const mongoQuery = customerBaseQuery();
    if (listQuery.legacyLimit) {
      mongoQuery.limit(listQuery.legacyLimit);
    }

    const customers = await mongoQuery.lean();
    const customersWithFinancials = await attachFinancials(customers);
    res.json(customersWithFinancials);
  } catch (error) {
    console.error('Error listing customers:', error);
    res.status(500).json({ message: 'Error fetching customers' });
  }
});

router.get('/:id/financials', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid customer ID' });
    }

    const customer = await Customer.findById(id)
      .select(customerListProjections.fullCustomer)
      .lean();
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const todayMs = getTodayMidnightMs();
    const [invoices, collections] = await Promise.all([
      Invoice.find({ customerId: id }).select(customerListProjections.invoice).lean(),
      Collection.find({ customerId: id }).select(customerListProjections.collection).lean()
    ]);

    const customerWithFinancials = buildSingleCustomerFinancials(
      customer,
      invoices,
      collections,
      todayMs
    );

    res.json({
      ...customerWithFinancials,
      invoices: invoices.sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)),
      collections: collections.sort((a, b) => new Date(b.paymentDate) - new Date(a.paymentDate))
    });
  } catch (error) {
    console.error('Error fetching customer financials:', error);
    res.status(500).json({ message: 'Error fetching customer financials' });
  }
});

router.post('/import', async (req, res) => {
  try {
    const items = req.body?.customers;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'customers array is required' });
    }
    if (items.length > 200) {
      return res.status(400).json({ message: 'Maximum 200 customers per request; send multiple batches' });
    }

    const failures = [];
    const toInsert = [];
    for (let i = 0; i < items.length; i++) {
      const { error, value } = schema.validate(items[i]);
      if (error) {
        failures.push({ index: i, name: items[i]?.name, message: error.message });
        continue;
      }
      toInsert.push(value);
    }

    let created = 0;
    if (toInsert.length) {
      try {
        const docs = await Customer.insertMany(toInsert, { ordered: false });
        created = docs.length;
      } catch (err) {
        if (err.insertedDocs?.length) {
          created = err.insertedDocs.length;
        }
        if (err.writeErrors?.length) {
          for (const we of err.writeErrors) {
            const idx = we.index;
            failures.push({
              index: idx,
              name: toInsert[idx]?.name,
              message: we.errmsg || we.message || 'Insert failed'
            });
          }
        } else if (!created) {
          throw err;
        }
      }
    }

    res.status(201).json({ created, failed: failures.length, failures: failures.slice(0, 20) });
  } catch (error) {
    console.error('Error importing customers:', error);
    res.status(500).json({ message: 'Error importing customers' });
  }
});

router.post('/', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const customer = await Customer.create(value);
  res.status(201).json(customer);
});

router.put('/:id', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const customer = await Customer.findByIdAndUpdate(req.params.id, value, { new: true });
  res.json(customer);
});

router.delete('/:id', async (req, res) => {
  await Customer.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

export default router;