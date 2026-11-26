import { normalizeTranscript, expandTamilNumberTokens, TANGLISH_NUMBERS } from './lexicon.js';

/** Spoken fillers and hedging — strip before intent/entity parsing. */
const FILLER_PATTERN =
  /\b(um+|uh+|ah+|please|kindly|can you|could you|would you|i want to|i need to|i would like to|hey|ok|okay|actually|basically|like|just|tell me|help me|enna|sari|seri|unga|ungaan)\b/giu;

/**
 * Tanglish / Tamil roman → canonical English billing terms (do not replace person names).
 */
const TAMIL_ROMAN_CANON = {
  pannunga: 'create',
  pannu: 'create',
  podu: 'add',
  podunga: 'add',
  vangi: 'collection',
  vasool: 'collection',
  selavu: 'expense',
  kollikkaran: 'customer',
  kollikkarar: 'customer',
  vilaippattiyal: 'invoice',
  vilai: 'bill',
  pattiyal: 'invoice',
  matum: 'and',
  mattum: 'only',
  kadan: 'credit',
  kasu: 'cash',
  rooba: 'rupees',
  ruba: 'rupees',
  kilo: 'kg',
  kilogram: 'kg'
};

/** Tamil script tokens (when typed or from some STT) → roman billing keywords. */
const TAMIL_SCRIPT_CANON = {
  'விலைப்பட்டியல்': 'invoice',
  'பில்': 'bill',
  'வாடிக்கையாளர்': 'customer',
  'வசூல்': 'collection',
  'செலவு': 'expense',
  'கிரெடிட்': 'credit',
  'கேஷ்': 'cash',
  'ரூபாய்': 'rupees',
  'கிலோ': 'kg',
  'பணம்': 'cash',
  'சேர்': 'add',
  'உருவாக்கு': 'create'
};

const SPOKEN_QTY_WORDS = Object.keys(TANGLISH_NUMBERS);

/**
 * Full pipeline: human transcript → normalized haystack for NLU.
 */
export function prepareTranscriptForNlu(raw) {
  let s = normalizeTranscript(raw);

  for (const [tamil, english] of Object.entries(TAMIL_SCRIPT_CANON)) {
    s = s.split(tamil).join(` ${english} `);
  }

  s = s.replace(FILLER_PATTERN, ' ');

  for (const [from, to] of Object.entries(TAMIL_ROMAN_CANON)) {
    s = s.replace(new RegExp(`\\b${from}\\b`, 'gi'), ` ${to} `);
  }

  s = expandSpokenQuantities(s);

  const tokens = expandTamilNumberTokens(
    s
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => t.replace(/[.?!]+$/g, ''))
  );

  return tokens.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * "rendu kilo" → "2 kg", "oru invoice" keeps oru for phrase matching where needed.
 */
export function expandSpokenQuantities(text) {
  let s = text;
  for (const word of SPOKEN_QTY_WORDS) {
    const num = TANGLISH_NUMBERS[word];
    if (num == null) continue;
    s = s.replace(new RegExp(`\\b${word}\\s+(?:kilo|kilos|kilogram|kilograms|kg)\\b`, 'gi'), `${num} kg`);
    s = s.replace(new RegExp(`\\b${word}\\s+(?:piece|pieces|pcs)\\b`, 'gi'), `${num} pcs`);
  }
  return s;
}

export const UNICODE_NAME = '[\\p{L}\\p{M}][\\p{L}\\p{M}\\s.\'-]{0,45}';
export const UNICODE_WORD = '[\\p{L}\\p{M}]+';