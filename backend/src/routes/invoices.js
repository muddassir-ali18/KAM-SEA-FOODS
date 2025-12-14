import express from 'express';
import Joi from 'joi';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';

const router = express.Router();

const itemSchema = Joi.object({
  productId: Joi.string().allow(null, ''),
  description: Joi.string().allow('', null),
  qty: Joi.number().positive().required(),
  price: Joi.number().positive().required()
});

const invoiceSchema = Joi.object({
  customerId: Joi.string().required(),
  items: Joi.array().items(itemSchema).min(1).required(),
  status: Joi.string().valid('draft', 'sent', 'paid', 'partial', 'overdue'),
  issuedAt: Joi.date(),
  dueAt: Joi.date(),
  billNumber: Joi.string().allow('', null),
  box: Joi.string().allow('', null),
  expense: Joi.number().min(0).default(0),
  paid: Joi.number().min(0).default(0)
});

// Schema for PUT requests (allows empty items array for status-only updates)
const invoiceUpdateSchema = Joi.object({
  customerId: Joi.string().required(),
  items: Joi.array().items(itemSchema).min(0).allow(null).optional(),
  status: Joi.string().valid('draft', 'sent', 'paid', 'partial', 'overdue'),
  issuedAt: Joi.date(),
  dueAt: Joi.date(),
  billNumber: Joi.string().allow('', null),
  box: Joi.string().allow('', null),
  expense: Joi.number().min(0).default(0),
  paid: Joi.number().min(0).optional()
});

router.get('/', async (_req, res) => {
  const invoices = await Invoice.find()
    .populate('customerId', 'name')
    .populate('createdBy', 'username role')
    .lean();
  // Ensure items are included in the response
  res.json(invoices);
});

router.post('/', async (req, res) => {
  const { error, value } = invoiceSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const totals = calcTotals(value.items, value.expense || 0);
  
  // If paid amount is provided, set it in totals
  const paidAmount = value.paid || 0;
  totals.paid = paidAmount;
  totals.balance = Math.max(totals.total - paidAmount, 0);
  totals.totalBalance = totals.balance;
  
  // If status is not provided, determine it based on paid amount
  if (!value.status) {
    if (paidAmount >= totals.total) {
      value.status = 'paid';
      totals.paid = totals.total;
      totals.balance = 0;
    } else if (paidAmount > 0) {
      value.status = 'partial';
    } else {
      value.status = 'sent';
    }
  } else if (value.status === 'paid') {
    // If status is explicitly set to paid, ensure paid = total
    totals.paid = totals.total;
    totals.balance = 0;
  }
  
  // Get user ID from auth middleware
  const userId = req.user?.id;
  const invoice = await Invoice.create({ ...value, totals, createdBy: userId });
  const populatedInvoice = await Invoice.findById(invoice._id)
    .populate('customerId', 'name')
    .populate('createdBy', 'username role')
    .lean();
  res.status(201).json(populatedInvoice);
});

router.put('/:id', async (req, res) => {
  const { error, value } = invoiceUpdateSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  // Get existing invoice to preserve paid amount and check status change
  const existingInvoice = await Invoice.findById(req.params.id);
  if (!existingInvoice) return res.status(404).json({ message: 'Invoice not found' });
  
  // Recalculate totals from items (in case items changed)
  // But if items array is empty or invalid, use existing totals
  const expense = value.expense !== undefined ? (value.expense || 0) : (existingInvoice.expense || 0);
  let totals;
  if (value.items && value.items.length > 0) {
    const newTotals = calcTotals(value.items, expense);
    totals = {
      subtotal: newTotals.subtotal,
      total: newTotals.total,
      expense: newTotals.expense,
      balance: newTotals.balance,
      paid: existingInvoice.totals?.paid || 0,
      totalBalance: newTotals.totalBalance
    };
  } else {
    // Use existing totals if items not provided or empty (status-only update)
    const newTotals = calcTotals(existingInvoice.items || [], expense);
    totals = {
      subtotal: newTotals.subtotal,
      total: newTotals.total,
      expense: newTotals.expense,
      balance: newTotals.balance,
      paid: existingInvoice.totals?.paid || 0,
      totalBalance: newTotals.totalBalance
    };
  }
  
  const previousStatus = existingInvoice.status;
  const newStatus = value.status || existingInvoice.status;
  
  // If status is changed to "paid", reset balance to 0 and set paid = total
  if (newStatus === 'paid') {
    totals.paid = totals.total;
    totals.balance = 0;
  } else if (newStatus === 'partial') {
    // If status is "partial", use the provided paid amount or existing paid amount
    if (value.paid !== undefined) {
      totals.paid = Math.min(value.paid, totals.total); // Can't pay more than total
      totals.balance = Math.max(totals.total - totals.paid, 0);
    } else {
      // If no paid amount provided, preserve existing paid amount
      totals.paid = existingInvoice.totals?.paid || 0;
      totals.balance = Math.max(totals.total - totals.paid, 0);
    }
  } else if (previousStatus === 'paid' && newStatus !== 'paid') {
    // If changing FROM "paid" to something else, recalculate based on payments
    // But preserve the paid amount that was set when it was marked as paid
    totals.paid = existingInvoice.totals?.paid || totals.total;
    totals.balance = Math.max(totals.total - totals.paid, 0);
  } else {
    // Preserve existing paid amount, or use 0 if not set
    totals.paid = existingInvoice.totals?.paid || 0;
    totals.balance = Math.max(totals.total - totals.paid, 0);
  }
  
  // Ensure status is set
  if (!value.status) {
    value.status = existingInvoice.status;
  }
  
  const invoice = await Invoice.findByIdAndUpdate(
    req.params.id,
    { ...value, totals },
    { new: true }
  );
  res.json(invoice);
});

router.delete('/:id', async (req, res) => {
  await Invoice.findByIdAndDelete(req.params.id);
  await Payment.deleteMany({ invoiceId: req.params.id });
  res.json({ ok: true });
});

router.post('/:id/payments', async (req, res) => {
  const paymentSchema = Joi.object({
    amount: Joi.number().positive().required(),
    method: Joi.string().valid('cash', 'card', 'bank', 'online').default('cash'),
    paidAt: Joi.date()
  });
  const { error, value } = paymentSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const payment = await Payment.create({ invoiceId: req.params.id, ...value });
  await recomputeTotals(req.params.id);
  res.status(201).json(payment);
});

async function recomputeTotals(invoiceId) {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) return;
  const payments = await Payment.aggregate([
    { $match: { invoiceId: invoice._id } },
    { $group: { _id: null, amount: { $sum: '$amount' } } }
  ]);
  const paid = payments[0]?.amount || 0;
  invoice.totals.paid = paid;
  invoice.totals.balance = Math.max(invoice.totals.total - paid, 0);
  await invoice.save();
}

function calcTotals(items, expense = 0) {
  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const total = subtotal; // Total before expenses
  const balance = Math.max(total - expense, 0); // Balance after expenses
  const totalBalance = balance; // Total balance (will be updated with paid amount)
  return { subtotal, total, expense, balance, paid: 0, totalBalance };
}

export default router;

