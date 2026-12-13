/**
 * settings.js — Practice settings, saved in chrome.storage.local so they
 * survive reloads. Nothing here leaves the browser.
 */

const ShadowSettings = (() => {
  const RATES = [0.5, 0.75, 1];
  const REPEATS = [1, 2, 3];
  // Sentences a day for the daily goal and streak.
  const GOALS = [10, 20, 30, 50];
  // Speak: repeat aloud. Type: dictation, type what you heard.
  const MODES = ['speak', 'type'];
  // Panel appearance: text size (a zoom factor) and opacity.
  const TEXT_SIZES = { small: 0.9, normal: 1, large: 1.15 };
  const OPACITIES = [1, 0.9, 0.75];

  // How long to wait after the learner stops talking before scoring, the
  // overall listening limit, and how much to stretch the auto-continue
  // countdown. Beginners need more time than native speed allows.
  const PAUSES = {
    short: { silenceMs: 1200, listenMs: 15000, countdownFactor: 0.6 },
    normal: { silenceMs: 2000, listenMs: 20000, countdownFactor: 1 },
    long: { silenceMs: 3500, listenMs: 30000, countdownFactor: 1.75 },
  };

  const DEFAULTS = {
    lang: null, rate: 1, repeat: 1, pause: 'normal',
    goal: 20, mode: 'speak', textSize: 'normal', opacity: 1,
  };
  const STORAGE_KEY = 'settings';

  let values = { ...DEFAULTS };

  function valid(key, value) {
    switch (key) {
      case 'lang': return value === null || typeof value === 'string';
      case 'rate': return RATES.includes(value);
      case 'repeat': return REPEATS.includes(value);
      case 'pause': return Object.prototype.hasOwnProperty.call(PAUSES, value);
      case 'goal': return GOALS.includes(value);
      case 'mode': return MODES.includes(value);
      case 'textSize': return Object.prototype.hasOwnProperty.call(TEXT_SIZES, value);
      case 'opacity': return OPACITIES.includes(value);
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

  // A setting changed elsewhere (the popup sets the daily goal) applies here
  // too without a reload.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[STORAGE_KEY]) return;
      const saved = changes[STORAGE_KEY].newValue || {};
      for (const key of Object.keys(DEFAULTS)) {
        if (key in saved && valid(key, saved[key])) values[key] = saved[key];
      }
    });
  } catch (err) {
    // No storage events (context invalidated, or not running as an extension).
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

  return { RATES, REPEATS, PAUSES, GOALS, MODES, TEXT_SIZES, OPACITIES, DEFAULTS, load, get, set, pausePreset };
})();
