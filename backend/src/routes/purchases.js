import express from 'express';
import Joi from 'joi';
import Purchase from '../models/Purchase.js';
import { removeStockForPurchase, syncPurchaseItemsToStock } from '../utils/purchaseStock.js';

const router = express.Router();

const itemSchema = Joi.object({
  productId: Joi.string().allow(null, ''),
  description: Joi.string().allow('', null),
  qty: Joi.number().min(0).allow(null, '').optional(), // Made optional - if not provided, bill goes to pending
  price: Joi.number().min(0).required(),
  expense: Joi.number().min(0).default(0)
});

const purchaseSchema = Joi.object({
  supplier: Joi.string().min(1).required(),
  items: Joi.array().items(itemSchema).min(1).required(),
  invoiceNumber: Joi.string().allow('', null),
  box: Joi.string().allow('', null),
  purchaseDate: Joi.date(),
  paymentMethod: Joi.string().valid('cash', 'card', 'bank', 'online', 'credit'),
  paymentStatus: Joi.string().valid('paid', 'pending', 'partial'),
  expense: Joi.number().min(0).default(0), // Expense is now a separate field, not per item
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

router.get('/:id/bill-pdf', async (req, res) => {
  try {
    const purchase = await Purchase.findById(req.params.id).lean();
    if (!purchase) {
      return res.status(404).json({ message: 'Purchase not found' });
    }
    const { renderPurchaseBillPdf } = await import('../utils/purchaseBillPdf.js');
    const pdfBuffer = await renderPurchaseBillPdf(purchase);
    const filename = `Purchase_${purchase.invoiceNumber || purchase._id}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Error generating purchase bill PDF:', error);
    res.status(500).json({ message: 'Failed to generate purchase bill PDF' });
  }
});

router.get('/:id', async (req, res) => {
  const purchase = await Purchase.findById(req.params.id).lean();
  if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
  res.json(purchase);
});

// GET /purchases/:id/status - Check if purchase is ready for bill generation (2.1, 2.2)
router.get('/:id/status', async (req, res) => {
  try {
    const purchase = await Purchase.findById(req.params.id).lean();
    if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
    
    // Check if all items are fully sold
    const allItemsSold = purchase.items.every(item => {
      const soldQty = item.soldQty || 0;
      const stockQty = item.stockQty || 0;
      return (soldQty + stockQty) >= item.qty; // All quantity is either sold or in stock
    });
    
    const canGenerateBill = allItemsSold && !purchase.billGenerated;
    
    res.json({
      purchaseId: purchase._id,
      supplier: purchase.supplier,
      canGenerateBill,
      billGenerated: purchase.billGenerated || false,
      itemsStatus: purchase.items.map(item => ({
        productId: item.productId,
        description: item.description,
        qty: item.qty,
        soldQty: item.soldQty || 0,
        stockQty: item.stockQty || 0,
        remaining: item.qty - (item.soldQty || 0) - (item.stockQty || 0)
      }))
    });
  } catch (error) {
    console.error('Error checking purchase status:', error);
    res.status(500).json({ message: 'Failed to check purchase status', error: error.message });
  }
});

// POST /purchases/:id/generate-bill - Generate purchase bill after all products are sold (2.1, 2.2)
router.post('/:id/generate-bill', async (req, res) => {
  try {
    const purchase = await Purchase.findById(req.params.id);
    if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
    
    if (purchase.billGenerated) {
      return res.status(400).json({ message: 'Purchase bill has already been generated' });
    }
    
    // Verify all items are fully sold or in stock
    const allItemsSold = purchase.items.every(item => {
      const soldQty = item.soldQty || 0;
      const stockQty = item.stockQty || 0;
      return (soldQty + stockQty) >= item.qty;
    });
    
    if (!allItemsSold) {
      return res.status(400).json({ 
        message: 'Cannot generate bill. Not all products from this purchase have been sold or moved to stock.',
        itemsStatus: purchase.items.map(item => ({
          description: item.description,
          qty: item.qty,
          soldQty: item.soldQty || 0,
          stockQty: item.stockQty || 0,
          remaining: item.qty - (item.soldQty || 0) - (item.stockQty || 0)
        }))
      });
    }
    
    // Generate the bill
    purchase.billGenerated = true;
    purchase.billGeneratedAt = new Date();
    await purchase.save();
    
    res.json({
      message: 'Purchase bill generated successfully',
      purchase: purchase.toObject()
    });
  } catch (error) {
    console.error('Error generating purchase bill:', error);
    res.status(500).json({ message: 'Failed to generate purchase bill', error: error.message });
  }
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
  
  // Check if any item has missing qty - if so, set status to pending (draft)
  const hasMissingQty = value.items.some(item => !item.qty || item.qty === '' || item.qty === null || item.qty === 0);
  
  // Calculate totals - expense is now a separate field, not per item
  const subtotal = value.items.reduce((sum, i) => sum + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const expenseAmount = value.expense || 0;
  const Supplier = (await import('../models/Supplier.js')).default;
  const supplier = await Supplier.findOne({ name: value.supplier });
  const previousBalance = supplier?.previousBalance || 0;
  const { buildPurchaseTotals } = await import('../utils/purchaseFinancials.js');
  
  // Handle payment status and paid amount
  // If qty is missing, always set to pending
  let paymentStatus = value.paymentStatus || 'pending';
  if (hasMissingQty) {
    paymentStatus = 'pending';
  }
  
  let paid = 0;
  const preview = buildPurchaseTotals({
    subtotal,
    expense: expenseAmount,
    previousBalance,
    paid: 0
  });
  if (paymentStatus === 'paid') {
    paid = preview.grandTotal;
  } else if (paymentStatus === 'partial') {
    paid = value.totals?.paid || 0;
  }
  
  const totals = buildPurchaseTotals({
    subtotal,
    expense: expenseAmount,
    previousBalance,
    paid
  });
  
  const purchase = await Purchase.create({ ...value, paymentStatus, totals });

  if (!hasMissingQty) {
    try {
      await syncPurchaseItemsToStock(purchase);
    } catch (stockErr) {
      console.error('Error syncing purchase to stock:', stockErr);
    }
  }

  // If payment was made, deduct from supplier's previous balance
  if (paid > 0 && supplier) {
    const newPreviousBalance = Math.max((supplier.previousBalance || 0) - paid, 0);
    supplier.previousBalance = newPreviousBalance;
    await supplier.save();
  }
  
  res.status(201).json(purchase);
});

// PUT /purchases/:id/finalize - Finalize a draft purchase
router.put('/:id/finalize', async (req, res) => {
  try {
    const purchase = await Purchase.findById(req.params.id);
    if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
    
    if (purchase.isFinalized) {
      return res.status(400).json({ message: 'Purchase is already finalized' });
    }
    
    // Finalize the purchase
    purchase.isFinalized = true;
    purchase.finalizedAt = new Date();
    
    await purchase.save();

    const hasQty = purchase.items?.some((item) => Number(item.qty) > 0);
    if (hasQty) {
      try {
        await syncPurchaseItemsToStock(purchase);
      } catch (stockErr) {
        console.error('Error syncing finalized purchase to stock:', stockErr);
      }
    }

    res.json(purchase);
  } catch (err) {
    console.error('Error finalizing purchase:', err);
    res.status(500).json({ message: 'Failed to finalize purchase' });
  }
});

router.put('/:id', async (req, res) => {
  const { error, value } = purchaseSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  // Get existing purchase to check paid amount change
  const existingPurchase = await Purchase.findById(req.params.id);
  if (!existingPurchase) return res.status(404).json({ message: 'Purchase not found' });
  
  // Convert purchaseDate string to Date object if provided
  if (value.purchaseDate && typeof value.purchaseDate === 'string') {
    value.purchaseDate = new Date(value.purchaseDate);
  }
  
  // Calculate totals - expense is now a separate field, not per item
  const subtotal = value.items.reduce((sum, i) => sum + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const expenseAmount = value.expense !== undefined ? (value.expense || 0) : (existingPurchase.totals?.expense || 0);
  const previousBalance = existingPurchase.supplier ? (await (await import('../models/Supplier.js')).default.findOne({ name: existingPurchase.supplier }))?.previousBalance || 0 : 0;
  const { buildPurchaseTotals } = await import('../utils/purchaseFinancials.js');
  
  // Handle payment status and paid amount
  let paid = 0;
  const preview = buildPurchaseTotals({
    subtotal,
    expense: expenseAmount,
    previousBalance,
    paid: 0
  });
  if (value.paymentStatus === 'paid') {
    paid = preview.grandTotal;
  } else if (value.paymentStatus === 'partial') {
    paid = value.totals?.paid || existingPurchase.totals?.paid || 0;
  } else {
    paid = existingPurchase.totals?.paid || 0;
  }
  
  const totals = buildPurchaseTotals({
    subtotal,
    expense: expenseAmount,
    previousBalance,
    paid
  });
  
  const previousPaid = existingPurchase.totals?.paid || 0;
  const newPaid = paid;
  const paidDiff = newPaid - previousPaid;
  
  const purchase = await Purchase.findByIdAndUpdate(
    req.params.id,
    { ...value, totals },
    { new: true }
  );
  if (!purchase) return res.status(404).json({ message: 'Purchase not found' });

  const hasQty = purchase.items?.some((item) => Number(item.qty) > 0);
  if (hasQty) {
    try {
      await syncPurchaseItemsToStock(purchase);
    } catch (stockErr) {
      console.error('Error syncing updated purchase to stock:', stockErr);
    }
  } else {
    try {
      await removeStockForPurchase(purchase._id);
    } catch (stockErr) {
      console.error('Error removing stock for purchase:', stockErr);
    }
  }

  // Update supplier's previous balance based on payment difference
  if (paidDiff !== 0 && existingPurchase.supplier) {
    const Supplier = (await import('../models/Supplier.js')).default;
    const supplier = await Supplier.findOne({ name: existingPurchase.supplier });
    if (supplier) {
      // If paid amount increased, deduct from previous balance
      // If paid amount decreased, add back to previous balance
      const newPreviousBalance = Math.max((supplier.previousBalance || 0) - paidDiff, 0);
      supplier.previousBalance = newPreviousBalance;
      await supplier.save();
    }
  }
  
  res.json(purchase);
});

router.delete('/:id', async (req, res) => {
  const purchase = await Purchase.findById(req.params.id);
  if (!purchase) return res.status(404).json({ message: 'Purchase not found' });
  
  // Restore supplier's previous balance if payment was made
  const paidAmount = purchase.totals?.paid || 0;
  if (paidAmount > 0 && purchase.supplier) {
    const Supplier = (await import('../models/Supplier.js')).default;
    const supplier = await Supplier.findOne({ name: purchase.supplier });
    if (supplier) {
      // Restore the paid amount to previous balance
      supplier.previousBalance = (supplier.previousBalance || 0) + paidAmount;
      await supplier.save();
    }
  }
  
  try {
    await removeStockForPurchase(purchase._id);
  } catch (stockErr) {
    console.error('Error removing stock for deleted purchase:', stockErr);
  }

  await Purchase.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

export default router;

