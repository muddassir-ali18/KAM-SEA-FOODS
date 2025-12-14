import express from 'express';
import PDFDocument from 'pdfkit';
import Invoice from '../models/Invoice.js';
import Expense from '../models/Expense.js';
import { resolveRange } from '../utils/dateRanges.js';

const router = express.Router();

router.get('/:type', async (req, res) => {
  const { type } = req.params;
  const { format = 'csv', range, from, to } = req.query;
  const { start, end } = resolveRange(range, from, to);

  if (format === 'csv') {
    const csv = await buildCsv(type, start, end);
    if (!csv) return res.status(400).json({ message: 'Invalid export type' });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=${type}.csv`);
    return res.send(csv);
  }

  if (format === 'pdf') {
    try {
      const rows = await buildRows(type, start, end);
      if (!rows) return res.status(400).json({ message: 'Invalid export type' });
      
      const doc = new PDFDocument({ margin: 40 });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=${type}.pdf`);
      doc.pipe(res);
      
      // Title
      doc.fontSize(20).text(`${type.toUpperCase()} Export`, { align: 'center' });
      doc.moveDown();
      
      if (rows.length === 0) {
        doc.fontSize(14).text('No data found for the selected date range.', { align: 'center' });
        doc.end();
        return;
      }
      
      // Format and display data
      if (type === 'invoices') {
        formatInvoicesPDF(doc, rows);
      } else if (type === 'expenses') {
        formatExpensesPDF(doc, rows);
      } else {
        // Generic format
        rows.forEach((row, index) => {
          if (index > 0) doc.moveDown();
          doc.fontSize(12).text(JSON.stringify(row, null, 2));
        });
      }
      
      doc.end();
      return;
    } catch (error) {
      console.error('PDF generation error:', error);
      return res.status(500).json({ message: 'Failed to generate PDF: ' + error.message });
    }
  }

  return res.status(400).json({ message: 'Unsupported format' });
});

async function buildRows(type, start, end) {
  if (type === 'invoices') {
    return Invoice.find({ issuedAt: { $gte: start, $lte: end } })
      .populate('customerId', 'name')
      .select('customerId status issuedAt dueAt totals items')
      .lean();
  }
  if (type === 'expenses') {
    return Expense.find({ occurredAt: { $gte: start, $lte: end } }).lean();
  }
  return null;
}

function formatInvoicesPDF(doc, invoices) {
  const tableTop = 100;
  const itemHeight = 20;
  let y = tableTop;
  
  // Table header
  doc.fontSize(10).font('Helvetica-Bold');
  doc.text('Customer', 50, y);
  doc.text('Date', 200, y);
  doc.text('Status', 280, y);
  doc.text('Total', 350, y);
  doc.text('Balance', 420, y);
  
  y += itemHeight;
  doc.moveTo(50, y).lineTo(550, y).stroke();
  y += 10;
  
  // Table rows
  doc.font('Helvetica').fontSize(9);
  invoices.forEach((inv) => {
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
    
    const customerName = inv.customerId?.name || 'Unknown';
    const date = new Date(inv.issuedAt).toLocaleDateString();
    const status = inv.status || 'N/A';
    const total = (inv.totals?.total || 0).toFixed(2);
    const balance = (inv.totals?.balance || 0).toFixed(2);
    
    doc.text(customerName.substring(0, 25), 50, y);
    doc.text(date, 200, y);
    doc.text(status, 280, y);
    doc.text(`₹${total}`, 350, y);
    doc.text(`₹${balance}`, 420, y);
    
    y += itemHeight;
  });
}

function formatExpensesPDF(doc, expenses) {
  const tableTop = 100;
  const itemHeight = 20;
  let y = tableTop;
  
  // Table header
  doc.fontSize(10).font('Helvetica-Bold');
  doc.text('Category', 50, y);
  doc.text('Vendor', 200, y);
  doc.text('Amount', 350, y);
  doc.text('Date', 420, y);
  
  y += itemHeight;
  doc.moveTo(50, y).lineTo(550, y).stroke();
  y += 10;
  
  // Table rows
  doc.font('Helvetica').fontSize(9);
  expenses.forEach((exp) => {
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
    
    const category = exp.category || 'N/A';
    const vendor = exp.vendor || 'N/A';
    const amount = (exp.amount || 0).toFixed(2);
    const date = exp.occurredAt ? new Date(exp.occurredAt).toLocaleDateString() : 'N/A';
    
    doc.text(category.substring(0, 25), 50, y);
    doc.text(vendor.substring(0, 25), 200, y);
    doc.text(`₹${amount}`, 350, y);
    doc.text(date, 420, y);
    
    y += itemHeight;
  });
}

async function buildCsv(type, start, end) {
  const rows = await buildRows(type, start, end);
  if (!rows) return null;
  if (!rows.length) return 'no data\n';
  const headers = Object.keys(flatten(rows[0]));
  const lines = [headers.join(',')];
  rows.forEach((r) => {
    const flat = flatten(r);
    lines.push(headers.map((h) => escapeCsv(flat[h])).join(','));
  });
  return lines.join('\n');
}

function flatten(obj, prefix = '', res = {}) {
  Object.entries(obj).forEach(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      flatten(v, key, res);
    } else {
      res[key] = v;
    }
  });
  return res;
}

function escapeCsv(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export default router;

