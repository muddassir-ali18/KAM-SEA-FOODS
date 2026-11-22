import { describe, it } from 'node:test';
import assert from 'node:assert';
import { canRoleUseIntent, resolveNavPath } from './rolePermissions.js';
import { buildVoicePlan } from './buildVoicePlan.js';

describe('canRoleUseIntent', () => {
  it('staff cannot create invoice', () => {
    assert.equal(canRoleUseIntent('staff', 'create_invoice'), false);
  });

  it('staff can create collection', () => {
    assert.equal(canRoleUseIntent('staff', 'create_collection'), true);
  });

  it('admin can create invoice', () => {
    assert.equal(canRoleUseIntent('admin', 'create_invoice'), true);
  });
});

describe('buildVoicePlan role denial', () => {
  it('denies staff invoice create', () => {
    const plan = buildVoicePlan('create invoice for Rahman add 2 kg chicken at 250 credit', {
      role: 'staff',
      customers: [{ _id: '1', name: 'Rahman' }],
      products: [{ _id: 'p1', name: 'Chicken', price: 250 }],
      stocks: [],
      suppliers: []
    });
    assert.equal(plan.status, 'denied');
  });
});

describe('resolveNavPath', () => {
  it('accountant pending sales path', () => {
    assert.equal(resolveNavPath('pendingSales', 'sub_admin'), '/accountant/pending-sales');
  });

  it('staff only collections', () => {
    assert.equal(resolveNavPath('collections', 'staff'), '/collections');
    assert.equal(resolveNavPath('sales', 'staff'), null);
  });
});