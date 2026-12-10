import mongoose from 'mongoose';

const collectionSchema = new mongoose.Schema(
  {
    customerId: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Customer', 
      required: true 
    },
    amount: { 
      type: Number, 
      required: true,
      min: 0
    },
    discount: {
      type: Number,
      default: 0,
      min: 0
    },
    paymentDate: { 
      type: Date, 
      required: true,
      default: Date.now
    },
    paymentMethod: { 
      type: String, 
      enum: ['cash', 'bank', 'upi', 'cheque', 'other'],
      default: 'cash'
    },
    notes: { 
      type: String, 
      default: '' 
    },
    enteredBy: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'User', 
      required: true 
    },
    // Reference to invoice if this payment is for a specific invoice
    invoiceId: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Invoice',
      default: null
    },
    idempotencyKey: {
      type: String,
      maxlength: 128,
      default: null
    },
    requestHash: {
      type: String,
      default: null
    },
    /** Client-supplied receipt id. Absent means no cross-channel identity was claimed. */
    receiptReference: {
      type: String,
      default: null
    }
  },
  { timestamps: true }
);

// Index for faster queries
collectionSchema.index({ customerId: 1, paymentDate: -1 });
collectionSchema.index({ enteredBy: 1 });
collectionSchema.index(
  { enteredBy: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string' }
    }
  }
);

const Collection = mongoose.model('Collection', collectionSchema);
export default Collection;

