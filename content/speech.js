/**
 * speech.js — Web Speech API wrapper for listening to user speech.
 *
 * Uses continuous mode so the user can speak multiple sentences
 * without being cut off. Finalizes after a silence gap.
 */

const ShadowSpeech = (() => {
  let recognition = null;
  let isListening = false;
  // 'local' = on-device (audio stays on this computer); 'cloud' = Chrome sends
  // audio to Google's speech service. Set by prepare().
  let mode = 'cloud';
  let modeListener = null;
  const INSTALL_TIMEOUT_MS = 60000;

  function getRecognitionClass() {
    return window.SpeechRecognition || window.webkitSpeechRecognition;
  }

  /**
   * Check if Web Speech API is available.
   */
  function isSupported() {
    return !!getRecognitionClass();
  }

  /** Called with the new mode when recognition has to fall back to cloud mid-session. */
  function onModeChange(fn) {
    modeListener = fn;
  }

  function setMode(next) {
    if (next === mode) return;
    mode = next;
    if (modeListener) modeListener(mode);
  }

  /**
   * Pick on-device recognition for `lang` when Chrome supports it, downloading
   * the language pack if needed. Call it straight from the user's click: Chrome
   * only allows the download with recent user activation.
   *
   * `onDownloading()` is called if a language pack download starts.
   * Resolves with 'local' or 'cloud'; never rejects.
   */
  async function prepare(lang, onDownloading = null) {
    const SR = getRecognitionClass();
    if (!SR || typeof SR.available !== 'function') {
      mode = 'cloud';
      return mode;
    }

    const options = { langs: [lang], processLocally: true };
    try {
      const status = await SR.available(options);
      if (status === 'available') {
        mode = 'local';
      } else if (status === 'downloadable' || status === 'downloading') {
        if (onDownloading) onDownloading();
        // Don't hold the session hostage to a slow download: after the limit,
        // use cloud recognition now. Chrome keeps downloading, so the next
        // session finds the pack 'available'.
        const timedOut = new Promise((r) => setTimeout(() => r(false), INSTALL_TIMEOUT_MS));
        mode = (await Promise.race([SR.install(options), timedOut])) ? 'local' : 'cloud';
      } else {
        mode = 'cloud';
      }
    } catch (err) {
      // NotAllowedError (no user activation, or blocked by the page's
      // Permissions-Policy), SyntaxError (bad language tag), …
      console.warn('[ShadowTalk] On-device speech recognition unavailable:', err);
      mode = 'cloud';
    }
    return mode;
  }

  function getMode() {
    return mode;
  }

  /**
   * Start listening for speech.
   *
   * Uses continuous mode — keeps listening until:
   * - User stops speaking for `silenceTimeout` ms (default 2s)
   * - Overall `timeout` is reached (default 20s)
   * - stop() or abort() is called externally
   *
   * `onInterim(text)` callback is called with live partial results
   * so the UI can show what's being recognized in real-time.
   *
   * Returns a Promise that resolves with { transcript, confidence }.
   */
  function listen(lang = 'en-US', timeout = 20000, silenceTimeout = 2000, onInterim = null) {
    return new Promise((resolve, reject) => {
      if (!isSupported()) {
        reject(new Error('Speech recognition is not supported in this browser.'));
        return;
      }

      if (isListening) {
        reject(new Error('Already listening.'));
        return;
      }

      const SpeechRecognition = getRecognitionClass();
      recognition = new SpeechRecognition();
      recognition.lang = lang;
      if (mode === 'local' && !('processLocally' in recognition)) setMode('cloud');
      const usingLocal = mode === 'local';
      if (usingLocal) recognition.processLocally = true;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let settled = false;
      let overallTimeoutId = null;
      let silenceTimeoutId = null;
      let finalParts = '';   // confirmed final results
      let latestInterim = ''; // latest interim (not yet final)

      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        isListening = false;
        if (overallTimeoutId) clearTimeout(overallTimeoutId);
        if (silenceTimeoutId) clearTimeout(silenceTimeoutId);
        try { recognition.stop(); } catch (e) {}
        fn(value);
      };

      /** Get the best transcript we have (final + interim) */
      const getBestTranscript = () => {
        return (finalParts + latestInterim).trim();
      };

      const finalize = () => {
        const text = getBestTranscript();
        settle(resolve, {
          transcript: text,
          confidence: text ? 0.8 : 0,
        });
      };

      /**
       * Reset the silence timer — called every time new speech is detected.
       */
      const resetSilenceTimer = () => {
        if (silenceTimeoutId) clearTimeout(silenceTimeoutId);
        silenceTimeoutId = setTimeout(() => {
          if (isListening && getBestTranscript()) {
            finalize();
          }
        }, silenceTimeout);
      };

      recognition.onresult = (event) => {
        let interim = '';
        let final = '';

        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            final += result[0].transcript;
          } else {
            interim += result[0].transcript;
          }
        }

        finalParts = final;
        latestInterim = interim;

        // Show live preview
        const liveText = getBestTranscript();
        if (onInterim && liveText) {
          onInterim(liveText);
        }

        // Reset silence timer on any speech activity
        resetSilenceTimer();
      };

      recognition.onerror = (event) => {
        if (event.error === 'no-speech') {
          settle(resolve, { transcript: '', confidence: 0 });
        } else if (event.error === 'aborted') {
          settle(resolve, { transcript: getBestTranscript(), confidence: 0 });
        } else if (
          usingLocal &&
          (event.error === 'language-not-supported' || event.error === 'service-not-allowed')
        ) {
          // The on-device pack went missing (e.g. Chrome removed it). Switch
          // to cloud recognition for the rest of the session and listen again.
          settle(() => {}, null);
          setMode('cloud');
          listen(lang, timeout, silenceTimeout, onInterim).then(resolve, reject);
        } else {
          settle(reject, new Error(`Speech recognition error: ${event.error}`));
        }
      };

      recognition.onend = () => {
        if (!settled) {
          const text = getBestTranscript();
          settle(resolve, {
            transcript: text,
            confidence: text ? 0.8 : 0,
          });
        }
      };

      isListening = true;
      recognition.start();

      // Start silence timer (will finalize if user never speaks)
      resetSilenceTimer();

      // Overall timeout safety net
      overallTimeoutId = setTimeout(() => {
        if (isListening) {
          finalize();
        }
      }, timeout);
    });
  }

  /**
   * Stop listening gracefully (keeps results).
   */
  function stop() {
    if (recognition) {
      try { recognition.stop(); } catch (e) {}
    }
    isListening = false;
  }

  /**
   * Abort listening immediately (discard results).
   */
  function abort() {
    if (recognition) {
      try { recognition.abort(); } catch (e) {}
    }
    isListening = false;
  }

  function getIsListening() {
    return isListening;
  }

  function mapLanguage(ytLangCode) {
    const map = {
      en: 'en-US', 'en-US': 'en-US', 'en-GB': 'en-GB',
      es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT',
      pt: 'pt-BR', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN',
      'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', ru: 'ru-RU',
      ar: 'ar-SA', hi: 'hi-IN', tr: 'tr-TR', pl: 'pl-PL',
      nl: 'nl-NL', sv: 'sv-SE',
    };
    return map[ytLangCode] || ytLangCode;
  }

  return {
    isSupported, prepare, getMode, onModeChange,
    listen, stop, abort, getIsListening, mapLanguage,
  };
})();
