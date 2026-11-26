import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    description: String,
    qty: { type: Number, required: true },
    price: { type: Number, required: true },
    expense: { type: Number, default: 0 },
    soldQty: { type: Number, default: 0 }, // Track how much has been sold
    stockQty: { type: Number, default: 0 } // Track how much went to stock
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    supplier: { type: String, required: true },
    items: { type: [purchaseItemSchema], default: [] },
    invoiceNumber: String,
    box: { type: String, default: '' }, // BOX field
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
    isFinalized: { type: Boolean, default: false }, // Track if purchase is finalized (drafts can be finalized)
    finalizedAt: { type: Date, default: null }, // When the purchase was finalized
    billGenerated: { type: Boolean, default: false }, // Track if purchase bill has been generated
    billGeneratedAt: { type: Date, default: null }, // When the bill was generated
    notes: String,
    totals: {
      subtotal: { type: Number, default: 0 },
      expense: { type: Number, default: 0 },
      billAmount: { type: Number, default: 0 },
      roundOff: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 },
      paid: { type: Number, default: 0 },
      balance: { type: Number, default: 0 }
    }
  },
  { timestamps: true }
);

const Purchase = mongoose.model('Purchase', purchaseSchema);
export default Purchase;

