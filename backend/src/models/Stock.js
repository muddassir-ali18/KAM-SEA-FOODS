import mongoose from 'mongoose';

const stockSchema = new mongoose.Schema(
  {
    productId: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Product', 
      required: true 
    },
    supplierName: { type: String, required: true },
    quantity: { type: Number, required: true, default: 0 },
    unit: { 
      type: String, 
      required: true, 
      enum: ['kg', 'g', 'l', 'ml', 'pcs', 'box', 'pack', 'other'],
      default: 'kg'
    },
    location: { type: String, default: '' },
    minStockLevel: { type: Number, default: 0 },
    maxStockLevel: { type: Number, default: null },
    notes: { type: String, default: '' },
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null }, // Link to original purchase
    purchaseDate: { type: Date, default: null }, // Date when product was purchased
    addedToStockDate: { type: Date, default: Date.now } // Date when added to stock
  },
  { timestamps: true }
);

const Stock = mongoose.model('Stock', stockSchema);
export default Stock;

