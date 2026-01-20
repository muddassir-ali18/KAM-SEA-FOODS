import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import Invoice from './models/Invoice.js';
import Payment from './models/Payment.js';

const { MONGO_URI = 'mongodb://localhost:27017/billing' } = process.env;

async function resetSales() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const invoiceResult = await Invoice.deleteMany({});
    const paymentResult = await Payment.deleteMany({});
    
    console.log(`✅ Deleted ${invoiceResult.deletedCount} invoice(s)`);
    console.log(`✅ Deleted ${paymentResult.deletedCount} payment record(s)`);
    console.log('Sales data reset completed successfully!');
    
    process.exit(0);
  } catch (error) {
    console.error('Error resetting sales data:', error);
    process.exit(1);
  }
}

resetSales();






