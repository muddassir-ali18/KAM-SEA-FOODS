import * as XLSX from 'xlsx';

export function exportToExcel(data, filename, headers) {
  const ws = XLSX.utils.json_to_sheet(data, { header: headers || Object.keys(data[0] || {}) });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function readExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);
        resolve(jsonData);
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
  } else if (type === 'products') {
    template = [
      { Name: 'Product Name', Price: 100 }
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

