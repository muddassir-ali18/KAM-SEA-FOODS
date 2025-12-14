import mongoose from 'mongoose';

const itemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    description: String,
    qty: { type: Number, required: true },
    price: { type: Number, required: true }
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Track which user created the invoice
    items: { type: [itemSchema], default: [] },
    status: {
      type: String,
      enum: ['draft', 'sent', 'paid', 'partial', 'overdue'],
      default: 'draft'
    },
    issuedAt: { type: Date, default: Date.now },
    dueAt: { type: Date },
    billNumber: { type: String, default: '' }, // B.NO field
    box: { type: String, default: '' }, // BOX field
    expense: { type: Number, default: 0 }, // Expense amount (separate from tax)
    totals: {
      subtotal: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      expense: { type: Number, default: 0 }, // Total expense
      balance: { type: Number, default: 0 }, // Balance after expenses (TOTAL - EXPENSES)
      paid: { type: Number, default: 0 },
      totalBalance: { type: Number, default: 0 } // Final balance (TOTAL - PAID)
    }
  },
  { timestamps: true }
);

const Invoice = mongoose.model('Invoice', invoiceSchema);
export default Invoice;

