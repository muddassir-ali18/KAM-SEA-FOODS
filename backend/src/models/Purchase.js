import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    description: String,
    qty: { type: Number, required: true },
    price: { type: Number, required: true },
    expense: { type: Number, default: 0 }
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    supplier: { type: String, required: true },
    items: { type: [purchaseItemSchema], default: [] },
    invoiceNumber: String,
    purchaseDate: { type: Date, default: Date.now },
    paymentMethod: {
      type: String,
      enum: ['cash', 'card', 'bank', 'online', 'credit'],
      default: 'cash'
    },
    paymentStatus: {
      type: String,
      enum: ['paid', 'pending', 'partial'],
      default: 'pending'
    },
    notes: String,
    totals: {
      subtotal: { type: Number, default: 0 },
      expense: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      paid: { type: Number, default: 0 },
      balance: { type: Number, default: 0 }
    }
  },
  { timestamps: true }
);

const Purchase = mongoose.model('Purchase', purchaseSchema);
export default Purchase;

