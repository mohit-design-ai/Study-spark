import type { SupportedLanguage } from '../types/studySpark';

export function getSpeechLocale(language: SupportedLanguage): string {
  if (language === 'Telugu') return 'te-IN';
  if (language === 'Hindi') return 'hi-IN';
  return 'en-IN';
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speakText(
  text: string,
  language: SupportedLanguage,
  onStart?: () => void,
  onEnd?: () => void
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const clean = text.replace(/[*_`#>-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return false;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    const targetLang = getSpeechLocale(language);
    utter.lang = targetLang;
    utter.rate = 0.98;

    const voices = window.speechSynthesis.getVoices();
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase()));
    if (matched) {
      utter.voice = matched;
    }

    utter.onstart = () => onStart?.();
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
