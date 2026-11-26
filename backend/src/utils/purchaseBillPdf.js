import PDFDocument from 'pdfkit';

function formatInr(amount) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    Number(amount) || 0
  );
}

/**
 * @param {object} purchase - purchase document from Mongo
 * @returns {Promise<Buffer>}
 */
export async function renderPurchaseBillPdf(purchase) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(22).fillColor('#2563eb').text('KAM', { align: 'center' });
    doc.fillColor('#000').fontSize(14).text('A.R.MARINE FOOD', { align: 'center' });
    doc.fontSize(9).text('(SEA FOOD COMMISSION AGENT)', { align: 'center' });
    doc.text('OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007', { align: 'center' });
    doc.text('SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002', { align: 'center' });
    doc.moveDown();

    doc.fontSize(14).text('PURCHASE BILL', { align: 'center', underline: true });
    doc.moveDown();

    const t = purchase.totals || {};
    doc.fontSize(10);
    doc.text(`Supplier: ${purchase.supplier || 'N/A'}`);
    doc.text(`Invoice Number: ${purchase.invoiceNumber || 'N/A'}`);
    doc.text(
      `Date: ${
        purchase.purchaseDate
          ? new Date(purchase.purchaseDate).toLocaleDateString('en-IN')
          : purchase.createdAt
            ? new Date(purchase.createdAt).toLocaleDateString('en-IN')
            : 'N/A'
      }`
    );
    doc.text(`Payment Method: ${purchase.paymentMethod || 'N/A'}`);
    doc.text(`Payment Status: ${purchase.paymentStatus || 'pending'}`);
    doc.moveDown();

    doc.fontSize(11).text('ITEMS', { underline: true });
    doc.moveDown(0.5);

    const colX = { num: 40, desc: 70, qty: 320, price: 380, line: 460 };
    doc.fontSize(9).font('Helvetica-Bold');
    const headerY = doc.y;
    doc.text('#', colX.num, headerY, { width: 25 });
    doc.text('Description', colX.desc, headerY, { width: 240 });
    doc.text('Qty', colX.qty, headerY, { width: 50, align: 'right' });
    doc.text('Price', colX.price, headerY, { width: 70, align: 'right' });
    doc.text('Amount', colX.line, headerY, { width: 90, align: 'right' });
    doc.moveDown();
    doc.font('Helvetica');

    (purchase.items || []).forEach((item, idx) => {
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
    const rows = [
      ['Subtotal:', formatInr(t.subtotal)],
      ['Expense:', formatInr(t.expense)]
    ];
    if (Math.abs(t.roundOff || 0) >= 0.005) {
      rows.push(['Round off:', formatInr(t.roundOff)]);
    }
    rows.push(
      ['Grand Total:', formatInr(t.grandTotal ?? t.total)],
      ['Paid:', formatInr(t.paid)],
      ['Balance:', formatInr(t.balance)]
    );
    rows.forEach(([label, val]) => {
      doc.font('Helvetica-Bold').text(label, 320, doc.y, { width: 120, continued: true });
      doc.font('Helvetica').text(val, { align: 'right' });
    });

    doc.end();
  });
}