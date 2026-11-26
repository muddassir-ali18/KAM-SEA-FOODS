import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { buildInvoiceTotals } from './invoiceFinancials.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function formatInr(amount) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    Number(amount) || 0
  );
}

/**
 * @param {object} invoice - populated invoice with financialSummary optional
 * @returns {Promise<Buffer>}
 */
export async function renderInvoiceBillPdf(invoice, financialSummary) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const candidates = [
      path.join(__dirname, '../../frontend/public/favicon.png'),
      path.join(__dirname, '../../../frontend/public/favicon.png'),
      path.join(__dirname, '../../../favicon.png')
    ];
    const logo = candidates.find((p) => fs.existsSync(p)) || null;
    if (logo) {
      try {
        doc.image(logo, doc.page.width / 2 - 40, 40, { width: 80 });
        doc.moveDown(3);
      } catch {
        doc.fontSize(22).fillColor('#2563eb').text('KAM', { align: 'center' });
        doc.moveDown();
      }
    } else {
      doc.fontSize(22).fillColor('#2563eb').text('KAM', { align: 'center' });
      doc.moveDown();
    }

    doc.fillColor('#000').fontSize(14).text('BILL DETAILS', { align: 'center', underline: true });
    doc.moveDown();

    const fin =
      financialSummary ||
      buildInvoiceTotals({
        items: invoice.items || [],
        expense: invoice.totals?.expense ?? invoice.expense ?? 0,
        previousBalance: invoice.totals?.previousBalance ?? 0,
        paid: invoice.totals?.paid ?? 0
      });

    doc.fontSize(10);
    doc.text(`Bill Number: ${invoice.billNumber || 'N/A'}`);
    doc.text(`Customer: ${invoice.customerId?.name || 'Unknown'}`);
    doc.text(
      `Date: ${invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString('en-IN') : 'N/A'}`
    );
  doc.text(
      `Due Date: ${invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A'}`
    );
    doc.moveDown();

    doc.fontSize(11).text('ITEMS', { underline: true });
    doc.moveDown(0.5);

    const colX = { num: 40, desc: 70, qty: 320, price: 380, line: 460 };
    doc.fontSize(9).font('Helvetica-Bold');
    doc.text('#', colX.num, doc.y, { width: 25 });
    doc.text('Description', colX.desc, doc.y - 12, { width: 240 });
    doc.text('Qty', colX.qty, doc.y - 12, { width: 50, align: 'right' });
    doc.text('Price', colX.price, doc.y - 12, { width: 70, align: 'right' });
    doc.text('Amount', colX.line, doc.y - 12, { width: 90, align: 'right' });
    doc.moveDown();
    doc.font('Helvetica');

    (invoice.items || []).forEach((item, idx) => {
      const y = doc.y;
      const line = (Number(item.qty) || 0) * (Number(item.price) || 0);
      doc.text(String(idx + 1), colX.num, y, { width: 25 });
      doc.text(item.description || 'N/A', colX.desc, y, { width: 240 });
      doc.text(String(item.qty ?? 0), colX.qty, y, { width: 50, align: 'right' });
      doc.text(formatInr(item.price), colX.price, y, { width: 70, align: 'right' });
      doc.text(formatInr(line), colX.line, y, { width: 90, align: 'right' });
      doc.moveDown(0.6);
    });

    doc.moveDown();
    doc.fontSize(10);
    const summary = [
      ['Subtotal:', formatInr(fin.subtotal)],
      ['Bill Total (today):', formatInr(fin.billAmount)],
      ['Previous Balance:', formatInr(fin.previousBalance)],
      ['Grand Total:', formatInr(fin.grandTotal)],
      ['Paid:', formatInr(fin.paid)],
      ['Balance Due:', formatInr(fin.totalBalance ?? fin.balance)]
    ];
    if (Math.abs(fin.roundOff || 0) >= 0.005) {
      summary.splice(1, 0, ['Round off:', formatInr(fin.roundOff)]);
    }
    summary.forEach(([label, val]) => {
      doc.font('Helvetica-Bold').text(label, 320, doc.y, { width: 120, continued: true });
      doc.font('Helvetica').text(val, { align: 'right' });
    });

    doc.end();
  });
}