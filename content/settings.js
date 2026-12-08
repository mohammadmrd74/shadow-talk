/**
 * settings.js — Practice settings, saved in chrome.storage.local so they
 * survive reloads. Nothing here leaves the browser.
 */

const ShadowSettings = (() => {
  const RATES = [0.5, 0.75, 1];
  const REPEATS = [1, 2, 3];

  // How long to wait after the learner stops talking before scoring, the
  // overall listening limit, and how much to stretch the auto-continue
  // countdown. Beginners need more time than native speed allows.
  const PAUSES = {
    short: { silenceMs: 1200, listenMs: 15000, countdownFactor: 0.6 },
    normal: { silenceMs: 2000, listenMs: 20000, countdownFactor: 1 },
    long: { silenceMs: 3500, listenMs: 30000, countdownFactor: 1.75 },
  };

  const DEFAULTS = { lang: null, rate: 1, repeat: 1, pause: 'normal' };
  const STORAGE_KEY = 'settings';

  let values = { ...DEFAULTS };

  function valid(key, value) {
    switch (key) {
      case 'lang': return value === null || typeof value === 'string';
      case 'rate': return RATES.includes(value);
      case 'repeat': return REPEATS.includes(value);
      case 'pause': return Object.prototype.hasOwnProperty.call(PAUSES, value);
      default: return false;
    }
  }

  /** Read saved settings. Never rejects: falls back to defaults. */
  async function load() {
    try {
      const saved = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] || {};
      for (const key of Object.keys(DEFAULTS)) {
        if (key in saved && valid(key, saved[key])) values[key] = saved[key];
      }
    } catch (err) {
      // Storage is unavailable when this content script outlived an extension
      // update ("Extension context invalidated"). Keep working with defaults.
      console.warn('[ShadowTalk] Could not load settings:', err);
    }
    return { ...values };
  }

  function get(key) {
    return values[key];
  }

  /** Change one setting and save it. Ignores invalid values. */
  function set(key, value) {
    if (!valid(key, value)) return false;
    values[key] = value;
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: { ...values } }).catch(() => {});
    } catch (err) {
      console.warn('[ShadowTalk] Could not save settings:', err);
    }
    return true;
  }

  function pausePreset() {
    return PAUSES[values.pause] || PAUSES.normal;
  }

  return { RATES, REPEATS, PAUSES, load, get, set, pausePreset };
})();
