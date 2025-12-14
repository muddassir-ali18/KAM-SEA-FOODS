import express from 'express';
import Joi from 'joi';
import Purchase from '../models/Purchase.js';

const router = express.Router();

const itemSchema = Joi.object({
  productId: Joi.string().allow(null, ''),
  description: Joi.string().allow('', null),
  qty: Joi.number().min(0.01).required(),
  price: Joi.number().min(0).required(),
  expense: Joi.number().min(0).default(0)
});

const purchaseSchema = Joi.object({
  supplier: Joi.string().min(1).required(),
  items: Joi.array().items(itemSchema).min(1).required(),
  invoiceNumber: Joi.string().allow('', null),
  purchaseDate: Joi.date(),
  paymentMethod: Joi.string().valid('cash', 'card', 'bank', 'online', 'credit'),
  paymentStatus: Joi.string().valid('paid', 'pending', 'partial'),
  notes: Joi.string().allow('', null),
  totals: Joi.object({
    subtotal: Joi.number().min(0).optional(),
    expense: Joi.number().min(0).optional(),
    total: Joi.number().min(0).optional(),
    paid: Joi.number().min(0).optional(),
    balance: Joi.number().min(0).optional()
  }).optional()
});

router.get('/', async (_req, res) => {
  const purchases = await Purchase.find().sort({ purchaseDate: -1, createdAt: -1 }).lean();
  res.json(purchases);
});

router.get('/:id', async (req, res) => {
  const purchase = await Purchase.findById(req.params.id).lean();
  if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
  res.json(purchase);
});

router.post('/', async (req, res) => {
  const { error, value } = purchaseSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  // Convert purchaseDate string to Date object if provided
  if (value.purchaseDate && typeof value.purchaseDate === 'string') {
    value.purchaseDate = new Date(value.purchaseDate);
  }
  
  // Auto-generate invoice number if not provided
  if (!value.invoiceNumber || value.invoiceNumber.trim() === '') {
    // Get the count of purchases to generate a sequential number
    const count = await Purchase.countDocuments();
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const sequence = String(count + 1).padStart(4, '0');
    value.invoiceNumber = `PUR-${year}${month}${day}-${sequence}`;
  }
  
  // Calculate totals with expense subtracted from subtotal
  const subtotal = value.items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const expense = value.items.reduce((sum, i) => sum + (i.expense || 0), 0);
  const total = Math.max(subtotal - expense, 0);
  const paid = value.totals?.paid || 0;
  const balance = Math.max(total - paid, 0);
  
  const totals = { subtotal, expense, total, paid, balance };
  
  const purchase = await Purchase.create({ ...value, totals });
  res.status(201).json(purchase);
});

router.put('/:id', async (req, res) => {
  const { error, value } = purchaseSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  // Convert purchaseDate string to Date object if provided
  if (value.purchaseDate && typeof value.purchaseDate === 'string') {
    value.purchaseDate = new Date(value.purchaseDate);
  }
  
  // Calculate totals with expense subtracted from subtotal
  const subtotal = value.items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const expense = value.items.reduce((sum, i) => sum + (i.expense || 0), 0);
  const total = Math.max(subtotal - expense, 0);
  const paid = value.totals?.paid || 0;
  const balance = Math.max(total - paid, 0);
  
  const totals = { subtotal, expense, total, paid, balance };
  
  const purchase = await Purchase.findByIdAndUpdate(
    req.params.id,
    { ...value, totals },
    { new: true }
  );
  if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
  res.json(purchase);
});

router.delete('/:id', async (req, res) => {
  const purchase = await Purchase.findByIdAndDelete(req.params.id);
  if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
  res.json({ ok: true });
});

export default router;

