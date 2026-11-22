import Stock from '../models/Stock.js';
import Product from '../models/Product.js';

function normalizeProductId(value) {
  if (!value) return null;
  if (typeof value === 'object' && value._id) return value._id.toString();
  const s = String(value).trim();
  return s || null;
}

/**
 * Create or update stock rows for each purchase line (productId + qty).
 * One stock document per (purchaseId, productId).
 */
export async function syncPurchaseItemsToStock(purchase) {
  if (!purchase?._id) return;

  const purchaseId = purchase._id;
  const supplierName = String(purchase.supplier || '').trim();
  const purchaseDate = purchase.purchaseDate || new Date();
  const invoiceRef = purchase.invoiceNumber || String(purchaseId).slice(-6);

  const activeProductIds = new Set();
  let itemsChanged = false;

  for (const item of purchase.items || []) {
    const qty = Number(item.qty) || 0;
    if (qty <= 0) continue;

    const productId = normalizeProductId(item.productId);
    if (!productId) continue;

    const product = await Product.findById(productId).lean();
    if (!product) continue;

    activeProductIds.add(productId);
    const unit = product.measurementUnit || 'kg';
    const resolvedSupplier = supplierName || product.supplierName || 'Unknown';

    let stock = await Stock.findOne({ purchaseId, productId });

    if (stock) {
      stock.quantity = qty;
      stock.supplierName = resolvedSupplier;
      stock.unit = unit;
      stock.purchaseDate = purchaseDate;
      if (!stock.notes) {
        stock.notes = `From purchase ${invoiceRef}`;
      }
      await stock.save();
    } else {
      await Stock.create({
        productId,
        supplierName: resolvedSupplier,
        quantity: qty,
        unit,
        purchaseId,
        purchaseDate,
        addedToStockDate: new Date(),
        notes: `From purchase ${invoiceRef}`
      });
    }

    if ((item.stockQty || 0) !== qty) {
      item.stockQty = qty;
      itemsChanged = true;
    }
  }

  const linked = await Stock.find({ purchaseId });
  for (const stock of linked) {
    const pid = stock.productId?.toString();
    if (!activeProductIds.has(pid)) {
      await Stock.findByIdAndDelete(stock._id);
    }
  }

  if (itemsChanged && typeof purchase.markModified === 'function') {
    purchase.markModified('items');
    await purchase.save();
  }
}

export async function removeStockForPurchase(purchaseId) {
  if (!purchaseId) return;
  await Stock.deleteMany({ purchaseId });
}