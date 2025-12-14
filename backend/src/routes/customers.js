import express from 'express';
import Joi from 'joi';
import Customer from '../models/Customer.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';

const router = express.Router();

const schema = Joi.object({
  name: Joi.string().min(2).required(),
  contacts: Joi.object({
    email: Joi.string().email().allow('', null),
    phone: Joi.string().allow('', null)
  }).optional(),
  billingAddress: Joi.string().allow('', null),
  notes: Joi.string().allow('', null),
  manualPreviousBalance: Joi.number().allow(null),
  manualTodaysPurchase: Joi.number().allow(null),
  manualTotal: Joi.number().allow(null),
  manualReceivedAmount: Joi.number().allow(null),
  manualBalance: Joi.number().allow(null)
});

router.get('/', async (_req, res) => {
  const customers = await Customer.find().lean();
  
  // Get today's date at midnight
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  // Calculate financial data for each customer
  const customersWithFinancials = await Promise.all(
    customers.map(async (customer) => {
      const customerId = customer._id;
      
      // Get all invoices for this customer
      const invoices = await Invoice.find({ customerId }).lean();
      
      // Previous Balance: Sum of invoice balances from before today
      const previousInvoices = invoices.filter(
        inv => new Date(inv.issuedAt) < today
      );
      const previousBalance = previousInvoices.reduce(
        (sum, inv) => sum + (inv.totals?.balance || 0),
        0
      );
      
      // Today's Purchase: Sum of invoice totals from today
      const todayInvoices = invoices.filter(
        inv => {
          const invDate = new Date(inv.issuedAt);
          invDate.setHours(0, 0, 0, 0);
          return invDate.getTime() === today.getTime();
        }
      );
      const todaysPurchase = todayInvoices.reduce(
        (sum, inv) => sum + (inv.totals?.total || 0),
        0
      );
      
      // Total: Previous Balance + Today's Purchase
      const total = previousBalance + todaysPurchase;
      
      // Received Amount: Sum of all payments for this customer's invoices
      const invoiceIds = invoices.map(inv => inv._id);
      const payments = await Payment.aggregate([
        { $match: { invoiceId: { $in: invoiceIds } } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]);
      const receivedAmount = payments[0]?.total || 0;
      
      // Balance: Total - Received Amount
      const balance = total - receivedAmount;
      
      // Get invoice statistics
      const invoiceCount = invoices.length;
      const lastInvoiceDate = invoices.length > 0 
        ? invoices.reduce((latest, inv) => {
            const invDate = new Date(inv.issuedAt);
            return invDate > latest ? invDate : latest;
          }, new Date(0))
        : null;
      
      // Use manual values if set, otherwise use calculated values
      return {
        ...customer,
        previousBalance: customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined 
          ? customer.manualPreviousBalance 
          : previousBalance,
        todaysPurchase: customer.manualTodaysPurchase !== null && customer.manualTodaysPurchase !== undefined 
          ? customer.manualTodaysPurchase 
          : todaysPurchase,
        total: customer.manualTotal !== null && customer.manualTotal !== undefined 
          ? customer.manualTotal 
          : total,
        receivedAmount: customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined 
          ? customer.manualReceivedAmount 
          : receivedAmount,
        balance: customer.manualBalance !== null && customer.manualBalance !== undefined 
          ? customer.manualBalance 
          : balance,
        invoiceCount,
        lastInvoiceDate
      };
    })
  );
  
  res.json(customersWithFinancials);
});

router.post('/', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const customer = await Customer.create(value);
  res.status(201).json(customer);
});

router.put('/:id', async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const customer = await Customer.findByIdAndUpdate(req.params.id, value, { new: true });
  res.json(customer);
});

router.delete('/:id', async (req, res) => {
  await Customer.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

export default router;

