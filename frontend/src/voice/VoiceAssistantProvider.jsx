import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  fetchCustomerFinancials,
  fetchCustomersLite,
  fetchProducts,
  fetchStocks,
  fetchSuppliers
} from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { buildVoicePlan, finalizePlanForReview } from './execution/buildVoicePlan.js';
import {
  executeVoiceCommand,
  fetchCustomerBalanceReadonly
} from './execution/voiceCommandExecutor.js';
import { resolveNavPath } from './execution/rolePermissions.js';
import {
  createSpeechRecognitionAdapter,
  isSpeechRecognitionSupported,
  SPEECH_LANGUAGES
} from './speech/SpeechRecognitionService.js';

const VoiceAssistantContext = createContext(null);

export function useVoiceAssistant() {
  return useContext(VoiceAssistantContext);
}

const STATES = {
  idle: 'idle',
  listening: 'listening',
  processing: 'processing',
  reviewing: 'reviewing',
  confirmation_required: 'confirmation_required',
  saving: 'saving',
  success: 'success',
  error: 'error',
  unsupported: 'unsupported',
  permission_denied: 'permission_denied'
};

export function VoiceAssistantProvider({ children }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [voiceState, setVoiceState] = useState(STATES.idle);
  const [language, setLanguage] = useState('en-IN');
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [plan, setPlan] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [readonlyResult, setReadonlyResult] = useState(null);
  const [referenceData, setReferenceData] = useState({
    customers: [],
    products: [],
    stocks: [],
    suppliers: []
  });
  const [customerFinancialsMap, setCustomerFinancialsMap] = useState({});

  const adapterRef = useRef(null);
  const listeningRef = useRef(false);

  const role = user?.role;

  const loadReferenceData = useCallback(async () => {
    try {
      const jobs = [fetchCustomersLite()];
      if (role === 'admin' || role === 'sub_admin') {
        jobs.push(fetchProducts(), fetchStocks(), fetchSuppliers());
      }
      const results = await Promise.all(jobs);
      setReferenceData({
        customers: results[0] || [],
        products: results[1] || [],
        stocks: results[2] || [],
        suppliers: results[3] || []
      });
    } catch (err) {
      if (err.response?.status !== 401) {
        console.warn('Voice reference data load failed', err);
      }
    }
  }, [role]);

  useEffect(() => {
    if (open && user) loadReferenceData();
  }, [open, user, loadReferenceData]);

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    adapterRef.current?.stop?.();
    adapterRef.current?.abort?.();
    adapterRef.current = null;
  }, []);

  const closePanel = useCallback(() => {
    stopListening();
    setOpen(false);
    setVoiceState(STATES.idle);
    setInterim('');
  }, [stopListening]);

  const processTranscript = useCallback(
    async (text) => {
      const trimmed = (text || '').trim();
      if (!trimmed) return;
      setTranscript(trimmed);
      setVoiceState(STATES.processing);
      setErrorMessage('');
      setSuccessMessage('');
      setReadonlyResult(null);

      const firstPass = buildVoicePlan(trimmed, {
        role,
        ...referenceData,
        customerFinancialsMap
      });

      let finMap = { ...customerFinancialsMap };
      let customerFinancials = null;
      const cid = firstPass.draft?.customerId;
      if (cid) {
        try {
          customerFinancials = finMap[cid] || (await fetchCustomerFinancials(cid));
          finMap = { ...finMap, [cid]: customerFinancials };
          setCustomerFinancialsMap(finMap);
        } catch {
          /* preview may use zero previous balance */
        }
      }

      const fullPlan = buildVoicePlan(trimmed, {
        role,
        ...referenceData,
        customerFinancials,
        customerFinancialsMap: finMap
      });

      if (fullPlan.status === 'navigate' && fullPlan.draft?.path) {
        navigate(fullPlan.draft.path);
        setSuccessMessage(`Opened ${fullPlan.preview?.label || 'page'}.`);
        setVoiceState(STATES.success);
        setPlan(fullPlan);
        return;
      }

      if (fullPlan.status === 'readonly' && fullPlan.preview?.type === 'customer_balance') {
        setVoiceState(STATES.processing);
        try {
          const fin = await fetchCustomerBalanceReadonly(fullPlan.draft.customerId);
          setReadonlyResult({
            type: 'customer_balance',
            name: fin.name || fullPlan.draft.customerName,
            balance: fin.balance,
            previousBalance: fin.previousBalance,
            todaysPurchase: fin.todaysPurchase,
            receivedAmount: fin.receivedAmount
          });
          setVoiceState(STATES.success);
          setPlan(fullPlan);
        } catch (err) {
          setErrorMessage(err.response?.data?.message || 'Could not load customer balance.');
          setVoiceState(STATES.error);
        }
        return;
      }

      if (fullPlan.status === 'readonly') {
        setReadonlyResult(fullPlan.preview);
        setVoiceState(STATES.success);
        setPlan(fullPlan);
        return;
      }

      setPlan(fullPlan);

      if (fullPlan.status === 'denied' || fullPlan.status === 'unknown') {
        setErrorMessage(fullPlan.message || 'Command not understood.');
        setVoiceState(STATES.error);
        return;
      }

      if (fullPlan.status === 'clarify') {
        setVoiceState(STATES.reviewing);
        return;
      }

      if (fullPlan.status === 'review') {
        setVoiceState(STATES.confirmation_required);
        return;
      }

      setVoiceState(STATES.reviewing);
    },
    [role, referenceData, customerFinancialsMap, navigate]
  );

  const startListening = useCallback(() => {
    setErrorMessage('');
    if (!isSpeechRecognitionSupported()) {
      setVoiceState(STATES.unsupported);
      return;
    }
    stopListening();
    listeningRef.current = true;
    let accumulated = transcript;

    adapterRef.current = createSpeechRecognitionAdapter({
      language,
      onResult: ({ interim: int, final: fin }) => {
        if (int) setInterim(int);
        if (fin) {
          accumulated = `${accumulated} ${fin}`.trim();
          setTranscript(accumulated);
          setInterim('');
        }
      },
      onError: ({ code, message, recoverable }) => {
        if (recoverable && code === 'no-speech') {
          setErrorMessage(message);
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceState(STATES.permission_denied);
        }
        setErrorMessage(message);
        setVoiceState(STATES.error);
        listeningRef.current = false;
      },
      onEnd: ({ userStopped }) => {
        if (!listeningRef.current) return;
        if (userStopped) {
          listeningRef.current = false;
          setVoiceState(STATES.processing);
          processTranscript(accumulated || transcript);
        }
      },
      continuousSession: true
    });

    setVoiceState(STATES.listening);
    setInterim('');
    adapterRef.current?.start();
  }, [language, processTranscript, stopListening, transcript]);

  const toggleListening = useCallback(() => {
    if (voiceState === STATES.listening) {
      stopListening();
      setVoiceState(STATES.processing);
      processTranscript(transcript);
    } else {
      startListening();
    }
  }, [voiceState, stopListening, processTranscript, transcript, startListening]);

  const submitTypedCommand = useCallback(() => {
    stopListening();
    processTranscript(transcript);
  }, [processTranscript, transcript, stopListening]);

  const applyAmbiguityChoice = useCallback(
    async (choice) => {
      if (!plan) return;
      const newParsed = { ...plan.parsed, entities: { ...plan.parsed.entities } };
      const newDraft = { ...plan.draft };

      if (choice.type === 'customer') {
        newDraft.customerId = choice.id;
        newDraft.customerName = choice.label;
        newParsed.entities.customerName = choice.label;
      } else if (choice.type === 'supplier') {
        newDraft.supplier = choice.label;
        newParsed.entities.supplierName = choice.label;
      } else if (choice.type === 'product_pick') {
        const items = [...(newDraft.items || [])];
        const idx = choice.lineIndex ?? 0;
        const product = referenceData.products.find((p) => p._id === choice.id);
        if (items[idx] && product) {
          items[idx] = {
            ...items[idx],
            productId: product._id,
            description: product.name,
            price: items[idx].price || product.price,
            priceSource: items[idx].price ? items[idx].priceSource : 'catalog'
          };
        }
        newDraft.items = items;
      }

      const text = plan.parsed?.raw || transcript;
      const context = {
        role,
        ...referenceData,
        customerFinancialsMap
      };
      let next = buildVoicePlan(text, context);

      if (choice.type === 'customer') {
        next = buildVoicePlan(text.replace(plan.parsed.entities.customerName, choice.label), context);
      }

      setPlan(next);
      if (next.status === 'review') setVoiceState(STATES.confirmation_required);
      else if (next.status === 'clarify') setVoiceState(STATES.reviewing);
    },
    [plan, referenceData, role, transcript, customerFinancialsMap]
  );

  const updateDraftField = useCallback((path, value) => {
    setPlan((prev) => {
      if (!prev) return prev;
      const draft = { ...prev.draft };
      const parts = path.split('.');
      if (parts.length === 1) draft[parts[0]] = value;
      else if (parts.length === 3 && parts[0] === 'items') {
        const idx = Number(parts[1]);
        draft.items = [...(draft.items || [])];
        draft.items[idx] = { ...draft.items[idx], [parts[2]]: value };
      }
      const next = { ...prev, draft };
      if (prev.status === 'review' || prev.status === 'confirmation_required') {
        return finalizePlanForReview({ ...next, status: 'review' }, { customerFinancialsMap });
      }
      return next;
    });
  }, [customerFinancialsMap]);

  const confirmSave = useCallback(async () => {
    if (!plan || plan.status !== 'review' && plan.status !== 'confirmation_required') return;
    setVoiceState(STATES.saving);
    setErrorMessage('');
    try {
      const finalized = finalizePlanForReview({ ...plan, status: 'review' }, { customerFinancialsMap });
      if (finalized.status === 'clarify') {
        setPlan(finalized);
        setVoiceState(STATES.reviewing);
        return;
      }
      const result = await executeVoiceCommand(finalized, { customerFinancialsMap });
      setSuccessMessage(
        result.type === 'invoice'
          ? `Invoice created (bill #${result.data?.billNumber || '—'}).`
          : `${result.type} saved successfully.`
      );
      setVoiceState(STATES.success);
      const path = resolveNavPath(result.navigateKey, role);
      if (path) setTimeout(() => navigate(path), 800);
    } catch (err) {
      setErrorMessage(err.response?.data?.message || err.message || 'Save failed.');
      setVoiceState(STATES.error);
    }
  }, [plan, customerFinancialsMap, navigate, role]);

  const resetSession = useCallback(() => {
    setTranscript('');
    setInterim('');
    setPlan(null);
    setErrorMessage('');
    setSuccessMessage('');
    setReadonlyResult(null);
    setVoiceState(STATES.idle);
  }, []);

  useEffect(() => {
    if (!open) {
      stopListening();
    }
  }, [open, stopListening]);

  useEffect(() => {
    adapterRef.current?.setLanguage?.(language);
  }, [language]);

  const value = useMemo(
    () => ({
      open,
      setOpen,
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
      isSpeechSupported: isSpeechRecognitionSupported(),
      toggleListening,
      submitTypedCommand,
      applyAmbiguityChoice,
      updateDraftField,
      confirmSave,
      resetSession,
      processTranscript
    }),
    [
      open,
      closePanel,
      voiceState,
      language,
      transcript,
      interim,
      plan,
      errorMessage,
      successMessage,
      readonlyResult,
      toggleListening,
      submitTypedCommand,
      applyAmbiguityChoice,
      updateDraftField,
      confirmSave,
      resetSession,
      processTranscript
    ]
  );

  return (
    <VoiceAssistantContext.Provider value={value}>{children}</VoiceAssistantContext.Provider>
  );
}