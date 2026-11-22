import { lazy, Suspense } from 'react';
import { VoiceAssistantProvider } from './VoiceAssistantProvider.jsx';
import { VoiceFloatingButton, VoiceSidebarButton } from './VoiceCommandButton.jsx';
import './voice.css';

const VoiceAssistantPanel = lazy(() => import('./VoiceAssistantPanel.jsx'));

/**
 * Lazy wrapper for layouts — loads voice module without blocking main bundle heavily.
 */
export default function VoiceAssistantMount({ children, showChrome = true }) {
  return (
    <VoiceAssistantProvider>
      {children}
      {showChrome && (
        <>
          <VoiceFloatingButton />
          <Suspense fallback={null}>
            <VoiceAssistantPanel />
          </Suspense>
        </>
      )}
    </VoiceAssistantProvider>
  );
}

export { VoiceSidebarButton };