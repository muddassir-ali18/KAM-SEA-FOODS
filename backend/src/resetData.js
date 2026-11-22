/**
 * Removes all business data from MongoDB. Users are preserved by default.
 * Usage:
 *   CONFIRM_RESET=YES npm run reset
 *   CONFIRM_RESET=YES npm run reset -- --include-users
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';

import AuditLog from './models/AuditLog.js';
import Collection from './models/Collection.js';
import Customer from './models/Customer.js';
import Expense from './models/Expense.js';
import Invoice from './models/Invoice.js';
import MessageLog from './models/MessageLog.js';
import Payment from './models/Payment.js';
import Product from './models/Product.js';
import Purchase from './models/Purchase.js';
import Stock from './models/Stock.js';
import Supplier from './models/Supplier.js';
import User from './models/User.js';

const { MONGO_URI } = process.env;
const includeUsers = process.argv.includes('--include-users');

const businessModels = [
  { name: 'invoices', Model: Invoice },
  { name: 'payments', Model: Payment },
  { name: 'collections', Model: Collection },
  { name: 'customers', Model: Customer },
  { name: 'products', Model: Product },
  { name: 'stocks', Model: Stock },
  { name: 'suppliers', Model: Supplier },
  { name: 'purchases', Model: Purchase },
  { name: 'expenses', Model: Expense },
  { name: 'messageLogs', Model: MessageLog },
  { name: 'auditLogs', Model: AuditLog }
];

async function wipe() {
  if (process.env.CONFIRM_RESET !== 'YES') {
    console.error('Refusing to run without CONFIRM_RESET=YES');
    process.exit(1);
  }
  if (!MONGO_URI) {
    console.error('MONGO_URI is required');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 30000 });

  const hostHint = /localhost|127\.0\.0\.1/.test(MONGO_URI) ? 'local' : 'remote';
  console.log(`Connected (${hostHint}). Deleting business data…`);
  console.log(`Include users: ${includeUsers ? 'yes' : 'no (users preserved)'}`);

  for (const { name, Model } of businessModels) {
    const before = await Model.countDocuments();
    const result = await Model.deleteMany({});
    console.log(`${name}: deleted ${result.deletedCount ?? 0} (had ${before})`);
  }

  if (includeUsers) {
    const before = await User.countDocuments();
    const result = await User.deleteMany({});
    console.log(`users: deleted ${result.deletedCount ?? 0} (had ${before})`);
  } else {
    const remaining = await User.countDocuments();
    console.log(`users: kept ${remaining} account(s)`);
  }

  await mongoose.disconnect();
  console.log('Done.');
}

wipe().catch((err) => {
  console.error(err);
  process.exit(1);
});