export function productSupplierLabel(productName, supplierName) {
  const product = (productName || '').trim();
  const supplier = (supplierName || '').trim();
  if (!product) return supplier;
  if (!supplier) return product;
  return `${product} - ${supplier}`;
}

export function parseProductSupplier(description) {
  const text = (description || '').trim();
  const idx = text.lastIndexOf(' - ');
  if (idx <= 0) return { productName: text, supplierName: '' };
  return {
    productName: text.slice(0, idx).trim(),
    supplierName: text.slice(idx + 3).trim()
  };
}

export function stockProductId(stock) {
  if (!stock?.productId) return '';
  if (typeof stock.productId === 'object') return stock.productId._id || '';
  return stock.productId;
}
