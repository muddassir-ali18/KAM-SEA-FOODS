/**
 * Web Speech API adapter (Chrome, Edge, limited Safari).
 * Does not store raw audio.
 */

export function createBrowserSpeechAdapter({
  language = 'en-IN',
  onResult,
  onError,
  onEnd,
  continuousSession = true
} = {}) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    return {
      start: () => onError?.({ code: 'unsupported', message: 'Speech recognition is not supported in this browser.' }),
      stop: () => {},
      abort: () => {}
    };
  }

  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = language;
  recognition.maxAlternatives = 1;

  let stopped = false;

  recognition.onresult = (event) => {
    let interim = '';
    let final = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        final += transcript;
      } else {
        interim += transcript;
      }
    }
    onResult?.({ interim: interim.trim(), final: final.trim(), isFinal: Boolean(final) });
  };

  recognition.onerror = (event) => {
    const code = event.error || 'unknown';
    let message = 'Speech recognition error.';
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      message = 'Microphone permission denied. Use typed commands or allow microphone access.';
    } else if (code === 'no-speech') {
      message = 'No speech detected yet. Keep speaking, or type your command.';
      onError?.({ code, message, recoverable: true });
      return;
    } else if (code === 'network') {
      message = 'Network error during speech recognition. Try typed commands.';
    } else if (code === 'aborted') {
      return;
    }
    onError?.({ code, message });
  };

  recognition.onend = () => {
    if (!stopped && continuousSession) {
      try {
        recognition.start();
        return;
      } catch {
        /* fall through to onEnd */
      }
    }
    onEnd?.({ userStopped: stopped });
  };

  return {
    start() {
      stopped = false;
      try {
        recognition.start();
      } catch (err) {
        if (err?.name === 'InvalidStateError') {
          recognition.stop();
          setTimeout(() => {
            try {
              recognition.start();
            } catch (e) {
              onError?.({ code: 'start_failed', message: e?.message || 'Could not start listening.' });
            }
          }, 100);
        } else {
          onError?.({ code: 'start_failed', message: err?.message || 'Could not start listening.' });
        }
      }
    },
    stop() {
      stopped = true;
      try {
        recognition.stop();
      } catch {
        /* ignore */
      }
    },
    abort() {
      stopped = true;
      try {
        recognition.abort();
      } catch {
        /* ignore */
      }
    },
    setLanguage(lang) {
      recognition.lang = lang;
    }
  };
}