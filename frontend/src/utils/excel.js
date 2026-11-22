import * as XLSX from 'xlsx';

export function exportToExcel(data, filename, headers, includeHeader = false) {
  let ws;
  
  if (includeHeader && data.length > 0) {
    // Get column headers
    const columnHeaders = headers || Object.keys(data[0] || {});
    const numCols = columnHeaders.length;
    
    // Build array of arrays: header row, then column headers, then data
    const aoa = [];
    
    // First row: "KAM" header (merged across all columns)
    const headerRow = ['KAM'];
    for (let i = 1; i < numCols; i++) {
      headerRow.push('');
    }
    aoa.push(headerRow);
    
    // Second row: column headers
    aoa.push(columnHeaders);
    
    // Remaining rows: data
    data.forEach(row => {
      const dataRow = columnHeaders.map(header => row[header] ?? '');
      aoa.push(dataRow);
    });
    
    // Create worksheet from array of arrays
    ws = XLSX.utils.aoa_to_sheet(aoa);
    
    // Merge cells for the header (A1 spans all columns)
    if (!ws['!merges']) ws['!merges'] = [];
    ws['!merges'].push({ s: { r: 0, c: 0 }, e: { r: 0, c: numCols - 1 } });
    
    // Ensure A1 has the value
    ws['A1'] = { t: 's', v: 'KAM' };
  } else {
    ws = XLSX.utils.json_to_sheet(data, { header: headers || Object.keys(data[0] || {}) });
  }
  
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

const HEADER_LABELS = new Set([
  'name',
  'customer name',
  'customer',
  'party name',
  'phone',
  'mobile',
  'contact',
  'email',
  'previous balance',
  'billing address'
]);

function isLikelyHeaderCell(cell) {
  const s = String(cell ?? '')
    .trim()
    .toLowerCase();
  return HEADER_LABELS.has(s);
}

/** Parse sheet even when row 1 is a title (e.g. KAM) and headers are on row 2+. */
export function sheetRowsFromWorkbookSheet(sheet) {
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!aoa.length) return [];

  let headerIndex = -1;
  for (let i = 0; i < Math.min(aoa.length, 25); i++) {
    const hits = (aoa[i] || []).filter(isLikelyHeaderCell).length;
    if (hits >= 1) {
      headerIndex = i;
      break;
    }
  }

  if (headerIndex < 0) {
    return XLSX.utils.sheet_to_json(sheet, { defval: '' });
  }

  const headers = (aoa[headerIndex] || []).map((h) => String(h ?? '').trim());
  const rows = [];
  for (let i = headerIndex + 1; i < aoa.length; i++) {
    const line = aoa[i];
    if (!line?.some((c) => c != null && String(c).trim() !== '')) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = line[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

/** Case-insensitive column lookup for import spreadsheets. */
export function getImportField(row, ...aliases) {
  const map = new Map(
    Object.entries(row || {}).map(([k, v]) => [String(k).trim().toLowerCase(), v])
  );
  for (const alias of aliases) {
    const key = alias.toLowerCase();
    if (!map.has(key)) continue;
    const v = map.get(key);
    if (v != null && v !== '') return v;
  }
  return undefined;
}

export function readExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        resolve(sheetRowsFromWorkbookSheet(firstSheet));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

export function downloadTemplate(type) {
  let template = [];
  
  if (type === 'customers') {
    template = [
      { Name: 'Customer Name', Email: 'email@example.com', Phone: '+1234567890', 'Billing Address': 'Address here' }
    ];
  } else if (type === 'suppliers') {
    template = [
      { Name: 'Supplier Name', Email: 'email@example.com', Phone: '+1234567890', Address: 'Address here', 'Previous Balance': 0 }
    ];
  } else if (type === 'products') {
    template = [
      { Name: 'Product Name', 'Supplier Name': 'Supplier Name', Price: 100, Unit: 'kg' }
    ];
  } else if (type === 'stocks') {
    template = [
      { Supplier: 'Supplier Name', 'Product Name': 'Product Name', Quantity: 100, Unit: 'kg', Location: 'Warehouse A', 'Min Level': 10, 'Max Level': 500 }
    ];
  } else if (type === 'expenses') {
    template = [
      { Category: 'Office Supplies', Vendor: 'Vendor Name', Amount: 1000, Notes: 'Notes here', Date: '2024-12-11' }
    ];
  } else if (type === 'invoices') {
    template = [
      { 
        'Customer Name': 'Customer Name',
        'Item Description': 'Item 1',
        Quantity: 1,
        'Unit Price': 100,
        'Tax Rate (%)': 18,
        'Due Date': '2024-12-31'
      }
    ];
  }
  
  exportToExcel(template, `${type}_template`, Object.keys(template[0] || {}));
}

