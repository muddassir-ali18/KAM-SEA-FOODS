import express from 'express';
import Joi from 'joi';
import Supplier from '../models/Supplier.js';
import Purchase from '../models/Purchase.js';

const router = express.Router();

const nameSort = { collation: { locale: 'en', strength: 2 }, sort: { name: 1 } };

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

router.get('/', async (req, res) => {
  try {
    const lite = req.query.lite === '1' || req.query.lite === 'true';

    if (lite) {
      const suppliers = await Supplier.find()
        .collation(nameSort.collation)
        .sort(nameSort.sort)
        .select('name contacts')
        .lean();
      return res.json(suppliers);
    }

    const suppliers = await Supplier.find().collation(nameSort.collation).sort(nameSort.sort).lean();

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();

    const allPurchases = await Purchase.find().select('supplier purchaseDate createdAt totals').lean();
    const purchasesBySupplier = new Map();

    for (const purchase of allPurchases) {
      const key = purchase.supplier;
      if (!key) continue;
      if (!purchasesBySupplier.has(key)) purchasesBySupplier.set(key, []);
      purchasesBySupplier.get(key).push(purchase);
    }

    const suppliersWithFinancials = suppliers.map((supplier) => {
      const allForSupplier = purchasesBySupplier.get(supplier.name) || [];

      const todaysPurchases = allForSupplier.filter((p) => {
        const purchaseDate = new Date(p.purchaseDate || p.createdAt);
        purchaseDate.setHours(0, 0, 0, 0);
        return purchaseDate.getTime() === todayMs;
      });

      const todaysPurchase = todaysPurchases.reduce((sum, p) => sum + (p.totals?.total || 0), 0);
      const total = allForSupplier.reduce((sum, p) => sum + (p.totals?.total || 0), 0);
      const paid = allForSupplier.reduce((sum, p) => sum + (p.totals?.paid || 0), 0);
      const balance = (supplier.previousBalance || 0) + total - paid;

      return {
        ...supplier,
        todaysPurchase,
        total,
        paid,
        balance
      };
    });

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
    const supplier = await Supplier.findByIdAndUpdate(req.params.id, value, { new: true });
    res.json(supplier);
  } catch (error) {
    console.error('Error updating supplier:', error);
    res.status(500).json({ message: 'Failed to update supplier', error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await Supplier.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting supplier:', error);
    res.status(500).json({ message: 'Failed to delete supplier', error: error.message });
  }
});

export default router;
