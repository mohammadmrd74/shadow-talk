/**
 * pronounce.js — Say a single word aloud with the browser's speechSynthesis,
 * in a given language. Used by the score screen and the popup.
 */

const ShadowPronounce = (() => {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const isSupported = !!(synth && typeof SpeechSynthesisUtterance !== 'undefined');

  // getVoices() is often empty until 'voiceschanged' fires.
  let voices = [];
  function loadVoices() {
    if (isSupported) voices = synth.getVoices() || [];
  }
  if (isSupported) {
    loadVoices();
    synth.addEventListener('voiceschanged', loadVoices);
  }

  /** Best voice for a BCP-47 tag: exact match, then same language; local voices first. */
  function pickVoice(lang) {
    if (!lang) return null;
    if (!voices.length) loadVoices();
    const want = lang.toLowerCase().replace('_', '-');
    const base = want.split('-')[0];
    const norm = (v) => (v.lang || '').toLowerCase().replace('_', '-');
    const rank = (list) => list.find((v) => v.localService && v.default) ||
      list.find((v) => v.localService) || list[0] || null;
    return rank(voices.filter((v) => norm(v) === want)) ||
      rank(voices.filter((v) => norm(v).split('-')[0] === base));
  }

  /** Speak `text` in `lang`. Resolves when it finishes, fails or is stopped. */
  function say(text, lang) {
    if (!isSupported || !text) return Promise.resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (lang) u.lang = lang;
    const voice = pickVoice(lang);
    if (voice) u.voice = voice;
    u.rate = 0.9;
    return new Promise((resolve) => {
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      synth.speak(u);
    });
  }

  function stop() {
    if (isSupported && (synth.speaking || synth.pending)) synth.cancel();
  }

  return { isSupported, say, stop, pickVoice };
})();
