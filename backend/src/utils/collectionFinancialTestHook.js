/**
 * Integration-test-only checkpoints inside transactional collection financial writes.
 * Active only when tests set globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__ or __BARRIER__.
 */
export async function collectionFinancialTestCheckpoint(step) {
  const hook = globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
  if (hook?.holdAt === step) {
    if (typeof hook.entered === 'function') hook.entered();
    if (hook.release) await hook.release;
  }
  if (!hook || hook.failAt !== step) {
    return;
  }
  const err = hook.error ?? new Error(`Collection financial test checkpoint: ${step}`);
  throw err;
}