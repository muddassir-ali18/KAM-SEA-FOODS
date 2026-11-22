import { useVoiceAssistant } from './VoiceAssistantProvider.jsx';

export function VoiceSidebarButton() {
  const { setOpen } = useVoiceAssistant();
  return (
    <button
      type="button"
      className="voice-sidebar-btn"
      onClick={() => setOpen(true)}
      aria-label="Open voice assistant"
    >
      <span aria-hidden>🎤</span> Voice
    </button>
  );
}

export function VoiceFloatingButton() {
  const { setOpen, voiceState, STATES } = useVoiceAssistant();
  const listening = voiceState === STATES.listening;
  return (
    <button
      type="button"
      className={`voice-fab ${listening ? 'is-listening' : ''}`}
      onClick={() => setOpen(true)}
      aria-label="Open voice assistant"
      title="Voice commands"
    >
      🎤
    </button>
  );
}