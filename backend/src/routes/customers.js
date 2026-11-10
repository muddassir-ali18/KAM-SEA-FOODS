import express from 'express';
import Joi from 'joi';
import Customer from '../models/Customer.js';
import Invoice from '../models/Invoice.js';
import Collection from '../models/Collection.js';
import { blockStaffWrites } from '../middleware/roles.js';

const router = express.Router();
router.use(blockStaffWrites);

const nameSort = { collation: { locale: 'en', strength: 2 }, sort: { name: 1 } };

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

function buildCustomerFinancials(customers, invoicesByCustomer, collectionsByCustomer, todayMs) {
  return customers.map((customer) => {
    const customerId = customer._id.toString();
    const invoices = invoicesByCustomer.get(customerId) || [];
    const collectionAmount = collectionsByCustomer.get(customerId) || 0;

    const previousInvoices = invoices.filter((inv) => {
      const invDate = new Date(inv.issuedAt);
      invDate.setHours(0, 0, 0, 0);
      return invDate.getTime() < todayMs;
    });
    const calculatedPreviousBalance = previousInvoices.reduce(
      (sum, inv) => sum + (inv.totals?.balance || 0),
      0
    );

    const previousBalance =
      customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
        ? customer.manualPreviousBalance
        : calculatedPreviousBalance;

    const todayInvoices = invoices.filter((inv) => {
      const invDate = new Date(inv.issuedAt);
      invDate.setHours(0, 0, 0, 0);
      return invDate.getTime() === todayMs;
    });
    const todaysPurchase = todayInvoices.reduce(
      (sum, inv) => sum + (inv.totals?.total || 0),
      0
    );

    const total = previousBalance + todaysPurchase;
    const invoicePaidAmount = invoices.reduce((sum, inv) => sum + (inv.totals?.paid || 0), 0);
    const receivedAmount = invoicePaidAmount + collectionAmount;
    const balance = total - receivedAmount;

    const invoiceCount = invoices.length;
    const lastInvoiceDate =
      invoices.length > 0
        ? invoices.reduce((latest, inv) => {
            const invDate = new Date(inv.issuedAt);
            return invDate > latest ? invDate : latest;
          }, new Date(0))
        : null;

    return {
      ...customer,
      previousBalance,
      todaysPurchase:
        customer.manualTodaysPurchase !== null && customer.manualTodaysPurchase !== undefined
          ? customer.manualTodaysPurchase
          : todaysPurchase,
      total:
        customer.manualTotal !== null && customer.manualTotal !== undefined
          ? customer.manualTotal
          : total,
      receivedAmount:
        customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
          ? customer.manualReceivedAmount
          : receivedAmount,
      balance:
        customer.manualBalance !== null && customer.manualBalance !== undefined
          ? customer.manualBalance
          : balance,
      invoiceCount,
      lastInvoiceDate
    };
  });
}

router.get('/', async (req, res) => {
  const lite = req.query.lite === '1' || req.query.lite === 'true';

  if (lite) {
    const customers = await Customer.find()
      .collation(nameSort.collation)
      .sort(nameSort.sort)
      .select('name contacts manualPreviousBalance')
      .lean();
    return res.json(customers);
  }

  const customers = await Customer.find().collation(nameSort.collation).sort(nameSort.sort).lean();

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();

  const [allInvoices, allCollections] = await Promise.all([
    Invoice.find().select('customerId issuedAt totals').lean(),
    Collection.find().select('customerId amount').lean()
  ]);

  const invoicesByCustomer = new Map();
  for (const inv of allInvoices) {
    const id = inv.customerId?.toString();
    if (!id) continue;
    if (!invoicesByCustomer.has(id)) invoicesByCustomer.set(id, []);
    invoicesByCustomer.get(id).push(inv);
  }

  const collectionsByCustomer = new Map();
  for (const col of allCollections) {
    const id = col.customerId?.toString();
    if (!id) continue;
    collectionsByCustomer.set(id, (collectionsByCustomer.get(id) || 0) + (col.amount || 0));
  }

  const customersWithFinancials = buildCustomerFinancials(
    customers,
    invoicesByCustomer,
    collectionsByCustomer,
    todayMs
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
