import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    price: { type: Number, required: true },
    supplierName: { type: String, required: false, trim: true, default: '' },
    measurementUnit: { 
      type: String, 
      required: true, 
      enum: ['kg', 'g', 'l', 'ml', 'pcs', 'box', 'pack', 'other'],
      default: 'kg'
    }
  },
  { timestamps: true }
);

const Product = mongoose.model('Product', productSchema);
export default Product;

