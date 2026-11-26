import express from 'express';
import Joi from 'joi';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import { adjustStockForItems } from '../utils/stockAdjust.js';
import {
  buildInvoiceTotals,
  getCustomerPreviousBalanceBeforeInvoice
} from '../utils/invoiceFinancials.js';
import {
  buildPaginationMeta,
  enrichInvoiceListDocuments,
  parseInvoiceListQuery
} from '../utils/invoiceListEnrichment.js';
import {
  aggregateInvoiceTotals,
  aggregateInvoiceTotalsWithToday,
  buildInvoiceListContext,
  fetchInvoiceListPage,
  parseInvoiceListRequest,
  resolveCustomerIdsForSearch
} from '../utils/invoiceListQuery.js';

const router = express.Router();

function emptyRefToNull(value) {
  if (value == null || value === '') return null;
  const s = String(value).trim();
  return s === '' ? null : value;
}

function sanitizeInvoiceLineItems(items = []) {
  return items.map((item) => ({
    ...item,
    productId: emptyRefToNull(item.productId),
    purchaseId: emptyRefToNull(item.purchaseId),
    stockId: emptyRefToNull(item.stockId),
    qty: Number(item.qty) || 0,
    price: Number(item.price) || 0
  }));
}

const itemSchema = Joi.object({
  productId: Joi.string().allow(null, ''),
  description: Joi.string().allow('', null),
  qty: Joi.number().min(0).allow(null, '').optional(), // Made optional - if not provided, bill goes to pending
  price: Joi.number().positive().required(),
  purchaseId: Joi.string().allow(null, ''), // Link to original purchase (2.2)
  stockId: Joi.string().allow(null, ''), // Link to stock if sold from stock (4.1)
  supplierName: Joi.string().allow('', null).optional().trim() // Stock match fallback (POS)
});

const invoiceSchema = Joi.object({
  customerId: Joi.string().allow(null, '').optional(), // Optional for cash sales
  items: Joi.array().items(itemSchema).min(1).required(),
  status: Joi.string().valid('draft', 'sent', 'paid', 'partial', 'overdue'),
  issuedAt: Joi.date(),
  dueAt: Joi.date().allow(null).optional(),
  billNumber: Joi.string().allow('', null),
  box: Joi.string().allow('', null),
  expense: Joi.number().min(0).default(0),
  paid: Joi.number().min(0).default(0),
  isFinalized: Joi.boolean().optional(),
  finalizedAt: Joi.date().allow(null).optional()
});

// Schema for PUT requests (allows empty items array for status-only updates)
const invoiceUpdateSchema = Joi.object({
  customerId: Joi.string().allow(null, '').optional(), // Optional for cash sales
  items: Joi.array().items(itemSchema).min(0).allow(null).optional(),
  status: Joi.string().valid('draft', 'sent', 'paid', 'partial', 'overdue'),
  issuedAt: Joi.date(),
  dueAt: Joi.date().allow(null).optional(),
  billNumber: Joi.string().allow('', null),
  box: Joi.string().allow('', null),
  expense: Joi.number().min(0).default(0),
  paid: Joi.number().min(0).optional(),
  isFinalized: Joi.boolean().optional(),
  finalizedAt: Joi.date().allow(null).optional()
});

function buildInvoiceListQuery(filter, sort) {
  return Invoice.find(filter)
    .populate('customerId', 'name')
    .populate('createdBy', 'username role')
    .sort(sort);
}

router.get('/', async (req, res) => {
  try {
    const parsed = parseInvoiceListRequest(req.query);
    if (!parsed.ok) {
      return res.status(400).json({ message: 'Invalid query', errors: parsed.errors });
    }
    const request = parsed.value;
    const Product = (await import('../models/Product.js')).default;
    const Customer = (await import('../models/Customer.js')).default;
    const enrichModels = { Product, Customer, Invoice };

    const customerIdsForSearch = request.search
      ? await resolveCustomerIdsForSearch(request.search, Customer)
      : [];

    const { filter, sort, recentAggregate } = buildInvoiceListContext(request, {
      customerIdsForSearch
    });

    if (request.paginated) {
      const jobs = [
        Invoice.countDocuments(filter),
        fetchInvoiceListPage(Invoice, {
          filter,
          sort,
          skip: request.skip,
          limit: request.limit,
          recentAggregate
        })
      ];
      if (request.includeTodayTotals) {
        jobs.push(aggregateInvoiceTotalsWithToday(Invoice, filter));
      } else if (request.includeTotals) {
        jobs.push(aggregateInvoiceTotals(Invoice, filter));
      }

      const results = await Promise.all(jobs);
      const total = results[0];
      const invoices = results[1];
      await enrichInvoiceListDocuments(invoices, enrichModels);

      const pagination = buildPaginationMeta({
        page: request.page,
        limit: request.limit,
        total
      });

      const payload = {
        data: invoices,
        ...pagination
      };
      if (request.includeTodayTotals) {
        payload.totals = results[2].all;
        payload.todayTotals = results[2].today;
      } else if (request.includeTotals) {
        payload.totals = results[2];
      }
      return res.json(payload);
    }

    let invoices;
    if (request.legacyLimit && recentAggregate) {
      invoices = await fetchInvoiceListPage(Invoice, {
        filter,
        sort,
        skip: 0,
        limit: request.legacyLimit,
        recentAggregate: true
      });
    } else {
      const mongoQuery = buildInvoiceListQuery(filter, sort);
      if (request.legacyLimit) {
        mongoQuery.limit(request.legacyLimit);
      }
      invoices = await mongoQuery.lean();
    }
    await enrichInvoiceListDocuments(invoices, enrichModels);

    res.json(invoices);
  } catch (error) {
    console.error('Error listing invoices:', error);
    res.status(500).json({ message: 'Error fetching invoices' });
  }
});

router.get('/:id/bill-pdf', async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customerId', 'name contacts manualPreviousBalance')
      .lean();
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    const customerRef = invoice.customerId?._id || invoice.customerId;
    const previousBalanceAtIssue = customerRef
      ? await getCustomerPreviousBalanceBeforeInvoice(
          customerRef,
          invoice.issuedAt,
          invoice._id
        )
      : 0;

    const expense = invoice.totals?.expense ?? invoice.expense ?? 0;
    const financialSummary = buildInvoiceTotals({
      items: invoice.items || [],
      expense,
      previousBalance:
        invoice.totals?.previousBalance != null &&
        invoice.totals.previousBalance !== undefined
          ? invoice.totals.previousBalance
          : previousBalanceAtIssue,
      paid: invoice.totals?.paid ?? 0
    });

    const { renderInvoiceBillPdf } = await import('../utils/invoiceBillPdf.js');
    const pdfBuffer = await renderInvoiceBillPdf(invoice, financialSummary);
    const filename = `Bill_${invoice.billNumber || invoice._id}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Error generating bill PDF:', error);
    res.status(500).json({ message: 'Failed to generate bill PDF' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customerId', 'name contacts manualPreviousBalance')
      .populate('createdBy', 'username role')
      .lean();

    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    const customerRef = invoice.customerId?._id || invoice.customerId;
    const previousBalanceAtIssue = customerRef
      ? await getCustomerPreviousBalanceBeforeInvoice(
          customerRef,
          invoice.issuedAt,
          invoice._id
        )
      : 0;

    const expense = invoice.totals?.expense ?? invoice.expense ?? 0;
    const financialSummary = buildInvoiceTotals({
      items: invoice.items || [],
      expense,
      previousBalance:
        invoice.totals?.previousBalance != null &&
        invoice.totals.previousBalance !== undefined
          ? invoice.totals.previousBalance
          : previousBalanceAtIssue,
      paid: invoice.totals?.paid ?? 0
    });

    if (invoice.customerId && typeof invoice.customerId === 'object') {
      invoice.customerId.previousBalance = financialSummary.previousBalance;
    }
    invoice.financialSummary = financialSummary;

    // Populate productId in items
    const Product = (await import('../models/Product.js')).default;
    if (invoice.items && invoice.items.length > 0) {
      const productIds = invoice.items
        .map(item => item.productId)
        .filter(id => id && typeof id === 'string');

      if (productIds.length > 0) {
        const products = await Product.find({ _id: { $in: productIds } }).lean();
        const productMap = new Map(products.map(p => [p._id.toString(), p]));

        invoice.items = invoice.items.map(item => {
          if (item.productId && typeof item.productId === 'string') {
            const product = productMap.get(item.productId);
            if (product) {
              item.productId = product;
            }
          }
          return item;
        });
      }
    }

    res.json(invoice);
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid invoice ID' });
    }
    console.error('Error fetching invoice:', error);
    res.status(500).json({ message: 'Error fetching invoice' });
  }
});

router.post('/', async (req, res) => {
  const { error, value } = invoiceSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });

  value.items = sanitizeInvoiceLineItems(value.items);

  // For cash sales, customerId can be null
  if (!value.customerId || (typeof value.customerId === 'string' && value.customerId.trim() === '')) {
    value.customerId = null;
  }
  
  // Check if any item has missing qty - if so, set status to draft
  const hasMissingQty = value.items.some(item => !item.qty || item.qty === '' || item.qty === null || item.qty === 0);
  
  let previousBalance = 0;
  if (value.customerId) {
    previousBalance = await getCustomerPreviousBalanceBeforeInvoice(
      value.customerId,
      value.issuedAt || new Date(),
      null
    );
  }

  const paidAmount = value.paid || 0;
  let totals = buildInvoiceTotals({
    items: value.items,
    expense: value.expense || 0,
    previousBalance,
    paid: paidAmount
  });
  
  // Sales bills are always created as 'draft' status on purchase day
  // They will be finalized the next day
  // Cash sales (no customerId) are always 'paid' and finalized immediately
  // If qty is missing, always set to draft
  if (!value.status) {
    if (hasMissingQty) {
      // If qty is missing, set to draft
      value.status = 'draft';
      value.isFinalized = false;
      value.finalizedAt = null;
    } else if (!value.customerId) {
      // Cash sales are always paid and finalized
      value.status = 'paid';
      value.isFinalized = true;
      value.finalizedAt = new Date();
    } else {
      value.status = 'draft';
      value.isFinalized = false;
      value.finalizedAt = null;
    }
  } else {
    // If status is explicitly set, handle isFinalized accordingly
    if (!value.customerId && value.status === 'paid') {
      // Cash sales that are paid should be finalized
      if (value.isFinalized === undefined) {
        value.isFinalized = true;
        value.finalizedAt = new Date();
      }
    } else if (value.isFinalized === undefined) {
      value.isFinalized = false;
      value.finalizedAt = null;
    }
  }
  
  if (value.status === 'paid') {
    totals.paid = totals.grandTotal;
    totals.balance = 0;
    totals.totalBalance = 0;
  } else if (value.status === 'partial' && paidAmount > 0) {
    totals.paid = Math.min(paidAmount, totals.grandTotal);
    totals.balance = Math.max(totals.grandTotal - totals.paid, 0);
    totals.totalBalance = totals.balance;
  }
  
  // Auto-generate bill number if not provided
  if (!value.billNumber || value.billNumber.trim() === '') {
    // Find all invoices with numeric bill numbers
    const allInvoices = await Invoice.find({ 
      billNumber: { $exists: true, $ne: '' } 
    }).select('billNumber').lean();
    
    // Extract numeric bill numbers and find the maximum
    let maxBillNumber = 0;
    allInvoices.forEach(inv => {
      if (inv.billNumber) {
        const num = parseInt(inv.billNumber, 10);
        if (!isNaN(num) && num > maxBillNumber) {
          maxBillNumber = num;
        }
      }
    });
    
    // Next bill number is max + 1, starting from 1 if no invoices exist
    const nextBillNumber = maxBillNumber + 1;
    value.billNumber = String(nextBillNumber);
  }
  
  // Get user ID from auth middleware
  const userId = req.user?.id;
  const invoice = await Invoice.create({ ...value, totals, createdBy: userId });
  
  // Track purchases and update stock when items are sold (2.2, 4.2)
  if (value.items && value.items.length > 0) {
    try {
      const Purchase = (await import('../models/Purchase.js')).default;

      for (const item of value.items) {
        if (item.purchaseId) {
          const purchase = await Purchase.findById(item.purchaseId);
          if (purchase) {
            const purchaseItem = purchase.items.find(
              pi => pi.productId?.toString() === item.productId?.toString()
            );
            if (purchaseItem) {
              purchaseItem.soldQty = (purchaseItem.soldQty || 0) + item.qty;
              await purchase.save();
            }
          }
        }
      }

      await adjustStockForItems(value.items, 'deduct');
    } catch (err) {
      console.error('Error tracking purchases/stock for invoice:', err);
      // Don't fail invoice creation if tracking fails
    }
  }
  
  const populatedInvoice = await Invoice.findById(invoice._id)
    .populate('customerId', 'name contacts')
    .populate('createdBy', 'username role')
    .lean();

  // If paid amount > 0 and customerId exists, automatically create a collection entry
  if (paidAmount > 0 && value.customerId) {
    try {
      const Collection = (await import('../models/Collection.js')).default;
      const collection = new Collection({
        customerId: value.customerId,
        amount: paidAmount,
        paymentDate: value.issuedAt || new Date(),
        paymentMethod: 'cash', // Default to cash, can be updated later
        notes: `Auto-created from invoice ${invoice.billNumber || invoice._id}`,
        invoiceId: invoice._id,
        enteredBy: userId
      });
      await collection.save();
      
      // Update customer's previous balance and received amount
      const Customer = (await import('../models/Customer.js')).default;
      const customer = await Customer.findById(value.customerId);
      if (customer) {
        // Calculate current previous balance
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const allInvoices = await Invoice.find({ customerId: value.customerId }).lean();
        const previousInvoices = allInvoices.filter(
          inv => new Date(inv.issuedAt) < today
        );
        const calculatedPreviousBalance = previousInvoices.reduce(
          (sum, inv) => sum + (inv.totals?.balance || 0),
          0
        );
        
        const currentPreviousBalance = customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
          ? customer.manualPreviousBalance
          : calculatedPreviousBalance;
        
        // Deduct collection amount from previous balance
        const newPreviousBalance = Math.max(currentPreviousBalance - paidAmount, 0);
        customer.manualPreviousBalance = newPreviousBalance;
        
        // Update received amount
        const currentReceived = customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
          ? customer.manualReceivedAmount
          : customer.receivedAmount || 0;
        const newReceivedAmount = currentReceived + paidAmount;
        customer.manualReceivedAmount = newReceivedAmount;
        
        // Recalculate balance
        const currentTotal = customer.manualTotal !== null && customer.manualTotal !== undefined
          ? customer.manualTotal
          : customer.total || 0;
        const newBalance = Math.max(currentTotal - newReceivedAmount, 0);
        customer.manualBalance = newBalance;
        
        await customer.save();
      }
    } catch (err) {
      console.error('Error creating automatic collection from invoice:', err);
      // Don't fail invoice creation if collection creation fails
    }
  }
  
  // Send purchase confirmation messages (WhatsApp via Twilio + SMS via Indian provider) asynchronously
  if (populatedInvoice.customerId?.contacts?.phone) {
    try {
      const { sendPurchaseConfirmation } = await import('../services/messagingService.js');
      // Send both WhatsApp and SMS, update invoice status based on results
      sendPurchaseConfirmation(populatedInvoice, populatedInvoice.customerId)
        .then(async (results) => {
          const updateData = {};
          
          // Update SMS status
          if (results.sms) {
            if (results.sms.success) {
              updateData.smsStatus = 'sent';
              updateData.smsError = null;
            } else {
              updateData.smsStatus = 'error';
              updateData.smsError = results.sms.error || 'Failed to send SMS';
            }
          } else {
            updateData.smsStatus = 'not_sent';
            updateData.smsError = 'No phone number available';
          }
          
          // Update WhatsApp status
          if (results.whatsapp) {
            if (results.whatsapp.success) {
              updateData.whatsappStatus = 'sent';
              updateData.whatsappError = null;
            } else {
              updateData.whatsappStatus = 'error';
              updateData.whatsappError = results.whatsapp.error || 'Failed to send WhatsApp';
            }
          } else {
            updateData.whatsappStatus = 'not_sent';
            updateData.whatsappError = 'No phone number available';
          }
          
          await Invoice.findByIdAndUpdate(invoice._id, updateData);
        })
        .catch(async (err) => {
          console.error('Error sending purchase confirmation messages:', err);
          await Invoice.findByIdAndUpdate(invoice._id, { 
            smsStatus: 'error',
            smsError: err.message || 'Error sending SMS',
            whatsappStatus: 'error',
            whatsappError: err.message || 'Error sending WhatsApp'
          });
        });
    } catch (error) {
      console.error('Error importing messaging service:', error);
      await Invoice.findByIdAndUpdate(invoice._id, { 
        smsStatus: 'error',
        smsError: error.message || 'Error initializing messaging service',
        whatsappStatus: 'error',
        whatsappError: error.message || 'Error initializing messaging service'
      });
    }
  } else {
    // No phone number available
    await Invoice.findByIdAndUpdate(invoice._id, { 
      smsStatus: 'not_sent',
      smsError: 'No phone number available',
      whatsappStatus: 'not_sent',
      whatsappError: 'No phone number available'
    });
  }
  
  // Reload invoice with updated SMS status
  const finalInvoice = await Invoice.findById(invoice._id)
    .populate('customerId', 'name contacts')
    .populate('createdBy', 'username role')
    .lean();
  
  res.status(201).json(finalInvoice);
});

// PUT /invoices/:id/finalize - Finalize a draft invoice
router.put('/:id/finalize', async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
    
    if (invoice.isFinalized) {
      return res.status(400).json({ message: 'Invoice is already finalized' });
    }
    
    // Finalize the invoice
    invoice.isFinalized = true;
    invoice.finalizedAt = new Date();
    
    // Change status from 'draft' to 'sent' if it's a draft
    if (invoice.status === 'draft') {
      invoice.status = 'sent';
    }
    
    await invoice.save();
    
    const populatedInvoice = await Invoice.findById(invoice._id)
      .populate('customerId', 'name contacts')
      .populate('createdBy', 'username role')
      .lean();
    
    res.json(populatedInvoice);
  } catch (err) {
    console.error('Error finalizing invoice:', err);
    res.status(500).json({ message: 'Failed to finalize invoice' });
  }
});

router.put('/:id', async (req, res) => {
  const { error, value } = invoiceUpdateSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  
  // Get existing invoice to preserve paid amount and check status change
  const existingInvoice = await Invoice.findById(req.params.id);
  if (!existingInvoice) return res.status(404).json({ message: 'Invoice not found' });
  
  // Prevent editing finalized invoices, except cash sales (no customer)
  const isCashSale = !existingInvoice.customerId;
  if (existingInvoice.isFinalized && !isCashSale) {
    return res.status(403).json({ message: 'Cannot edit finalized invoice. Bill has been finalized and locked.' });
  }
  
  // Recalculate totals from items (in case items changed)
  // But if items array is empty or invalid, use existing totals
  const expense = value.expense !== undefined ? (value.expense || 0) : (existingInvoice.expense || 0);
  const items =
    value.items && value.items.length > 0
      ? sanitizeInvoiceLineItems(value.items)
      : existingInvoice.items || [];
  const issuedAt = value.issuedAt || existingInvoice.issuedAt;

  let previousBalance =
    existingInvoice.totals?.previousBalance != null
      ? existingInvoice.totals.previousBalance
      : 0;
  if (existingInvoice.customerId) {
    previousBalance = await getCustomerPreviousBalanceBeforeInvoice(
      existingInvoice.customerId,
      issuedAt,
      existingInvoice._id
    );
  }

  let paidSeed = existingInvoice.totals?.paid || 0;
  if (value.paid !== undefined) paidSeed = value.paid;

  let totals = buildInvoiceTotals({
    items,
    expense,
    previousBalance,
    paid: paidSeed
  });

  const previousStatus = existingInvoice.status;
  const newStatus = value.status || existingInvoice.status;

  if (newStatus === 'paid') {
    totals.paid = totals.grandTotal;
    totals.balance = 0;
    totals.totalBalance = 0;
  } else if (newStatus === 'partial') {
    if (value.paid !== undefined) {
      totals.paid = Math.min(value.paid, totals.grandTotal);
    } else {
      totals.paid = existingInvoice.totals?.paid || 0;
    }
    totals.balance = Math.max(totals.grandTotal - totals.paid, 0);
    totals.totalBalance = totals.balance;
  } else if (previousStatus === 'paid' && newStatus !== 'paid') {
    totals.paid = existingInvoice.totals?.paid || totals.grandTotal;
    totals.balance = Math.max(totals.grandTotal - totals.paid, 0);
    totals.totalBalance = totals.balance;
  } else {
    totals.paid = existingInvoice.totals?.paid || 0;
    totals.balance = Math.max(totals.grandTotal - totals.paid, 0);
    totals.totalBalance = totals.balance;
  }
  
  // Ensure status is set
  if (!value.status) {
    value.status = existingInvoice.status;
  }
  
  const previousPaid = existingInvoice.totals?.paid || 0;
  const newPaid = totals.paid || 0;
  const paidDiff = newPaid - previousPaid;

  if (value.items && value.items.length > 0) {
    value.items = items;
    try {
      await adjustStockForItems(existingInvoice.items || [], 'restore');
      await adjustStockForItems(items, 'deduct');
    } catch (err) {
      console.error('Error adjusting stock for invoice update:', err);
    }
  }

  const invoice = await Invoice.findByIdAndUpdate(
    req.params.id,
    { ...value, totals },
    { new: true }
  )
    .populate('customerId', 'name contacts')
    .populate('createdBy', 'username role')
    .lean();
  
  // If paid amount increased, automatically create/update collection entry
  if (paidDiff > 0) {
    try {
      const Collection = (await import('../models/Collection.js')).default;
      // Check if a collection already exists for this invoice
      let collection = await Collection.findOne({ invoiceId: req.params.id });
      
      if (collection) {
        // Update existing collection amount
        const currentAmount = collection.amount || 0;
        collection.amount = currentAmount + paidDiff;
        await collection.save();
      } else {
        // Create new collection entry for the difference
        collection = new Collection({
          customerId: invoice.customerId._id || invoice.customerId,
          amount: paidDiff,
          paymentDate: invoice.issuedAt || new Date(),
          paymentMethod: 'cash',
          notes: `Auto-created from invoice ${invoice.billNumber || req.params.id}`,
          invoiceId: req.params.id,
          enteredBy: req.user?.id
        });
        await collection.save();
      }
      
      // Update customer's previous balance and received amount
      const Customer = (await import('../models/Customer.js')).default;
      const customer = await Customer.findById(invoice.customerId._id || invoice.customerId);
      if (customer) {
        // Calculate current previous balance
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const allInvoices = await Invoice.find({ 
          customerId: invoice.customerId._id || invoice.customerId 
        }).lean();
        const previousInvoices = allInvoices.filter(
          inv => new Date(inv.issuedAt) < today
        );
        const calculatedPreviousBalance = previousInvoices.reduce(
          (sum, inv) => sum + (inv.totals?.balance || 0),
          0
        );
        
        const currentPreviousBalance = customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
          ? customer.manualPreviousBalance
          : calculatedPreviousBalance;
        
        // Adjust previous balance by the paid difference
        const newPreviousBalance = Math.max(currentPreviousBalance - paidDiff, 0);
        customer.manualPreviousBalance = newPreviousBalance;
        
        // Update received amount
        const currentReceived = customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
          ? customer.manualReceivedAmount
          : customer.receivedAmount || 0;
        const newReceivedAmount = currentReceived + paidDiff;
        customer.manualReceivedAmount = newReceivedAmount;
        
        // Recalculate balance
        const currentTotal = customer.manualTotal !== null && customer.manualTotal !== undefined
          ? customer.manualTotal
          : customer.total || 0;
        const newBalance = Math.max(currentTotal - newReceivedAmount, 0);
        customer.manualBalance = newBalance;
        
        await customer.save();
      }
    } catch (err) {
      console.error('Error creating/updating automatic collection from invoice:', err);
      // Don't fail invoice update if collection creation fails
    }
  }
  
  // If invoice is fully paid (balance = 0), reminders will automatically stop
  // The cron job checks for balance > 0, so paid invoices won't receive reminders
  
  res.json(invoice);
});

router.delete('/:id', async (req, res) => {
  const existingInvoice = await Invoice.findById(req.params.id);
  if (existingInvoice?.items?.length) {
    try {
      await adjustStockForItems(existingInvoice.items, 'restore');
    } catch (err) {
      console.error('Error restoring stock for deleted invoice:', err);
    }
  }
  await Invoice.findByIdAndDelete(req.params.id);
  await Payment.deleteMany({ invoiceId: req.params.id });
  res.json({ ok: true });
});

// POST /invoices/finalize-drafts - Finalize all draft invoices from previous day (1.3)
router.post('/finalize-drafts', async (req, res) => {
  try {
    // Get yesterday's date
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    // Find all draft invoices from yesterday that are not finalized
    const draftInvoices = await Invoice.find({
      status: 'draft',
      isFinalized: false,
      issuedAt: {
        $gte: yesterday,
        $lt: today
      }
    });
    
    if (draftInvoices.length === 0) {
      return res.json({ 
        message: 'No draft invoices found to finalize',
        finalizedCount: 0 
      });
    }
    
    // Finalize all drafts
    const updateResult = await Invoice.updateMany(
      {
        _id: { $in: draftInvoices.map(inv => inv._id) }
      },
      {
        $set: {
          isFinalized: true,
          finalizedAt: new Date(),
          status: 'sent' // Change status from draft to sent when finalized
        }
      }
    );
    
    res.json({
      message: `Successfully finalized ${updateResult.modifiedCount} draft invoice(s)`,
      finalizedCount: updateResult.modifiedCount
    });
  } catch (error) {
    console.error('Error finalizing drafts:', error);
    res.status(500).json({ message: 'Failed to finalize drafts', error: error.message });
  }
});

router.post('/:id/payments', async (req, res) => {
  const paymentSchema = Joi.object({
    amount: Joi.number().positive().required(),
    method: Joi.string().valid('cash', 'card', 'bank', 'online').default('cash'),
    paidAt: Joi.date()
  });
  const { error, value } = paymentSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const payment = await Payment.create({ invoiceId: req.params.id, ...value });
  await recomputeTotals(req.params.id);
  res.status(201).json(payment);
});

async function recomputeTotals(invoiceId) {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) return;
  const payments = await Payment.aggregate([
    { $match: { invoiceId: invoice._id } },
    { $group: { _id: null, amount: { $sum: '$amount' } } }
  ]);
  const paid = payments[0]?.amount || 0;
  const grand =
    invoice.totals?.grandTotal != null
      ? invoice.totals.grandTotal
      : buildInvoiceTotals({
          items: invoice.items || [],
          expense: invoice.totals?.expense ?? invoice.expense ?? 0,
          previousBalance: invoice.totals?.previousBalance ?? 0,
          paid: 0
        }).grandTotal;
  invoice.totals.paid = paid;
  invoice.totals.balance = Math.max(grand - paid, 0);
  invoice.totals.totalBalance = invoice.totals.balance;
  await invoice.save();
}

export default router;

