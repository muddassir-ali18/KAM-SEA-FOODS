import Customer from '../../../src/models/Customer.js';
import Invoice from '../../../src/models/Invoice.js';
import User from '../../../src/models/User.js';
import mongoose from 'mongoose';

export async function seedRoleUsers() {
  const admin = await User.create({
    username: 'http_admin',
    email: 'http_admin@test.com',
    passwordHash: 'x',
    role: 'admin'
  });
  const subAdmin = await User.create({
    username: 'http_subadmin',
    email: 'http_subadmin@test.com',
    passwordHash: 'x',
    role: 'sub_admin'
  });
  const staff = await User.create({
    username: 'http_staff',
    email: 'http_staff@test.com',
    passwordHash: 'x',
    role: 'staff'
  });
  return { admin, subAdmin, staff };
}

export async function seedCustomerWithInvoice(grandTotal = 300, previousBalance = 0) {
  const customer = await Customer.create({ name: 'HTTP Test Customer' });
  const invoice = await Invoice.create({
    customerId: customer._id,
    items: [{ qty: 1, price: grandTotal }],
    totals: {
      grandTotal,
      previousBalance,
      paid: 0,
      balance: grandTotal,
      totalBalance: grandTotal,
      total: grandTotal
    }
  });
  return { customer, invoice };
}

export async function seedSecondInvoice(customerId, grandTotal = 200) {
  return Invoice.create({
    customerId,
    items: [{ qty: 1, price: grandTotal }],
    totals: {
      grandTotal,
      paid: 0,
      balance: grandTotal,
      totalBalance: grandTotal,
      total: grandTotal
    }
  });
}

export async function seedCashInvoice(grandTotal = 100) {
  return Invoice.create({
    customerId: null,
    items: [{ qty: 1, price: grandTotal }],
    totals: {
      grandTotal,
      paid: 0,
      balance: grandTotal,
      totalBalance: grandTotal,
      total: grandTotal
    }
  });
}

export async function seedForeignInvoice(grandTotal = 150) {
  const other = await Customer.create({ name: 'Other Customer' });
  return Invoice.create({
    customerId: other._id,
    items: [{ qty: 1, price: grandTotal }],
    totals: {
      grandTotal,
      paid: 0,
      balance: grandTotal,
      totalBalance: grandTotal,
      total: grandTotal
    }
  });
}

export function collectionBody(customerId, invoiceId, overrides = {}) {
  return {
    customerId: String(customerId),
    amount: 50,
    discount: 0,
    paymentMethod: 'cash',
    notes: '',
    invoiceId: invoiceId ? String(invoiceId) : undefined,
    ...overrides
  };
}

export function missingInvoiceId() {
  return new mongoose.Types.ObjectId().toString();
}