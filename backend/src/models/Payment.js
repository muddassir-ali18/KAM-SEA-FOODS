import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    amount: { type: Number, required: true },
    method: { type: String, enum: ['cash', 'card', 'bank', 'online'], default: 'cash' },
    paidAt: { type: Date, default: Date.now },
    /** Client-supplied receipt id. Absent means no cross-channel identity was claimed. */
    receiptReference: { type: String, default: null }
  },
  { timestamps: true }
);

const Payment = mongoose.model('Payment', paymentSchema);
export default Payment;

