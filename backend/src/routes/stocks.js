import express from 'express';
import Joi from 'joi';
import Stock from '../models/Stock.js';
import Product from '../models/Product.js';

const router = express.Router();

const stockSchema = Joi.object({
  productId: Joi.string().required(),
  supplierName: Joi.string().min(1).required().trim(),
  quantity: Joi.number().min(0).required(),
  unit: Joi.string().valid('kg', 'g', 'l', 'ml', 'pcs', 'box', 'pack', 'other').default('kg'),
  location: Joi.string().allow('', null),
  minStockLevel: Joi.number().min(0).default(0),
  maxStockLevel: Joi.number().min(0).allow(null),
  notes: Joi.string().allow('', null)
});

// GET all stocks with product details
router.get('/', async (_req, res) => {
  try {
    const stocks = await Stock.find()
      .sort({ createdAt: -1 })
      .populate({
        path: 'productId',
        select: 'name price supplierName measurementUnit',
        options: { lean: true }
      })
      .populate({
        path: 'purchaseId',
        select: 'supplier invoiceNumber purchaseDate',
        options: { lean: true }
      })
      .lean();
    
    // Handle cases where product might be deleted but stock still exists
    const stocksWithProducts = stocks.map(stock => {
      // If productId is null or product doesn't exist, set it to null
      if (!stock.productId || (typeof stock.productId === 'object' && !stock.productId._id)) {
        stock.productId = null;
      }
      return stock;
    });
    
    res.json(stocksWithProducts);
  } catch (error) {
    console.error('Error loading stocks:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      message: 'Failed to load stocks', 
      error: error.message,
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// GET single stock by ID
router.get('/:id', async (req, res) => {
  try {
    const stock = await Stock.findById(req.params.id)
      .populate('productId', 'name price')
      .lean();
    if (!stock) {
      return res.status(404).json({ message: 'Stock not found' });
    }
    res.json(stock);
  } catch (error) {
    console.error('Error loading stock:', error);
    res.status(500).json({ message: 'Failed to load stock', error: error.message });
  }
});

// POST create new stock
router.post('/', async (req, res) => {
  try {
    const { error, value } = stockSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.message });
    }
    
    // Get product name from productId if not provided
    if (value.productId) {
      const product = await Product.findById(value.productId);
      if (!product) {
        return res.status(400).json({ message: 'Product not found' });
      }
    }
    
    // Check if stock already exists for this product
    const existingStock = await Stock.findOne({ productId: value.productId });
    if (existingStock) {
      return res.status(400).json({ message: 'Stock entry already exists for this product' });
    }
    
    const stock = await Stock.create(value);
    const populatedStock = await Stock.findById(stock._id)
      .populate('productId', 'name price')
      .lean();
    res.status(201).json(populatedStock);
  } catch (error) {
    console.error('Error creating stock:', error);
    res.status(500).json({ message: 'Failed to create stock', error: error.message });
  }
});

// PUT update stock
router.put('/:id', async (req, res) => {
  try {
    const { error, value } = stockSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.message });
    }
    
    const stock = await Stock.findByIdAndUpdate(
      req.params.id,
      value,
      { new: true, runValidators: true }
    )
      .populate('productId', 'name price')
      .lean();
    
    if (!stock) {
      return res.status(404).json({ message: 'Stock not found' });
    }
    
    res.json(stock);
  } catch (error) {
    console.error('Error updating stock:', error);
    res.status(500).json({ message: 'Failed to update stock', error: error.message });
  }
});

// DELETE stock
router.delete('/:id', async (req, res) => {
  try {
    const stock = await Stock.findByIdAndDelete(req.params.id);
    if (!stock) {
      return res.status(404).json({ message: 'Stock not found' });
    }
    res.json({ message: 'Stock deleted successfully', ok: true });
  } catch (error) {
    console.error('Error deleting stock:', error);
    res.status(500).json({ message: 'Failed to delete stock', error: error.message });
  }
});

export default router;

