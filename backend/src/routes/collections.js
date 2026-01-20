import express from 'express';
import Collection from '../models/Collection.js';
import Customer from '../models/Customer.js';
import Invoice from '../models/Invoice.js';
import { authMiddleware } from '../middleware/auth.js';
import Joi from 'joi';

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

const collectionSchema = Joi.object({
  customerId: Joi.string().required(),
  amount: Joi.number().min(0).required(),
  paymentDate: Joi.date().optional(),
  paymentMethod: Joi.string().valid('cash', 'bank', 'upi', 'cheque', 'other').optional(),
  notes: Joi.string().allow('').optional(),
  invoiceId: Joi.string().allow(null, '').optional()
});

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
router.post('/', async (req, res) => {
  try {
    const { error, value } = collectionSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    // Verify customer exists
    const customer = await Customer.findById(value.customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    // Verify invoice exists if provided (and not empty string)
    if (value.invoiceId && typeof value.invoiceId === 'string' && value.invoiceId.trim() !== '') {
      const invoice = await Invoice.findById(value.invoiceId);
      if (!invoice) {
        return res.status(404).json({ message: 'Invoice not found' });
      }
    }

    // Create collection with enteredBy from authenticated user
    const collectionData = {
      customerId: value.customerId,
      amount: value.amount,
      paymentDate: value.paymentDate ? new Date(value.paymentDate) : new Date(),
      paymentMethod: value.paymentMethod || 'cash',
      notes: value.notes || '',
      enteredBy: req.user.id
    };

    // Only add invoiceId if it's provided and not empty
    if (value.invoiceId && value.invoiceId.trim() !== '') {
      collectionData.invoiceId = value.invoiceId;
    }

    const collection = new Collection(collectionData);
    await collection.save();

    // Calculate customer's current previous balance
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const invoices = await Invoice.find({ customerId: value.customerId }).lean();
    const previousInvoices = invoices.filter(
      inv => new Date(inv.issuedAt) < today
    );
    const calculatedPreviousBalance = previousInvoices.reduce(
      (sum, inv) => sum + (inv.totals?.balance || 0),
      0
    );
    
    // Get current previous balance (manual or calculated)
    const currentPreviousBalance = customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
      ? customer.manualPreviousBalance
      : calculatedPreviousBalance;
    
    // Deduct collection amount from previous balance
    const newPreviousBalance = Math.max(currentPreviousBalance - value.amount, 0);
    customer.manualPreviousBalance = newPreviousBalance;
    
    // Also update received amount for tracking
    const currentReceived = customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
      ? customer.manualReceivedAmount
      : customer.receivedAmount || 0;
    const newReceivedAmount = currentReceived + value.amount;
    customer.manualReceivedAmount = newReceivedAmount;
    
    // Recalculate total balance
    const currentTotal = customer.manualTotal !== null && customer.manualTotal !== undefined
      ? customer.manualTotal
      : customer.total || 0;
    const newBalance = Math.max(currentTotal - newReceivedAmount, 0);
    customer.manualBalance = newBalance;
    
    await customer.save();

    // If collection is for a specific invoice, update invoice paid amount
    if (value.invoiceId && typeof value.invoiceId === 'string' && value.invoiceId.trim() !== '') {
      const invoice = await Invoice.findById(value.invoiceId);
      if (invoice) {
        const currentPaid = invoice.totals?.paid || 0;
        const newPaid = currentPaid + value.amount;
        const invoiceTotal = invoice.totals?.total || 0;
        const newInvoiceBalance = Math.max(invoiceTotal - newPaid, 0);
        
        invoice.totals = {
          ...invoice.totals,
          paid: newPaid,
          balance: newInvoiceBalance
        };
        
        await invoice.save();
      }
    }

    // Populate and return
    const populatedCollection = await Collection.findById(collection._id)
      .populate('customerId', 'name contacts')
      .populate('enteredBy', 'username role')
      .populate('invoiceId', 'billNumber')
      .lean();

    res.status(201).json(populatedCollection);
  } catch (err) {
    console.error('Error creating collection:', err);
    console.error('Error details:', {
      message: err.message,
      stack: err.stack,
      body: req.body
    });
    res.status(500).json({ 
      message: 'Failed to create collection',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
});

// PUT /collections/:id - Update a collection
router.put('/:id', async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id);
    if (!collection) {
      return res.status(404).json({ message: 'Collection not found' });
    }

    const { error, value } = collectionSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    // Calculate amount difference for customer update
    const amountDiff = value.amount - collection.amount;

    // Update collection
    Object.assign(collection, {
      ...value,
      paymentDate: value.paymentDate ? new Date(value.paymentDate) : collection.paymentDate
    });
    await collection.save();

    // Update customer's previous balance and received amount
    if (amountDiff !== 0) {
      const customer = await Customer.findById(collection.customerId);
      if (customer) {
        // Calculate current previous balance
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const invoices = await Invoice.find({ customerId: collection.customerId }).lean();
        const previousInvoices = invoices.filter(
          inv => new Date(inv.issuedAt) < today
        );
        const calculatedPreviousBalance = previousInvoices.reduce(
          (sum, inv) => sum + (inv.totals?.balance || 0),
          0
        );
        
        const currentPreviousBalance = customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
          ? customer.manualPreviousBalance
          : calculatedPreviousBalance;
        
        // Adjust previous balance by the amount difference
        const newPreviousBalance = Math.max(currentPreviousBalance - amountDiff, 0);
        customer.manualPreviousBalance = newPreviousBalance;
        
        // Update received amount
        const currentReceived = customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
          ? customer.manualReceivedAmount
          : customer.receivedAmount || 0;
        const newReceivedAmount = currentReceived + amountDiff;
        customer.manualReceivedAmount = newReceivedAmount;
        
        // Recalculate balance
        const currentTotal = customer.manualTotal !== null && customer.manualTotal !== undefined
          ? customer.manualTotal
          : customer.total || 0;
        const newBalance = Math.max(currentTotal - newReceivedAmount, 0);
        customer.manualBalance = newBalance;
        
        await customer.save();
      }
    }

    // Populate and return
    const populatedCollection = await Collection.findById(collection._id)
      .populate('customerId', 'name contacts')
      .populate('enteredBy', 'username role')
      .populate('invoiceId', 'billNumber')
      .lean();

    res.json(populatedCollection);
  } catch (err) {
    console.error('Error updating collection:', err);
    res.status(500).json({ message: 'Failed to update collection' });
  }
});

// DELETE /collections/:id - Delete a collection
router.delete('/:id', async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id);
    if (!collection) {
      return res.status(404).json({ message: 'Collection not found' });
    }

    // Restore customer's previous balance and received amount
    const customer = await Customer.findById(collection.customerId);
    if (customer) {
      // Calculate current previous balance
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const invoices = await Invoice.find({ customerId: collection.customerId }).lean();
      const previousInvoices = invoices.filter(
        inv => new Date(inv.issuedAt) < today
      );
      const calculatedPreviousBalance = previousInvoices.reduce(
        (sum, inv) => sum + (inv.totals?.balance || 0),
        0
      );
      
      const currentPreviousBalance = customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
        ? customer.manualPreviousBalance
        : calculatedPreviousBalance;
      
      // Restore previous balance (add back the collection amount)
      const newPreviousBalance = currentPreviousBalance + collection.amount;
      customer.manualPreviousBalance = newPreviousBalance;
      
      // Update received amount (subtract the collection amount)
      const currentReceived = customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
        ? customer.manualReceivedAmount
        : customer.receivedAmount || 0;
      
      const newReceivedAmount = Math.max(currentReceived - collection.amount, 0);
      customer.manualReceivedAmount = newReceivedAmount;
      
      // Recalculate balance
      const currentTotal = customer.manualTotal !== null && customer.manualTotal !== undefined
        ? customer.manualTotal
        : customer.total || 0;
      const newBalance = Math.max(currentTotal - newReceivedAmount, 0);
      customer.manualBalance = newBalance;
      
      await customer.save();
    }

    // If collection was for an invoice, update invoice
    if (collection.invoiceId) {
      const invoice = await Invoice.findById(collection.invoiceId);
      if (invoice) {
        const currentPaid = invoice.totals?.paid || 0;
        const newPaid = Math.max(currentPaid - collection.amount, 0);
        const invoiceTotal = invoice.totals?.total || 0;
        const newInvoiceBalance = Math.max(invoiceTotal - newPaid, 0);
        
        invoice.totals = {
          ...invoice.totals,
          paid: newPaid,
          balance: newInvoiceBalance
        };
        
        await invoice.save();
      }
    }

    await Collection.findByIdAndDelete(req.params.id);
    res.json({ message: 'Collection deleted successfully' });
  } catch (err) {
    console.error('Error deleting collection:', err);
    res.status(500).json({ message: 'Failed to delete collection' });
  }
});

export default router;

