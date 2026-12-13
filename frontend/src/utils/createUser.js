/** Mirrors backend/src/routes/users.js (POST /api/users) validation rules. */
export const MIN_PASSWORD_LENGTH = 8;
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 50;
export const CREATABLE_ROLES = ['admin', 'sub_admin'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EMPTY_USER_FORM = Object.freeze({
  username: '',
  email: '',
  password: '',
  role: 'sub_admin'
});

/**
 * Validates the Create User form. Returns { valid, message, values } where
 * `values` is the trimmed payload to send to the API.
 */
export function validateCreateUserForm(form) {
  const username = String(form?.username ?? '').trim();
  const email = String(form?.email ?? '').trim();
  const password = String(form?.password ?? '');
  const role = String(form?.role ?? '');

  let message = '';
  if (!username) {
    message = 'Username is required';
  } else if (username.length < MIN_USERNAME_LENGTH) {
    message = `Username must be at least ${MIN_USERNAME_LENGTH} characters long`;
  } else if (username.length > MAX_USERNAME_LENGTH) {
    message = `Username must be at most ${MAX_USERNAME_LENGTH} characters long`;
  } else if (email && !EMAIL_PATTERN.test(email)) {
    message = 'Please enter a valid email address';
  } else if (!password) {
    message = 'Password is required';
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    message = `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`;
  } else if (!CREATABLE_ROLES.includes(role)) {
    message = 'Please select a valid role';
  }

  return { valid: !message, message, values: { username, email, password, role } };
}

/** Extracts a human readable message from an axios-style error. */
export function getApiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const status = err?.response?.status;
  const apiMessage = err?.response?.data?.message;
  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;
  if (status === 403) return 'You do not have permission to create users.';
  if (status === 401) return 'Your session has expired. Please log in again.';
  if (err && !err.response) return 'Cannot reach the server. Check your connection and try again.';
  return fallback;
}

/**
 * Runs the full Create User submission:
 *   validate -> POST -> refresh list.
 * `guard` is a shared { current: boolean } object (e.g. a React ref) that blocks
 * duplicate submissions while a request is in flight. `onBusyChange` lets the UI
 * show/clear the loading state; it is always reset, even after failures.
 *
 * Resolves with { status: 'success' | 'invalid' | 'error' | 'busy', message, listRefreshed? }.
 * Never rejects.
 */
export async function submitCreateUser({ form, post, refresh, guard, onBusyChange = () => {} }) {
  if (guard.current) return { status: 'busy', message: 'A user is already being created.' };

  const check = validateCreateUserForm(form);
  if (!check.valid) return { status: 'invalid', message: check.message };

  guard.current = true;
  onBusyChange(true);
  try {
    await post('/users', check.values);
  } catch (err) {
    guard.current = false;
    onBusyChange(false);
    return { status: 'error', message: getApiErrorMessage(err, 'Failed to create user') };
  }

  // The user exists at this point; a list refresh failure must not be reported as a create failure.
  let listRefreshed = true;
  try {
    await refresh();
  } catch {
    listRefreshed = false;
  } finally {
    guard.current = false;
    onBusyChange(false);
  }
  return {
    status: 'success',
    message: `User "${check.values.username}" created successfully`,
    listRefreshed
  };
}
