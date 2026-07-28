import crypto from 'crypto';

const DEFAULT_TTL_MS = 60 * 60 * 1000; // 1 hour — Twilio fetch window

function getSecret() {
  return (
    process.env.FILE_TOKEN_SECRET ||
    process.env.ACCESS_TOKEN_SECRET ||
    'dev-file-secret'
  );
}

export function signFileToken(filename, expiresInMs = DEFAULT_TTL_MS) {
  const safeName = filename;
  const exp = Date.now() + expiresInMs;
  const sig = crypto.createHmac('sha256', getSecret()).update(`${safeName}:${exp}`).digest('hex');
  return `${exp}.${sig}`;
}

export function verifyFileToken(filename, token) {
  if (!token || !filename) return false;

  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!exp || Number.isNaN(exp) || Date.now() > exp) return false;

  const expected = crypto
    .createHmac('sha256', getSecret())
    .update(`${filename}:${exp}`)
    .digest('hex');

  if (!sig || sig.length !== expected.length) return false;

  return crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'));
}

export function buildSignedFileUrl(filename, baseUrl) {
  const token = signFileToken(filename);
  return `${baseUrl}/api/whatsapp/files/${encodeURIComponent(filename)}?token=${encodeURIComponent(token)}`;
}
