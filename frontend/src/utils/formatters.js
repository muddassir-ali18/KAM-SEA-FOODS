export function formatINR(amount = 0, { minimumFractionDigits = 2, maximumFractionDigits = 2 } = {}) {
  const num = Number(amount) || 0;
  const formatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits,
    maximumFractionDigits
  });
  return `${num < 0 ? '-' : ''}₹${formatted}`;
}

export function formatNumberIN(value = 0, maxFractionDigits = 2) {
  const num = Number(value) || 0;
  return num.toLocaleString('en-IN', { maximumFractionDigits: maxFractionDigits });
}

export function formatDateShort(dateInput) {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export function formatDateDMY(dateInput) {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatISTClock(now = new Date()) {
  const datePart = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
  return `${datePart} • IST`;
}

export function toInputDate(dateInput = new Date()) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().split('T')[0];
  return d.toISOString().split('T')[0];
}
