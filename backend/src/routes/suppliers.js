import express from 'express';
import Joi from 'joi';
import Supplier from '../models/Supplier.js';
import Purchase from '../models/Purchase.js';

const router = express.Router();

const schema = Joi.object({
  name: Joi.string().min(2).required(),
  contacts: Joi.object({
    email: Joi.string().email().allow('', null),
    phone: Joi.string().allow('', null)
  }).optional(),
  address: Joi.string().allow('', null),
  notes: Joi.string().allow('', null),
  previousBalance: Joi.number().default(0)
});

router.get('/', async (_req, res) => {
  try {
    const suppliers = await Supplier.find().lean();
    
    // Calculate financial data for each supplier
    const suppliersWithFinancials = await Promise.all(
      suppliers.map(async (supplier) => {
        // Get today's date at midnight
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // Get all purchases for this supplier
        const allPurchases = await Purchase.find({ supplier: supplier.name }).lean();
        
        // Calculate today's purchases
        const todaysPurchases = allPurchases.filter(p => {
          const purchaseDate = new Date(p.purchaseDate || p.createdAt);
          purchaseDate.setHours(0, 0, 0, 0);
          return purchaseDate.getTime() === today.getTime();
        });
        
        const todaysPurchase = todaysPurchases.reduce((sum, p) => sum + (p.totals?.total || 0), 0);
        
        // Calculate total purchases
        const total = allPurchases.reduce((sum, p) => sum + (p.totals?.total || 0), 0);
        
        // Calculate total paid
        const paid = allPurchases.reduce((sum, p) => sum + (p.totals?.paid || 0), 0);
        
        // Calculate balance (previousBalance + total - paid)
        const balance = (supplier.previousBalance || 0) + total - paid;
        
        return {
          ...supplier,
          todaysPurchase,
          total,
          paid,
          balance
        };
      })
    );
    
    res.json(suppliersWithFinancials);
  } catch (error) {
    console.error('Error loading suppliers:', error);
    res.status(500).json({ message: 'Failed to load suppliers', error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { error, value } = schema.validate(req.body);
    if (error) return res.status(400).json({ message: error.message });
    
    const supplier = await Supplier.create(value);
    res.status(201).json(supplier);
  } catch (error) {
    console.error('Error creating supplier:', error);
    res.status(500).json({ message: 'Failed to create supplier', error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { error, value } = schema.validate(req.body);
    if (error) return res.status(400).json({ message: error.message });
    
    const supplier = await Supplier.findByIdAndUpdate(
      req.params.id,
      value,
      { new: true, runValidators: true }
    );
    
    if (!supplier) return res.status(404).json({ message: 'Supplier not found' });
    res.json(supplier);
  } catch (error) {
    console.error('Error updating supplier:', error);
    res.status(500).json({ message: 'Failed to update supplier', error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const supplier = await Supplier.findByIdAndDelete(req.params.id);
    if (!supplier) return res.status(404).json({ message: 'Supplier not found' });
    res.json({ message: 'Supplier deleted' });
  } catch (error) {
    console.error('Error deleting supplier:', error);
    res.status(500).json({ message: 'Failed to delete supplier', error: error.message });
  }
});

export default router;






