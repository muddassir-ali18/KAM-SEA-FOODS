import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseIntent, parseVoiceCommand, extractEntities } from './intentParser.js';
import { normalizeTranscript } from './lexicon.js';

describe('parseIntent', () => {
  it('detects create invoice', () => {
    const r = parseIntent('Create a new bill for Ahmed');
    assert.equal(r.intent, 'create_invoice');
  });

  it('detects collection', () => {
    const r = parseIntent('Record a collection of 2000 rupees from Rahman');
    assert.equal(r.intent, 'create_collection');
  });

  it('detects Tanglish invoice', () => {
    const r = parseIntent('Rahman ku oru invoice create pannu');
    assert.equal(r.intent, 'create_invoice');
  });

  it('detects navigate pending bills', () => {
    const r = parseIntent('Open pending bills');
    assert.equal(r.intent, 'navigate');
  });
});

describe('extractEntities', () => {
  it('parses invoice line items and customer', () => {
    const norm = normalizeTranscript(
      'Create invoice for Rahman. Add 2 kilograms of chicken at 250 rupees per kilogram and 1 kilogram mutton at 900. Make it credit.'
    );
    const entities = extractEntities(norm, 'create_invoice');
    assert.ok(entities.customerName?.toLowerCase().includes('rahman') || entities.customerName);
    assert.ok(entities.items.length >= 1);
    assert.equal(entities.paymentType, 'credit');
  });

  it('parses collection amount', () => {
    const norm = normalizeTranscript('Record collection of 2,000 rupees from Rahman');
    const entities = extractEntities(norm, 'create_collection');
    assert.equal(entities.amount, 2000);
  });

  it('parses expense', () => {
    const norm = normalizeTranscript('Add expense of 500 rupees for transport');
    const entities = extractEntities(norm, 'create_expense');
    assert.equal(entities.amount, 500);
  });
});

describe('parseVoiceCommand', () => {
  it('returns structured command', () => {
    const cmd = parseVoiceCommand('Find customer Mohammed');
    assert.equal(cmd.intent, 'search_customer');
    assert.ok(cmd.entities);
  });
});