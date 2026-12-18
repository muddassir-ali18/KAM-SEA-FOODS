/**
 * Isolated client-side store for Stitch UI modules whose backend APIs do not
 * exist in this phase (Super Admin governance/RBAC demo accounts, Sales POS
 * held bills & shift counters, Attendance Register, Business Settings
 * preferences, and Proposed future modules: Orders & Deliveries, Seafood
 * Batches, Wastage & Spoilage), plus offline read-only preview fallback.
 *
 * Never mutates backend schemas or fabricates real backend persistence.
 */

const PREFIX = 'kam_stitch_mock_v1:';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues in restricted browsers
  }
}

export function normalizeRole(role) {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'accountant') return 'sub_admin';
  if (r === 'attendance') return 'staff';
  if (['super_admin', 'admin', 'sub_admin', 'sales', 'staff'].includes(r)) return r;
  return 'admin';
}

export function getRoleLabel(role) {
  switch (normalizeRole(role)) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin':
      return 'Admin';
    case 'sub_admin':
      return 'Accountant';
    case 'sales':
      return 'Sales (POS)';
    case 'staff':
      return 'Attendance';
    default:
      return 'Admin';
  }
}

export function getDefaultRouteForRole(role) {
  switch (normalizeRole(role)) {
    case 'sales':
      return '/pos';
    case 'staff':
      return '/attendance';
    case 'sub_admin':
      return '/accountant';
    default:
      return '/';
  }
}

export const ROLE_PERMISSION_MATRIX = [
  {
    module: 'Dashboard & Executive KPIs',
    super_admin: 'Full Access',
    admin: 'Full Access',
    sub_admin: 'Full Access',
    sales: 'Counter Only'
  },
  {
    module: 'Sales POS & Retail Counter',
    super_admin: 'Full Access',
    admin: 'Full Access',
    sub_admin: 'View Only',
    sales: 'Full Access'
  },
  {
    module: 'Invoices (Credit & Cash)',
    super_admin: 'Full + Audit',
    admin: 'Create / Edit / Delete',
    sub_admin: 'Create / View',
    sales: 'Create / Print'
  },
  {
    module: 'Customers & Ledgers',
    super_admin: 'Full + Balance Adjust',
    admin: 'Create / Edit / Delete',
    sub_admin: 'View + Statement',
    sales: 'View + Select'
  },
  {
    module: 'Collections & Payments',
    super_admin: 'Full Access',
    admin: 'Create / Edit / Delete',
    sub_admin: 'Record + Verify',
    sales: 'Record Counter'
  },
  {
    module: 'Suppliers & Purchases',
    super_admin: 'Full Access',
    admin: 'Create / Edit / Delete',
    sub_admin: 'Create / View',
    sales: 'Restricted'
  },
  {
    module: 'Financial Reports & P&L',
    super_admin: 'All Reports',
    admin: 'All Reports',
    sub_admin: 'Finance + GST',
    sales: 'Sales Only'
  },
  {
    module: 'Staff & RBAC Management',
    super_admin: 'Full Governance',
    admin: 'Manage Staff',
    sub_admin: 'Restricted',
    sales: 'Restricted'
  }
];

const INITIAL_EXTENDED_USERS = [
  { _id: 'mock-sa-1', username: 'MGM (Super Admin)', email: 'superadmin@kamseafoods.com', role: 'super_admin', branch: 'All Branches', status: 'Active', isMockOnly: true },
  { _id: 'mock-adm-1', username: 'MGM Admin', email: 'admin@kamseafoods.com', role: 'admin', branch: 'Chennai Central', status: 'Active', isMockOnly: true },
  { _id: 'mock-acc-1', username: 'R. Karthik', email: 'accounts@kamseafoods.com', role: 'sub_admin', branch: 'Chennai Central', status: 'Active', isMockOnly: true },
  { _id: 'mock-pos-1', username: 'S. Murugan', email: 'pos@kamseafoods.com', role: 'sales', branch: 'Kasimedu Counter 1', status: 'Active', isMockOnly: true },
  { _id: 'mock-stf-1', username: 'K. Selvam', email: 'attendance@kamseafoods.com', role: 'staff', branch: 'Harbour Cold Storage', status: 'Active', isMockOnly: true }
];

export function getExtendedMockUsers() {
  return readJson('extended_users', INITIAL_EXTENDED_USERS);
}

export function addExtendedMockUser(user) {
  const current = getExtendedMockUsers();
  const next = [{ ...user, _id: `mock-u-${Date.now()}`, status: 'Active', isMockOnly: true }, ...current];
  writeJson('extended_users', next);
  return next;
}

const INITIAL_ATTENDANCE_STAFF = [
  { id: 'STF-01', name: 'S. Murugan', role: 'Sales Counter', branch: 'Kasimedu Harbour', shift: '05:30 AM - 02:30 PM', status: 'Present', inTime: '05:24 AM', payableDays: 24, presentDays: 23, halfDays: 1, absentDays: 0 },
  { id: 'STF-02', name: 'R. Karthik', role: 'Accountant', branch: 'Chennai Central', shift: '09:00 AM - 06:30 PM', status: 'Present', inTime: '08:55 AM', payableDays: 24, presentDays: 24, halfDays: 0, absentDays: 0 },
  { id: 'STF-03', name: 'K. Selvam', role: 'Cold Storage Lead', branch: 'Chennai Central', shift: '06:00 AM - 03:00 PM', status: 'Present', inTime: '05:58 AM', payableDays: 23.5, presentDays: 23, halfDays: 1, absentDays: 0 },
  { id: 'STF-04', name: 'P. Vijay', role: 'Dispatch & Crate Loader', branch: 'Kasimedu Harbour', shift: '05:00 AM - 02:00 PM', status: 'Half-Day', inTime: '07:45 AM', payableDays: 22.5, presentDays: 21, halfDays: 3, absentDays: 0 },
  { id: 'STF-05', name: 'M. Arun', role: 'Ice & Packing Crew', branch: 'Chennai Central', shift: '06:00 AM - 03:00 PM', status: 'Present', inTime: '06:02 AM', payableDays: 23, presentDays: 22, halfDays: 2, absentDays: 0 },
  { id: 'STF-06', name: 'D. Ganesh', role: 'POS Cashier', branch: 'Kasimedu Harbour', shift: '06:30 AM - 03:30 PM', status: 'Present', inTime: '06:21 AM', payableDays: 24, presentDays: 24, halfDays: 0, absentDays: 0 },
  { id: 'STF-07', name: 'N. Ramesh', role: 'Chiller Van Driver', branch: 'Chennai Central', shift: '04:30 AM - 01:30 PM', status: 'Absent', inTime: '—', payableDays: 21, presentDays: 20, halfDays: 2, absentDays: 2 },
  { id: 'STF-08', name: 'A. Prakash', role: 'Grading & Sorting', branch: 'Kasimedu Harbour', shift: '05:30 AM - 02:30 PM', status: 'Present', inTime: '05:30 AM', payableDays: 23, presentDays: 23, halfDays: 0, absentDays: 1 }
];

export function getAttendanceRecords(dateKey = '2026-12-14') {
  const map = readJson('attendance_by_date', {});
  return map[dateKey] || INITIAL_ATTENDANCE_STAFF;
}

export function saveAttendanceRecords(dateKey, rows) {
  const map = readJson('attendance_by_date', {});
  map[dateKey] = rows;
  writeJson('attendance_by_date', map);
  return rows;
}

const DEFAULT_SETTINGS = {
  businessName: 'KAM SEA FOODS',
  tradeName: 'KAM SEA FOODS WHOLESALE & RETAIL',
  phone: '+91 98400 72190',
  email: 'accounts@kamseafoods.com',
  address: 'No. 42, Kasimedu Fishing Harbour Main Road, Royapuram, Chennai, Tamil Nadu 600013',
  gstin: '33AAACK8421H1Z9',
  invoicePrefix: 'INV-2026-',
  paymentTermsDays: '7',
  defaultGstRate: '0',
  invoiceFooterNote: 'Fresh seafood once weighed & dispatched cannot be returned. Subject to Chennai jurisdiction.',
  razorpayMode: 'Sandbox / Test Mode',
  razorpayKeyId: 'rzp_test_KAM9482710XYZ',
  whatsappAutoSend: true,
  allowNegativeStock: false
};

export function getBusinessSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson('business_settings', {}) };
}

export function saveBusinessSettings(patch) {
  const next = { ...getBusinessSettings(), ...patch };
  writeJson('business_settings', next);
  return next;
}

export function getPosHeldBills() {
  return readJson('pos_held_bills', []);
}

export function savePosHeldBills(list) {
  writeJson('pos_held_bills', list);
  return list;
}

export const INITIAL_PROPOSED_ORDERS = [
  { id: 'ORD-408', customer: 'Hotel Saravana Bhavan (T. Nagar)', vehicle: 'TN-01-CD-4418 (Chiller)', crates: 14, window: '06:00 AM - 07:30 AM', status: 'Out for Delivery', amount: 48600 },
  { id: 'ORD-409', customer: 'ITC Grand Chola Kitchen', vehicle: 'TN-01-CH-9021 (Reefer)', crates: 22, window: '07:00 AM - 08:15 AM', status: 'Dispatched', amount: 94250 },
  { id: 'ORD-410', customer: 'Suresh Sea Kitchen', vehicle: 'Local Tempo (Harbour)', crates: 8, window: '08:30 AM - 09:30 AM', status: 'Packing Ice', amount: 18400 },
  { id: 'ORD-411', customer: 'SENTHAMARAI Retail', vehicle: 'Self Pickup (Cold Room 1)', crates: 5, window: '09:00 AM', status: 'Ready for Pickup', amount: 12350 },
  { id: 'ORD-412', customer: 'Marina Bay Catering', vehicle: 'TN-04-AB-1182', crates: 11, window: '10:30 AM - 12:00 PM', status: 'Delivered', amount: 31800 }
];

export const INITIAL_PROPOSED_BATCHES = [
  { lotId: 'LOT-261214-VF1', product: 'King Fish (Vanjaram)', catchDate: '14 Dec 2026', supplier: 'BFA/CEN', grade: 'Grade A • Export Cut', remainingKg: 142.5, tempC: '-1.5°C', expiryHours: 38 },
  { lotId: 'LOT-261214-TP2', product: 'Tiger Prawns (Jhinga 16/20)', catchDate: '14 Dec 2026', supplier: 'AJC/KVR', grade: 'Grade A • De-headed', remainingKg: 68.0, tempC: '-2.0°C', expiryHours: 32 },
  { lotId: 'LOT-261213-MC4', product: 'Blue & Mud Crab Live', catchDate: '13 Dec 2026', supplier: 'VKS/NGT', grade: 'Live Tank • Large', remainingKg: 45.0, tempC: '4.0°C', expiryHours: 18 },
  { lotId: 'LOT-261213-PF8', product: 'White Pomfret (Vaval)', catchDate: '13 Dec 2026', supplier: 'SWAMY/TUNI', grade: 'Whole Ungutted 400g+', remainingKg: 94.0, tempC: '-1.8°C', expiryHours: 24 },
  { lotId: 'LOT-261214-SQ3', product: 'Indian Squid Whole Cleaned', catchDate: '14 Dec 2026', supplier: 'SK/CEN', grade: 'Flash Iced', remainingKg: 82.0, tempC: '-2.2°C', expiryHours: 46 }
];

export function getProposedWastageLogs() {
  return readJson('proposed_wastage_logs', [
    { id: 'WST-104', date: '14 Dec 2026', product: 'White Pomfret (Vaval)', lot: 'LOT-261213-PF8', qtyKg: 3.5, cause: 'Ice melt / belly burst', unit: 'Cold Room 02', estLoss: 2975 },
    { id: 'WST-103', date: '13 Dec 2026', product: 'Mud Crab Live', lot: 'LOT-261212-MC1', qtyKg: 2.0, cause: 'Mortality in holding tank', unit: 'Live Tank A', estLoss: 1900 },
    { id: 'WST-102', date: '12 Dec 2026', product: 'Sardine (Mathi)', lot: 'LOT-261212-SD9', qtyKg: 6.5, cause: 'End-of-day unsold spoilage', unit: 'Cold Room 01', estLoss: 1170 }
  ]);
}

export function addProposedWastageLog(entry) {
  const current = getProposedWastageLogs();
  const next = [{ ...entry, id: `WST-${105 + current.length}`, date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) }, ...current];
  writeJson('proposed_wastage_logs', next);
  return next;
}

export const DEMO_DASHBOARD_FALLBACK = {
  summary: {
    totalRevenue: 4842500,
    totalCollected: 3918400,
    totalPending: 924100,
    totalPurchases: 2814000,
    totalExpenses: 640995,
    netProfit: 1387505,
    invoiceCount: 93,
    customerCount: 48
  },
  weeklySeries: [
    { day: 'Mon', sales: 142000, collections: 118000 },
    { day: 'Tue', sales: 168000, collections: 134000 },
    { day: 'Wed', sales: 129000, collections: 145000 },
    { day: 'Thu', sales: 194000, collections: 152000 },
    { day: 'Fri', sales: 215000, collections: 179000 },
    { day: 'Sat', sales: 248000, collections: 204000 },
    { day: 'Sun', sales: 176000, collections: 161000 }
  ],
  recentInvoices: [
    { _id: 'demo-inv-93', billNumber: '93', customerId: { _id: 'demo-c-1', name: 'SENTHAMARAI' }, issuedAt: '2026-12-14T06:30:00Z', customerType: 'credit', status: 'partial', totals: { subtotal: 42500, tax: 0, total: 42500, paid: 20000, balance: 22500 } },
    { _id: 'demo-inv-92', billNumber: '92', customerId: { _id: 'demo-c-2', name: 'A. MURUGAN' }, issuedAt: '2026-12-14T05:45:00Z', customerType: 'credit', status: 'sent', totals: { subtotal: 18400, tax: 0, total: 18400, paid: 0, balance: 18400 } },
    { _id: 'demo-inv-91', billNumber: '91', customerId: { _id: 'demo-c-3', name: 'Walk-in Cash' }, issuedAt: '2026-12-13T11:20:00Z', customerType: 'cash', status: 'paid', totals: { subtotal: 6450, tax: 0, total: 6450, paid: 6450, balance: 0 } },
    { _id: 'demo-inv-90', billNumber: '90', customerId: { _id: 'demo-c-4', name: 'C VALLI' }, issuedAt: '2026-12-13T07:10:00Z', customerType: 'credit', status: 'paid', totals: { subtotal: 31200, tax: 0, total: 31200, paid: 31200, balance: 0 } },
    { _id: 'demo-inv-89', billNumber: '89', customerId: { _id: 'demo-c-5', name: 'THANGAVEL' }, issuedAt: '2026-12-12T06:50:00Z', customerType: 'credit', status: 'partial', totals: { subtotal: 27900, tax: 0, total: 27900, paid: 15000, balance: 12900 } }
  ],
  customers: [
    { _id: 'demo-c-1', name: 'SENTHAMARAI', contacts: { phone: '+91 98401 11220', email: 'senthamarai@chennaifish.in' }, billingAddress: 'Kasimedu Market Stall 14, Chennai', previousBalance: 45000 },
    { _id: 'demo-c-2', name: 'A. MURUGAN', contacts: { phone: '+91 98402 44190', email: 'murugan.seafood@gmail.com' }, billingAddress: 'Saidapet Fish Market, Chennai', previousBalance: 18400 },
    { _id: 'demo-c-4', name: 'C VALLI', contacts: { phone: '+91 94440 88210', email: '' }, billingAddress: 'Mylapore Tank Square, Chennai', previousBalance: 12000 },
    { _id: 'demo-c-5', name: 'THANGAVEL', contacts: { phone: '+91 98841 77310', email: '' }, billingAddress: 'Vanagaram Wholesale Yard, Chennai', previousBalance: 32500 },
    { _id: 'demo-c-6', name: 'Suresh Hotel Kitchen', contacts: { phone: '+91 97909 55102', email: 'procurement@sureshhotel.in' }, billingAddress: 'T. Nagar Pondy Bazaar, Chennai', previousBalance: 0 }
  ],
  products: [
    { _id: 'demo-p-1', name: 'King Fish (Vanjaram)', price: 920, supplierName: 'BFA/CEN', measurementUnit: 'kg', category: 'Fresh Fish' },
    { _id: 'demo-p-2', name: 'Tiger Prawns (Jhinga)', price: 780, supplierName: 'AJC/KVR', measurementUnit: 'kg', category: 'Prawns & Shrimp' },
    { _id: 'demo-p-3', name: 'White Pomfret (Vaval)', price: 850, supplierName: 'SWAMY/TUNI', measurementUnit: 'kg', category: 'Fresh Fish' },
    { _id: 'demo-p-4', name: 'Blue & Mud Crab', price: 950, supplierName: 'VKS/NGT', measurementUnit: 'kg', category: 'Crabs & Shellfish' },
    { _id: 'demo-p-5', name: 'Indian Squid Whole', price: 460, supplierName: 'SK/CEN', measurementUnit: 'kg', category: 'Squid & Specialty' },
    { _id: 'demo-p-6', name: 'White Prawns (Vellai Eral)', price: 540, supplierName: 'AJC/KVR', measurementUnit: 'kg', category: 'Prawns & Shrimp' },
    { _id: 'demo-p-7', name: 'Red Snapper (Sankara)', price: 490, supplierName: 'BFA/CEN', measurementUnit: 'kg', category: 'Fresh Fish' },
    { _id: 'demo-p-8', name: 'Black Pomfret (Karuppu Vaval)', price: 720, supplierName: 'MRA/GNT', measurementUnit: 'kg', category: 'Fresh Fish' },
    { _id: 'demo-p-9', name: 'Rock Lobster (Singi Eral)', price: 1650, supplierName: 'VKS/NGT', measurementUnit: 'kg', category: 'Crabs & Shellfish' }
  ],
  stocks: [
    { _id: 'demo-s-1', productId: 'demo-p-1', productName: 'King Fish (Vanjaram)', supplierName: 'BFA/CEN', openingQty: 80, purchasedQty: 120, soldQty: 57.5, remainingQty: 142.5, unit: 'kg', storageLocation: 'Cold Room 01' },
    { _id: 'demo-s-2', productId: 'demo-p-2', productName: 'Tiger Prawns (Jhinga)', supplierName: 'AJC/KVR', openingQty: 40, purchasedQty: 90, soldQty: 62, remainingQty: 68, unit: 'kg', storageLocation: 'Blast Chiller A' },
    { _id: 'demo-s-3', productId: 'demo-p-3', productName: 'White Pomfret (Vaval)', supplierName: 'SWAMY/TUNI', openingQty: 50, purchasedQty: 110, soldQty: 142, remainingQty: 18, unit: 'kg', storageLocation: 'Cold Room 02' },
    { _id: 'demo-s-4', productId: 'demo-p-4', productName: 'Blue & Mud Crab', supplierName: 'VKS/NGT', openingQty: 25, purchasedQty: 45, soldQty: 25, remainingQty: 45, unit: 'kg', storageLocation: 'Live Tank A' },
    { _id: 'demo-s-5', productId: 'demo-p-5', productName: 'Indian Squid Whole', supplierName: 'SK/CEN', openingQty: 30, purchasedQty: 80, soldQty: 28, remainingQty: 82, unit: 'kg', storageLocation: 'Cold Room 01' },
    { _id: 'demo-s-6', productId: 'demo-p-9', productName: 'Rock Lobster (Singi Eral)', supplierName: 'VKS/NGT', openingQty: 12, purchasedQty: 18, soldQty: 21.5, remainingQty: 8.5, unit: 'kg', storageLocation: 'Live Tank B' }
  ],
  collections: [
    { _id: 'demo-col-1', customerId: { _id: 'demo-c-1', name: 'SENTHAMARAI' }, amount: 2800, discount: 0, netAmount: 2800, paymentDate: '2026-12-13T09:00:00Z', paymentMethod: 'Cash', enteredBy: { username: 'MGM', role: 'admin' }, notes: 'Morning market counter settlement' },
    { _id: 'demo-col-2', customerId: { _id: 'demo-c-4', name: 'C VALLI' }, amount: 4295, discount: 0, netAmount: 4295, paymentDate: '2026-12-13T10:15:00Z', paymentMethod: 'UPI', enteredBy: { username: 'R. Karthik', role: 'sub_admin' }, notes: 'GPay ref 634912' },
    { _id: 'demo-col-3', customerId: { _id: 'demo-c-5', name: 'THANGAVEL' }, amount: 15000, discount: 100, netAmount: 14900, paymentDate: '2026-12-12T15:30:00Z', paymentMethod: 'Bank Transfer', enteredBy: { username: 'MGM', role: 'admin' }, notes: 'Bill #89 partial payment' }
  ],
  suppliers: [
    { _id: 'demo-sup-1', name: 'BFA/CEN', contacts: { phone: '+91 98410 22301', email: 'dispatch@bfacen.in' }, address: 'Chennai Boat Basin, Kasimedu', previousBalance: 82975, totalPurchased: 485000, paidAmount: 402025, balance: 82975 },
    { _id: 'demo-sup-2', name: 'AJC/KVR', contacts: { phone: '+91 94432 18409', email: 'ajckvr@seacatch.in' }, address: 'Nagapattinam Harbour Jetty', previousBalance: 457450, totalPurchased: 912000, paidAmount: 454550, balance: 457450 },
    { _id: 'demo-sup-3', name: 'VKS/NGT', contacts: { phone: '+91 98421 90124', email: '' }, address: 'Tuticorin Coastal Landing', previousBalance: 194200, totalPurchased: 390000, paidAmount: 195800, balance: 194200 },
    { _id: 'demo-sup-4', name: 'SWAMY/TUNI', contacts: { phone: '+91 99490 77812', email: '' }, address: 'Tuni Shrimp Boat Yard, AP', previousBalance: 63700, totalPurchased: 240000, paidAmount: 176300, balance: 63700 }
  ],
  purchases: [
    { _id: 'demo-pur-16', purchaseNumber: 'PUR-20261214-0016', supplierId: { _id: 'demo-sup-1', name: 'BFA/CEN' }, purchaseDate: '2026-12-14T05:00:00Z', paymentMethod: 'Credit', paymentStatus: 'pending', totals: { subtotal: 75200, paid: 0, balance: 75200 }, items: [{ description: 'King Fish (Vanjaram)', qty: 100, price: 752 }] },
    { _id: 'demo-pur-15', purchaseNumber: 'PUR-20261213-0015', supplierId: { _id: 'demo-sup-2', name: 'AJC/KVR' }, purchaseDate: '2026-12-13T04:40:00Z', paymentMethod: 'Credit', paymentStatus: 'partial', totals: { subtotal: 64800, paid: 30000, balance: 34800 }, items: [{ description: 'Tiger Prawns (Jhinga)', qty: 90, price: 720 }] }
  ],
  expenses: [
    { _id: 'demo-exp-1', category: 'Ice & Thermocol Packaging', vendor: 'Kasimedu Ice Plant', amount: 4850, occurredAt: '2026-12-14T05:30:00Z', notes: '60 blocks + crates' },
    { _id: 'demo-exp-2', category: 'Harbour Diesel & Transport', vendor: 'IndianOil Kasimedu', amount: 6200, occurredAt: '2026-12-13T18:00:00Z', notes: 'Chiller van TN-01-CD-4418' },
    { _id: 'demo-exp-3', category: 'Cold Storage Electricity', vendor: 'TANGEDCO Commercial', amount: 28400, occurredAt: '2026-12-10T11:00:00Z', notes: 'December unit bill' }
  ]
};
