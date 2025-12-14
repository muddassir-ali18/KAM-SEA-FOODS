import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    contacts: {
      email: String,
      phone: String
    },
    billingAddress: String,
    notes: String,
    // Manual overrides for financial fields
    manualPreviousBalance: { type: Number, default: null },
    manualTodaysPurchase: { type: Number, default: null },
    manualTotal: { type: Number, default: null },
    manualReceivedAmount: { type: Number, default: null },
    manualBalance: { type: Number, default: null }
  },
  { timestamps: true }
);

const Customer = mongoose.model('Customer', customerSchema);
export default Customer;

