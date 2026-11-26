import { describe, it } from 'node:test';
import assert from 'node:assert';
import { prepareTranscriptForNlu } from './transcriptNormalize.js';
import { parseIntent } from './intentParser.js';
import { parseLineItems } from './currencyQty.js';

describe('prepareTranscriptForNlu', () => {
  it('strips fillers and maps tanglish', () => {
    const out = prepareTranscriptForNlu('please sari Rahman ku rendu kilo chicken add pannu 250 credit la podu');
    assert.match(out, /rahman/);
    assert.match(out, /2 kg|2\s+chicken/);
    assert.match(out, /credit/);
  });

  it('maps Tamil script billing words', () => {
    const out = prepareTranscriptForNlu('விலைப்பட்டியல் credit');
    assert.match(out, /invoice/);
  });
});

describe('human-style full command', () => {
  it('understands tanglish invoice example from spec', () => {
    const cmd = parseIntent(
      'Rahman ku oru invoice create pannu rendu kilo chicken at 250 credit la podu'
    );
    assert.equal(cmd.intent, 'create_invoice');
    const items = parseLineItems(cmd.normalized);
    assert.ok(items.length >= 1);
    const chicken = items.find((i) => /chicken/i.test(i.description));
    assert.ok(chicken);
    assert.equal(chicken.qty, 2);
    assert.equal(chicken.price, 250);
  });
});