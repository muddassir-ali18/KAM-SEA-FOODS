import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildVoicePlan } from './buildVoicePlan.js';

const customers = [{ _id: 'c1', name: 'Rahman' }];
const products = [
  { _id: 'p1', name: 'Chicken', price: 250, measurementUnit: 'kg' },
  { _id: 'p2', name: 'Mutton', price: 900, measurementUnit: 'kg' }
];

describe('buildVoicePlan invoice', () => {
  it('requires clarification when customer missing', () => {
    const plan = buildVoicePlan('create invoice add 2 kg chicken at 250', {
      role: 'admin',
      customers,
      products,
      stocks: [],
      suppliers: [],
      customerFinancials: null,
      customerFinancialsMap: {}
    });
    assert.equal(plan.status, 'clarify');
    assert.ok(plan.questions.some((q) => q.toLowerCase().includes('customer')));
  });

  it('review when fields complete', () => {
    const plan = buildVoicePlan(
      'create invoice for Rahman add 2 kilograms chicken at 250 rupees credit',
      {
        role: 'admin',
        customers,
        products,
        stocks: [],
        suppliers: [],
        customerFinancials: { previousBalance: 0, balance: 0 },
        customerFinancialsMap: { c1: { previousBalance: 0 } }
      }
    );
    assert.equal(plan.status, 'review');
    assert.equal(plan.draft.customerId, 'c1');
    assert.ok(plan.preview?.totals);
  });

  it('ambiguous customer', () => {
    const plan = buildVoicePlan('create invoice for Rah add 1 kg chicken at 100', {
      role: 'admin',
      customers: [
        { _id: '1', name: 'Rahman' },
        { _id: '2', name: 'Rahman Ali' }
      ],
      products,
      stocks: [],
      suppliers: []
    });
    assert.equal(plan.status, 'clarify');
    assert.ok(plan.ambiguityChoices.length >= 2);
  });
});