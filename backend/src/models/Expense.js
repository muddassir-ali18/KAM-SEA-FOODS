import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    category: { type: String, required: true },
    vendor: String,
    amount: { type: Number, required: true },
    notes: String,
    occurredAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const Expense = mongoose.model('Expense', expenseSchema);
export default Expense;

