import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Invoice from './models/Invoice.js';
import Expense from './models/Expense.js';
import Purchase from './models/Purchase.js';
import Payment from './models/Payment.js';
import AuditLog from './models/AuditLog.js';
import Customer from './models/Customer.js';
import Product from './models/Product.js';

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/billing';

async function resetAllData() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    console.log('\n⚠️  WARNING: This will delete ALL transactional data, customers, and products!');
    console.log('This includes:');
    console.log('  - All Invoices (Sales)');
    console.log('  - All Expenses');
    console.log('  - All Purchases');
    console.log('  - All Payments');
    console.log('  - All Audit Logs');
    console.log('  - All Customers');
    console.log('  - All Products');
    console.log('\nThis will NOT delete:');
    console.log('  - Users');
    
    // Count existing data
    const invoiceCount = await Invoice.countDocuments();
    const expenseCount = await Expense.countDocuments();
    const purchaseCount = await Purchase.countDocuments();
    const paymentCount = await Payment.countDocuments();
    const auditLogCount = await AuditLog.countDocuments();
    const customerCount = await Customer.countDocuments();
    const productCount = await Product.countDocuments();

    console.log('\nCurrent data counts:');
    console.log(`  Invoices: ${invoiceCount}`);
    console.log(`  Expenses: ${expenseCount}`);
    console.log(`  Purchases: ${purchaseCount}`);
    console.log(`  Payments: ${paymentCount}`);
    console.log(`  Audit Logs: ${auditLogCount}`);
    console.log(`  Customers: ${customerCount}`);
    console.log(`  Products: ${productCount}`);

    if (invoiceCount === 0 && expenseCount === 0 && purchaseCount === 0 && paymentCount === 0 && auditLogCount === 0 && customerCount === 0 && productCount === 0) {
      console.log('\n✅ No data to delete. Database is already empty.');
      await mongoose.connection.close();
      return;
    }

    // Delete all data
    console.log('\nDeleting all data...');
    
    const invoiceResult = await Invoice.deleteMany({});
    console.log(`✅ Deleted ${invoiceResult.deletedCount} invoices`);

    const expenseResult = await Expense.deleteMany({});
    console.log(`✅ Deleted ${expenseResult.deletedCount} expenses`);

    const purchaseResult = await Purchase.deleteMany({});
    console.log(`✅ Deleted ${purchaseResult.deletedCount} purchases`);

    const paymentResult = await Payment.deleteMany({});
    console.log(`✅ Deleted ${paymentResult.deletedCount} payments`);

    const auditLogResult = await AuditLog.deleteMany({});
    console.log(`✅ Deleted ${auditLogResult.deletedCount} audit logs`);

    const customerResult = await Customer.deleteMany({});
    console.log(`✅ Deleted ${customerResult.deletedCount} customers`);

    const productResult = await Product.deleteMany({});
    console.log(`✅ Deleted ${productResult.deletedCount} products`);

    console.log('\n✅ All transactional data, customers, and products have been reset!');
    console.log('✅ Only Users remain intact.');

  } catch (error) {
    console.error('❌ Error resetting data:', error);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
    console.log('\nDatabase connection closed.');
    process.exit(0);
  }
}

resetAllData();

