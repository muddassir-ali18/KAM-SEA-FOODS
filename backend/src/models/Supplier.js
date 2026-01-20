import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    contacts: {
      email: String,
      phone: String
    },
    address: String,
    notes: String,
    previousBalance: { type: Number, default: 0 }
  },
  { timestamps: true }
);

const Supplier = mongoose.model('Supplier', supplierSchema);
export default Supplier;






