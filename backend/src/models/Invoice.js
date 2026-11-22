import mongoose from 'mongoose';

const itemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    description: String,
    qty: { type: Number, required: true },
    price: { type: Number, required: true },
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null }, // Link to original purchase
    stockId: { type: mongoose.Schema.Types.ObjectId, ref: 'Stock', default: null }, // Link to stock if sold from stock
    supplierName: { type: String, default: '' } // Optional; helps stock restore when stockId missing
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: false }, // Optional for cash sales
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Track which user created the invoice
    items: { type: [itemSchema], default: [] },
    status: {
      type: String,
      enum: ['draft', 'sent', 'paid', 'partial', 'overdue'],
      default: 'draft'
    },
    isFinalized: { type: Boolean, default: false }, // Track if bill is finalized (locked from editing)
    finalizedAt: { type: Date, default: null }, // When the bill was finalized
    issuedAt: { type: Date, default: Date.now },
    dueAt: { type: Date },
    billNumber: { type: String, default: '' }, // B.NO field
    box: { type: String, default: '' }, // BOX field
    expense: { type: Number, default: 0 }, // Expense amount (separate from tax)
    smsStatus: {
      type: String,
      enum: ['sent', 'not_sent', 'error'],
      default: 'not_sent'
    },
    smsError: { type: String, default: null }, // Store error message if SMS fails
    whatsappStatus: {
      type: String,
      enum: ['sent', 'not_sent', 'error'],
      default: 'not_sent'
    },
    whatsappError: { type: String, default: null }, // Store error message if WhatsApp fails
    totals: {
      subtotal: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      expense: { type: Number, default: 0 },
      billAmount: { type: Number, default: 0 },
      roundOff: { type: Number, default: 0 },
      previousBalance: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 },
      balance: { type: Number, default: 0 },
      paid: { type: Number, default: 0 },
      totalBalance: { type: Number, default: 0 }
    }
  },
  { timestamps: true }
);

const Invoice = mongoose.model('Invoice', invoiceSchema);
export default Invoice;

