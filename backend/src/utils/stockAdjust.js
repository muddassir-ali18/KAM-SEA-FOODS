import Stock from '../models/Stock.js';
import { parseProductSupplier } from './productStockLabel.js';

function normalizeItemRef(value) {
  if (!value) return null;
  if (typeof value === 'object' && value._id) return value._id.toString();
  return value.toString();
}

async function findStockForItem(item) {
  if (item.stockId) {
    return Stock.findById(item.stockId);
  }

  const productId = normalizeItemRef(item.productId);
  if (!productId) return null;

  const supplierName = (item.supplierName || parseProductSupplier(item.description).supplierName || '').trim();

  if (supplierName) {
    let stock = await Stock.findOne({
      productId,
      supplierName,
      quantity: { $gt: 0 }
    }).sort({ addedToStockDate: 1 });
    if (!stock) {
      stock = await Stock.findOne({ productId, supplierName }).sort({ addedToStockDate: 1 });
    }
    if (stock) return stock;
  }

  let stock = await Stock.findOne({ productId, quantity: { $gt: 0 } }).sort({ addedToStockDate: 1 });
  if (!stock) {
    stock = await Stock.findOne({ productId }).sort({ addedToStockDate: 1 });
  }
  return stock;
}

export async function adjustStockForItems(items = [], mode = 'deduct') {
  const multiplier = mode === 'restore' ? 1 : -1;

  for (const item of items) {
    const qty = Number(item.qty) || 0;
    if (qty <= 0) continue;

    const stock = await findStockForItem(item);
    if (!stock) continue;

    if (multiplier < 0) {
      stock.quantity = Math.max((stock.quantity || 0) - qty, 0);
    } else {
      stock.quantity = (stock.quantity || 0) + qty;
    }
    await stock.save();
  }
}
