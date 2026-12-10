import mongoose from 'mongoose';

/**
 * Cross-channel receipt identity. One normalized reference may belong to
 * either a Payment or a Collection, never both, and never twice.
 * Rows are inserted only when the client supplies a reference.
 */
const receiptIdentitySchema = new mongoose.Schema(
  {
    reference: { type: String, required: true },
    sourceType: { type: String, enum: ['payment', 'collection'], required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null }
  },
  { timestamps: true }
);

receiptIdentitySchema.index({ reference: 1 }, { unique: true, name: 'receipt_reference_unique' });

const ReceiptIdentity = mongoose.model('ReceiptIdentity', receiptIdentitySchema);
export default ReceiptIdentity;
