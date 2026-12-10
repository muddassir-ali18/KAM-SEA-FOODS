import express from 'express';
import collectionRoutes from '../../../src/routes/collections.js';
import customerRoutes from '../../../src/routes/customers.js';
import invoiceRoutes from '../../../src/routes/invoices.js';
import { authMiddleware } from '../../../src/middleware/auth.js';
import { requireBusinessAccess } from '../../../src/middleware/roles.js';

/**
 * Minimal Express app for collection financial HTTP integration tests.
 */
export function createHttpTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/collections', collectionRoutes);
  app.use('/api/customers', authMiddleware, customerRoutes);
  app.use('/api/invoices', authMiddleware, requireBusinessAccess, invoiceRoutes);
  return app;
}