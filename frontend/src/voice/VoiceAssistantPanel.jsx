import { useVoiceAssistant } from './VoiceAssistantProvider.jsx';

function currency(n) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(n) || 0);
}

function ReviewInvoice({ preview, draft, updateDraftField }) {
  return (
    <div className="voice-review">
      <h4>Invoice preview</h4>
      <dl>
        <dt>Customer</dt>
        <dd>{preview.customerName}</dd>
        <dt>Payment</dt>
        <dd>{preview.paymentTypeLabel}</dd>
      </dl>
      <ul style={{ margin: '0.75rem 0', paddingLeft: '1.1rem', color: '#e2e8f0', fontSize: '0.9rem' }}>
        {preview.items?.map((item, idx) => (
          <li key={idx}>
            {item.description}: {item.qty} × {currency(item.price)}
            {item.priceSource === 'catalog' ? ' (catalog rate)' : ''}
          </li>
        ))}
      </ul>
      {preview.totals && (
        <dl>
          <dt>Subtotal</dt>
          <dd>{currency(preview.totals.subtotal)}</dd>
          <dt>Grand total</dt>
          <dd>{currency(preview.totals.grandTotal)}</dd>
          {draft.invoiceMode !== 'cash_pos' && (
            <>
              <dt>Previous balance</dt>
              <dd>{currency(preview.totals.previousBalance)}</dd>
              <dt>Balance due</dt>
              <dd>{currency(preview.totals.totalBalance)}</dd>
            </>
          )}
        </dl>
      )}
      <div className="voice-edit-field" style={{ marginTop: '0.75rem' }}>
        <label>Expense (₹)</label>
        <input
          type="number"
          min="0"
          value={draft.expense ?? 0}
          onChange={(e) => updateDraftField('expense', e.target.value)}
        />
      </div>
    </div>
  );
}

export default function VoiceAssistantPanel() {
  const {
    open,
    closePanel,
    voiceState,
    STATES,
    language,
    setLanguage,
    SPEECH_LANGUAGES,
    transcript,
    setTranscript,
    interim,
    plan,
    errorMessage,
    successMessage,
    readonlyResult,
    isSpeechSupported,
    toggleListening,
    submitTypedCommand,
    applyAmbiguityChoice,
    updateDraftField,
    confirmSave,
    resetSession
  } = useVoiceAssistant();

  if (!open) return null;

  const statusLabel = {
    [STATES.idle]: 'Ready',
    [STATES.listening]: 'Listening…',
    [STATES.processing]: 'Processing…',
    [STATES.reviewing]: 'Needs clarification',
    [STATES.confirmation_required]: 'Confirm before save',
    [STATES.saving]: 'Saving…',
    [STATES.success]: 'Done',
    [STATES.error]: 'Error',
    [STATES.unsupported]: 'Speech not supported — type command',
    [STATES.permission_denied]: 'Microphone blocked'
  }[voiceState] || voiceState;

  const dotClass =
    voiceState === STATES.listening
      ? 'voice-status__dot--listening'
      : voiceState === STATES.processing || voiceState === STATES.saving
        ? 'voice-status__dot--processing'
        : voiceState === STATES.success
          ? 'voice-status__dot--success'
          : voiceState === STATES.error
            ? 'voice-status__dot--error'
            : '';

  const showConfirm =
    plan && (plan.status === 'review' || plan.status === 'confirmation_required') && voiceState !== STATES.saving;

  return (
    <>
      <div className="voice-backdrop" onClick={closePanel} aria-hidden="true" />
      <aside className="voice-panel" role="dialog" aria-label="Voice assistant">
        <header className="voice-panel__header">
          <h2 className="voice-panel__title">Voice Assistant</h2>
          <button type="button" className="btn secondary" style={{ padding: '0.35rem 0.75rem' }} onClick={closePanel}>
            Close
          </button>
        </header>

        <div className="voice-panel__body">
          <div className="voice-status">
            <span className={`voice-status__dot ${dotClass}`} />
            {statusLabel}
          </div>

          <div className="voice-input-row">
            <label htmlFor="voice-lang" style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
              Speech language
            </label>
            <select id="voice-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {SPEECH_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          {!isSpeechSupported && (
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
              This browser has limited speech support. Use Chrome or Edge for voice, or type your command below.
            </p>
          )}
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
            Tamil &amp; Tanglish: use natural phrases like &quot;Rahman ku invoice pannu&quot;, &quot;rendu kilo chicken&quot;,
            &quot;credit la podu&quot;. You can type Tamil script too. Click <strong>Stop listening</strong> when done, then confirm.
          </p>

          <motionListening voiceState={voiceState} STATES={STATES} />

          <div className="voice-transcript">
            {transcript || interim ? (
              <>
                {transcript}
                {interim ? <em> {interim}</em> : null}
              </>
            ) : (
              <em>Say or type a command, e.g. “Create invoice for Rahman…”</em>
            )}
          </div>

          <div className="voice-input-row">
            <label htmlFor="voice-cmd" style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
              Type command (fallback)
            </label>
            <textarea
              id="voice-cmd"
              rows={3}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Create collection of 2000 rupees from Rahman"
            />
            <button type="button" className="btn secondary" onClick={submitTypedCommand}>
              Understand command
            </button>
          </div>

          {errorMessage && <div className="voice-error">{errorMessage}</div>}
          {successMessage && <div className="voice-success">{successMessage}</div>}

          {plan?.questions?.length > 0 && (
            <ul className="voice-questions">
              {plan.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          )}

          {plan?.ambiguityChoices?.length > 0 && (
            <div className="voice-choice-list">
              {plan.ambiguityChoices.map((c, i) => (
                <button key={i} type="button" className="voice-choice-btn" onClick={() => applyAmbiguityChoice(c)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}

          {readonlyResult?.type === 'customer_balance' && (
            <div className="voice-review">
              <h4>{readonlyResult.name}</h4>
              <dl>
                <dt>Balance due</dt>
                <dd>{currency(readonlyResult.balance)}</dd>
                <dt>Previous balance</dt>
                <dd>{currency(readonlyResult.previousBalance)}</dd>
                <dt>Today&apos;s purchase</dt>
                <dd>{currency(readonlyResult.todaysPurchase)}</dd>
                <dt>Received</dt>
                <dd>{currency(readonlyResult.receivedAmount)}</dd>
              </dl>
            </div>
          )}

          {readonlyResult?.type === 'product' && (
            <div className="voice-review">
              <h4>Product</h4>
              <dl>
                <dt>Name</dt>
                <dd>{readonlyResult.name}</dd>
                <dt>Catalog price</dt>
                <dd>{currency(readonlyResult.price)}</dd>
                <dt>Unit</dt>
                <dd>{readonlyResult.unit}</dd>
              </dl>
            </div>
          )}

          {plan?.preview?.type === 'invoice' && (
            <ReviewInvoice preview={plan.preview} draft={plan.draft} updateDraftField={updateDraftField} />
          )}

          {plan?.preview?.type === 'collection' && (
            <div className="voice-review">
              <h4>Collection preview</h4>
              <dl>
                <dt>Customer</dt>
                <dd>{plan.preview.customerName}</dd>
                <dt>Amount</dt>
                <dd>{currency(plan.preview.amount)}</dd>
                <dt>Method</dt>
                <dd>{plan.preview.paymentMethod}</dd>
              </dl>
            </div>
          )}

          {plan?.preview?.type === 'customer' && (
            <div className="voice-review">
              <h4>New customer</h4>
              <p style={{ margin: 0, color: '#e2e8f0' }}>{plan.preview.name}</p>
            </div>
          )}

          {plan?.preview?.type === 'expense' && (
            <div className="voice-review">
              <h4>Expense preview</h4>
              <dl>
                <dt>Category</dt>
                <dd>{plan.preview.category}</dd>
                <dt>Amount</dt>
                <dd>{currency(plan.preview.amount)}</dd>
              </dl>
            </div>
          )}

          {plan?.preview?.type === 'product' && plan.status === 'review' && (
            <div className="voice-review">
              <h4>Product preview</h4>
              <dl>
                <dt>Name</dt>
                <dd>{plan.preview.name}</dd>
                <dt>Price</dt>
                <dd>{currency(plan.preview.price)}</dd>
              </dl>
            </div>
          )}

          {plan?.preview?.type === 'supplier' && (
            <div className="voice-review">
              <h4>Supplier preview</h4>
              <p style={{ margin: 0, color: '#e2e8f0' }}>{plan.preview.name}</p>
            </div>
          )}

          {plan?.preview?.type === 'purchase' && (
            <div className="voice-review">
              <h4>Purchase preview</h4>
              <dl>
                <dt>Supplier</dt>
                <dd>{plan.preview.supplier}</dd>
              </dl>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.9rem', color: '#e2e8f0' }}>
                {plan.preview.items?.map((item, i) => (
                  <li key={i}>
                    {item.description}: {item.qty} × {currency(item.price || 0)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {plan?.preview?.type === 'stock' && (
            <div className="voice-review">
              <h4>Stock entry preview</h4>
              <dl>
                <dt>Product</dt>
                <dd>{plan.preview.productName}</dd>
                <dt>Quantity</dt>
                <dd>{plan.preview.quantity}</dd>
              </dl>
            </div>
          )}

          {plan?.message && plan.status === 'review' && (
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#94a3b8' }}>{plan.message}</p>
          )}
        </div>

        <footer className="voice-actions">
          <button
            type="button"
            className={`btn ${voiceState === STATES.listening ? 'secondary' : ''}`}
            onClick={toggleListening}
            disabled={voiceState === STATES.saving}
          >
            {voiceState === STATES.listening ? 'Stop listening' : 'Start listening'}
          </button>
          {showConfirm && (
            <button type="button" className="btn" onClick={confirmSave}>
              Confirm and save
            </button>
          )}
          <button type="button" className="btn secondary" onClick={resetSession}>
            Reset
          </button>
          <button type="button" className="btn secondary" onClick={closePanel}>
            Cancel
          </button>
        </footer>
      </aside>
    </>
  );
}

function motionListening({ voiceState, STATES }) {
  if (voiceState !== STATES.listening) return null;
  return (
    <motionListeningRing />
  );
}

function motionListeningRing() {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        padding: '0.5rem'
      }}
    >
      <motionPulse />
    </div>
  );
}

function motionPulse() {
  return (
    <div
      aria-hidden
      style={{
        width: 48,
        height: 48,
        borderRadius: '50%',
        border: '3px solid #22d3ee',
        animation: 'voice-pulse-ring 1s ease-in-out infinite'
      }}
    />
  );
}