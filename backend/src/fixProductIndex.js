// Script to fix the Product SKU index issue
// Run this once: node src/fixProductIndex.js

import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/billing';

async function fixIndex() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const collection = db.collection('products');

    // Drop all existing sku indexes
    try {
      const indexes = await collection.indexes();
      for (const idx of indexes) {
        if (idx.name && idx.name.includes('sku')) {
          await collection.dropIndex(idx.name);
          console.log(`Dropped index: ${idx.name}`);
        }
      }
    } catch (err) {
      console.log('Error dropping indexes (may not exist):', err.message);
    }

    // Check for products with null/empty SKU
    const nullSkuCount = await collection.countDocuments({ $or: [{ sku: null }, { sku: '' }, { sku: { $exists: false } }] });
    console.log(`Found ${nullSkuCount} products with null/empty SKU`);

    // Update all products with empty string SKU to null
    const result = await collection.updateMany(
      { sku: '' },
      { $set: { sku: null } }
    );
    console.log(`Updated ${result.modifiedCount} products with empty SKU to null`);

    // Remove sku field entirely for null values (sparse index works better this way)
    // Actually, let's keep null but ensure the index is sparse
    // Create new sparse unique index - this allows multiple null/empty values
    // Sparse indexes only index documents that have the field, so null values are ignored
    await collection.createIndex(
      { sku: 1 }, 
      { 
        unique: true, 
        sparse: true,
        name: 'sku_1'
      }
    );
    console.log('Created new sparse unique index on sku (allows multiple nulls)');

    // Verify the index
    const indexes = await collection.indexes();
    const skuIndex = indexes.find(idx => idx.name === 'sku_1');
    console.log('SKU index details:', JSON.stringify(skuIndex, null, 2));

    console.log('Index fix completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Error fixing index:', err);
    process.exit(1);
  }
}

fixIndex();
