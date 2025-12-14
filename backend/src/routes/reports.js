import express from 'express';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Expense from '../models/Expense.js';
import Purchase from '../models/Purchase.js';
import { resolveRange } from '../utils/dateRanges.js';

const router = express.Router();

router.get('/summary', async (req, res) => {
  const { range, from, to } = req.query;
  const { start, end } = resolveRange(range, from, to);

  const invoices = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: null,
        revenue: { $sum: '$totals.total' },
        tax: { $sum: '$totals.tax' }
      }
    }
  ]);

  const payments = await Payment.aggregate([
    { $match: { paidAt: { $gte: start, $lte: end } } },
    { $group: { _id: null, paid: { $sum: '$amount' } } }
  ]);

  const expenses = await Expense.aggregate([
    { $match: { occurredAt: { $gte: start, $lte: end } } },
    { $group: { _id: null, expense: { $sum: '$amount' } } }
  ]);

  res.json({
    range: { start, end },
    revenue: invoices[0]?.revenue || 0,
    tax: invoices[0]?.tax || 0,
    collected: payments[0]?.paid || 0,
    expenses: expenses[0]?.expense || 0,
    profit: (invoices[0]?.revenue || 0) - (expenses[0]?.expense || 0)
  });
});

router.get('/profit-loss', async (req, res) => {
  const { range, from, to } = req.query;
  const { start, end } = resolveRange(range, from, to);

  // Sales (from invoices)
  const sales = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: null,
        total: { $sum: '$totals.total' }
      }
    }
  ]);

  // Purchases
  const purchases = await Purchase.aggregate([
    { $match: { purchaseDate: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: null,
        total: { $sum: '$totals.total' }
      }
    }
  ]);

  // Expenses
  const expenses = await Expense.aggregate([
    { $match: { occurredAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: null,
        total: { $sum: '$amount' }
      }
    }
  ]);

  const salesAmount = sales[0]?.total || 0;
  const purchaseAmount = purchases[0]?.total || 0;
  const expenseAmount = expenses[0]?.total || 0;
  const amount = salesAmount - purchaseAmount;
  const profit = amount - expenseAmount;

  res.json({
    range: { start, end },
    sales: salesAmount,
    purchases: purchaseAmount,
    amount: amount,
    expenses: expenseAmount,
    profit: profit
  });
});

router.get('/expenses', async (req, res) => {
  const { range, from, to, groupBy = 'category' } = req.query;
  const { start, end } = resolveRange(range, from, to);
  const grouped = await Expense.aggregate([
    { $match: { occurredAt: { $gte: start, $lte: end } } },
    { $group: { _id: `$${groupBy}`, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { amount: -1 } }
  ]);
  res.json(grouped);
});

router.get('/sales', async (req, res) => {
  const { range, from, to } = req.query;
  const { start, end } = resolveRange(range, from, to);
  const sales = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.productId',
        qty: { $sum: '$items.qty' },
        revenue: { $sum: { $multiply: ['$items.qty', '$items.price'] } }
      }
    },
    { $sort: { revenue: -1 } }
  ]);
  res.json(sales);
});

router.get('/analytics', async (req, res) => {
  const { range, from, to } = req.query;
  const { start, end } = resolveRange(range, from, to);

  // Daily sales trend
  const dailySales = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$issuedAt' } },
        revenue: { $sum: '$totals.total' },
        count: { $sum: 1 },
        tax: { $sum: '$totals.tax' }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  // Sales by customer
  const byCustomer = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    {
      $lookup: {
        from: 'customers',
        localField: 'customerId',
        foreignField: '_id',
        as: 'customer'
      }
    },
    { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$customer.name' || 'Unknown',
        customerId: { $first: '$customerId' },
        revenue: { $sum: '$totals.total' },
        count: { $sum: 1 },
        avgInvoice: { $avg: '$totals.total' }
      }
    },
    { $sort: { revenue: -1 } },
    { $limit: 10 }
  ]);

  // Sales by status
  const byStatus = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: '$status',
        revenue: { $sum: '$totals.total' },
        count: { $sum: 1 },
        balance: { $sum: '$totals.balance' }
      }
    }
  ]);

  // Top products
  const topProducts = await Invoice.aggregate([
    { $match: { issuedAt: { $gte: start, $lte: end } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.description',
        qty: { $sum: '$items.qty' },
        revenue: { $sum: { $multiply: ['$items.qty', '$items.price'] } }
      }
    },
    { $sort: { revenue: -1 } },
    { $limit: 10 }
  ]);

  // Payment methods
  const paymentMethods = await Payment.aggregate([
    { $match: { paidAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: '$method',
        amount: { $sum: '$amount' },
        count: { $sum: 1 }
      }
    },
    { $sort: { amount: -1 } }
  ]);

  res.json({
    dailySales,
    byCustomer,
    byStatus,
    topProducts,
    paymentMethods
  });
});

export default router;

