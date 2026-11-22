/**
 * Pluggable speech-to-text adapter interface.
 * Implementations: browserSpeechAdapter; future server STT can plug in here.
 */

import { createBrowserSpeechAdapter } from './browserSpeechAdapter.js';

export const SPEECH_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'ta-IN', label: 'Tamil (India)' }
];

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * @param {{ language?: string, onResult?: Function, onError?: Function, onEnd?: Function }} options
 */
export function createSpeechRecognitionAdapter(options = {}) {
  if (!isSpeechRecognitionSupported()) return null;
  return createBrowserSpeechAdapter(options);
}