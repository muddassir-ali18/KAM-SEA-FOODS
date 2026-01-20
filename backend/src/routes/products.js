import express from 'express';
import Joi from 'joi';
import Product from '../models/Product.js';

const router = express.Router();

const schema = Joi.object({
  name: Joi.string().min(2).required(),
  price: Joi.number().positive().required(),
  supplierName: Joi.string().allow('', null).optional().trim().default(''),
  measurementUnit: Joi.string().valid('kg', 'g', 'l', 'ml', 'pcs', 'box', 'pack', 'other').default('kg')
});

router.get('/', async (_req, res) => {
  const products = await Product.find().lean();
  res.json(products);
});

router.post('/', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  const product = await Product.create(value);
  res.status(201).json(product);
});

router.put('/:id', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  const product = await Product.findByIdAndUpdate(req.params.id, value, { new: true });
  res.json(product);
});

router.delete('/:id', async (req, res) => {
  await Product.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

export default router;

