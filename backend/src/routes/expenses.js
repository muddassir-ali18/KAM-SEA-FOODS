import express from 'express';
import Joi from 'joi';
import Expense from '../models/Expense.js';

const router = express.Router();

const schema = Joi.object({
  category: Joi.string().required(),
  vendor: Joi.string().allow('', null),
  amount: Joi.number().positive().required(),
  notes: Joi.string().allow('', null),
  occurredAt: Joi.date()
});

router.get('/', async (_req, res) => {
  const expenses = await Expense.find().sort({ occurredAt: -1, createdAt: -1 }).lean();
  res.json(expenses);
});

router.post('/', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const expense = await Expense.create(value);
  res.status(201).json(expense);
});

router.put('/:id', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const expense = await Expense.findByIdAndUpdate(req.params.id, value, { new: true });
  res.json(expense);
});

router.delete('/:id', async (req, res) => {
  await Expense.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

export default router;

