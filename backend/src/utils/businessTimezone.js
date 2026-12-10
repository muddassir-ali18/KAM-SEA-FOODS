/** KAM SEA FOODS business calendar — fixed offset (no DST). */
export const BUSINESS_TIMEZONE = 'Asia/Kolkata';
const KOLKATA_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/**
 * Calendar Y-M-D for an instant in Asia/Kolkata (via Intl, not OS timezone).
 */
export function getCalendarPartsInBusinessZone(date) {
  const d = date instanceof Date ? date : new Date(date);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const parts = {};
  for (const p of formatter.formatToParts(d)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second)
  };
}

/**
 * Inclusive issuedAt bounds for one calendar day in Asia/Kolkata.
 * @param {Date|string} ref — Date instant (“today”), or ISO `YYYY-MM-DD` (that calendar day in Kolkata).
 */
export function startEndOfBusinessDay(ref = new Date()) {
  let y;
  let m;
  let d;
  if (typeof ref === 'string') {
    const iso = ref.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      [y, m, d] = iso.split('-').map(Number);
    } else {
      const parts = getCalendarPartsInBusinessZone(new Date(iso));
      y = parts.year;
      m = parts.month;
      d = parts.day;
    }
  } else {
    const parts = getCalendarPartsInBusinessZone(ref instanceof Date ? ref : new Date(ref));
    y = parts.year;
    m = parts.month;
    d = parts.day;
  }
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - KOLKATA_OFFSET_MS);
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - KOLKATA_OFFSET_MS);
  return { start, end };
}

/** Whether `issuedAt` falls on the same business calendar day as `dayRef`. */
export function isIssuedOnBusinessDay(issuedAt, dayRef = new Date()) {
  if (!issuedAt) return false;
  const { start, end } = startEndOfBusinessDay(dayRef);
  const t = new Date(issuedAt).getTime();
  return t >= start.getTime() && t <= end.getTime();
}

/** Whether `issuedAt` is strictly before the business calendar day of `dayRef`. */
export function isIssuedBeforeBusinessDay(issuedAt, dayRef = new Date()) {
  if (!issuedAt) return false;
  const { start } = startEndOfBusinessDay(dayRef);
  return new Date(issuedAt).getTime() < start.getTime();
}