export const CUSTOMER_MANUAL_FINANCIAL_FIELDS = [
  'manualPreviousBalance',
  'manualTodaysPurchase',
  'manualTotal',
  'manualReceivedAmount',
  'manualBalance'
];

export function customerPayloadTouchesManualFinancials(value) {
  if (!value || typeof value !== 'object') return false;
  return CUSTOMER_MANUAL_FINANCIAL_FIELDS.some((field) =>
    Object.prototype.hasOwnProperty.call(value, field)
  );
}

export class CustomerVersionConflictError extends Error {
  constructor() {
    super('Customer was modified concurrently');
    this.name = 'CustomerVersionConflictError';
    this.statusCode = 409;
  }
}