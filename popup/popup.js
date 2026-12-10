/**
 * popup.js — Extension popup logic.
 */

const content = document.getElementById('content');

document.getElementById('whats-new').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('welcome/index.html') });
  window.close();
});

renderHistory();

/** Practice summary and recent videos, from ShadowHistory (this device only). */
async function renderHistory() {
  const section = document.getElementById('history');
  const s = await ShadowHistory.summary(5);
  section.hidden = false;

  document.getElementById('stat-average').textContent = s.average != null ? `${s.average}%` : '–';
  document.getElementById('stat-sentences').textContent = String(s.sentences);
  document.getElementById('stat-today').textContent = String(s.today);

  renderMissedWords(s.missedWords);

  const list = document.getElementById('recent');
  list.replaceChildren();
  const clearBtn = document.getElementById('clear-history');
  if (!s.recent.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Videos you practise will show up here.';
    list.append(li);
    clearBtn.hidden = true;
    return;
  }
  clearBtn.hidden = false;

  for (const v of s.recent) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    const t = v.resumeTime != null ? `&t=${Math.floor(v.resumeTime)}s` : '';
    a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}${t}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = v.title || 'Untitled video';
    a.title = v.resumeTime != null ? 'Continue where you stopped' : 'Open video';

    const meta = document.createElement('div');
    meta.className = 'meta';
    const parts = [];
    parts.push(v.total ? `${v.practised}/${v.total} sentences` : `${v.practised} sentences`);
    if (v.average != null) parts.push(`${v.average}%`);
    parts.push(v.completed ? 'finished' : dayLabel(v.updatedAt));
    meta.textContent = parts.join(' · ');

    li.append(a, meta);
    list.append(li);
  }
}

/** Words missed most often; click one to hear it in its language. */
function renderMissedWords(words) {
  const section = document.getElementById('missed-section');
  const box = document.getElementById('missed-words');
  box.replaceChildren();
  section.hidden = !words.length;
  if (ShadowPronounce.isSupported) {
    document.getElementById('missed-label').textContent = 'Most-missed words · click to hear';
  }
  for (const w of words) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'word';
    btn.title = `Missed ${w.count}×${ShadowPronounce.isSupported ? ' · click to hear it' : ''}`;
    btn.disabled = !ShadowPronounce.isSupported;
    const text = document.createElement('span');
    text.textContent = w.word;
    const count = document.createElement('span');
    count.className = 'word-count';
    count.textContent = `${w.count}×`;
    btn.append(text, count);
    btn.addEventListener('click', () => ShadowPronounce.say(w.word, w.lang));
    box.append(btn);
  }
}

function dayLabel(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'today';
  if (d.toDateString() === yesterday.toDateString()) return 'yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Two clicks to clear, so it can't happen by accident.
document.getElementById('clear-history').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  if (!btn.classList.contains('armed')) {
    btn.classList.add('armed');
    btn.textContent = 'Click again to clear all history';
    setTimeout(() => {
      btn.classList.remove('armed');
      btn.textContent = 'Clear history';
    }, 4000);
    return;
  }
  await ShadowHistory.clear();
  btn.classList.remove('armed');
  btn.textContent = 'Clear history';
  renderHistory();
});

// Check if we're on a YouTube video page
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];

  if (!tab || !tab.url || !tab.url.includes('youtube.com/watch')) {
    content.innerHTML = `
      <div class="not-youtube">
        Open a YouTube video to start shadowing.
      </div>
    `;
    return;
  }

  content.innerHTML = `
    <button class="btn btn-primary" id="toggle-btn">Start Shadow Talk</button>
    <div class="message">
      Click to toggle the Shadow Talk panel on the video page.
    </div>
  `;

  document.getElementById('toggle-btn').addEventListener('click', () => {
    toggleWithInjection(tab.id);
  });
});

/**
 * Content script files in the order they must be injected.
 * The page-bridge runs in the MAIN world; the rest run in the default
 * (ISOLATED) world. `content.js` must come last — it depends on the others.
 */
const ISOLATED_SCRIPTS = [
  'content/settings.js',
  'content/history.js',
  'content/pronounce.js',
  'content/transcript.js',
  'content/player.js',
  'content/speech.js',
  'content/recorder.js',
  'content/scoring.js',
  'content/ui.js',
  'content/content.js',
];
const MAIN_SCRIPTS = ['content/page-bridge.js'];
const STYLES = ['styles/overlay.css'];

/**
 * Send the toggle message. If the content script isn't present (e.g. the
 * page reached /watch via YouTube's SPA router with no document load, or
 * scripts haven't finished loading), inject it on demand and retry once.
 */
function toggleWithInjection(tabId) {
  chrome.tabs.sendMessage(tabId, { action: 'toggle' }, () => {
    if (!chrome.runtime.lastError) {
      window.close();
      return;
    }

    // No listener in the tab — inject the content scripts, then retry.
    injectContentScripts(tabId)
      .then(() => {
        chrome.tabs.sendMessage(tabId, { action: 'toggle' }, () => {
          if (chrome.runtime.lastError) {
            showConnectError();
          } else {
            window.close();
          }
        });
      })
      .catch(() => showConnectError());
  });
}

function injectContentScripts(tabId) {
  return Promise.all([
    chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      files: MAIN_SCRIPTS,
    }),
    chrome.scripting.executeScript({
      target: { tabId },
      files: ISOLATED_SCRIPTS,
    }),
    chrome.scripting.insertCSS({
      target: { tabId },
      files: STYLES,
    }),
  ]);
}

function showConnectError() {
  content.innerHTML = `
    <div class="not-youtube">
      Could not connect. Try refreshing the YouTube page.
    </div>
  `;
}
