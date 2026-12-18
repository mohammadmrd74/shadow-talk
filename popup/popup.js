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

const LOCAL_PAGE = chrome.runtime.getURL('local/index.html');

/** Open the "Your own video" page in a new tab. */
function openLocalPage(fileName) {
  const url = fileName ? `${LOCAL_PAGE}?file=${encodeURIComponent(fileName)}` : LOCAL_PAGE;
  chrome.tabs.create({ url });
  window.close();
}

/** History ids of files practised on the "Your own video" page: local:name:size. */
function isLocal(id) {
  return String(id).startsWith('local:');
}

function localFileName(id) {
  return String(id).split(':').slice(1, -1).join(':');
}

/** Practice summary and recent videos, from ShadowHistory (this device only). */
async function renderHistory() {
  const section = document.getElementById('history');
  await ShadowSettings.load();
  const s = await ShadowHistory.summary(5, 12, ShadowSettings.get('goal'));
  section.hidden = false;

  document.getElementById('stat-average').textContent = s.average != null ? `${s.average}%` : '–';
  document.getElementById('stat-sentences').textContent = String(s.sentences);
  document.getElementById('stat-streak').textContent = s.goal.streak ? `🔥 ${s.goal.streak}` : '0';
  renderGoal(s.goal);

  renderMissedWords(s.missedWords);
  renderSaved(await ShadowHistory.listBookmarks());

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
    if (isLocal(v.id)) {
      a.href = '#';
      a.addEventListener('click', (e) => {
        e.preventDefault();
        openLocalPage(localFileName(v.id));
      });
      a.title = 'Open this file again to continue';
    } else {
      const t = v.resumeTime != null ? `&t=${Math.floor(v.resumeTime)}s` : '';
      a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}${t}`;
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = v.resumeTime != null ? 'Continue where you stopped' : 'Open video';
    }
    a.textContent = v.title || 'Untitled video';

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

/** m:ss for a time in seconds. */
function clock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function momentUrl(b) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(b.videoId)}&t=${Math.floor(b.start)}s`;
}

/** Saved sentences, newest first, each linking back to its moment in the video. */
function renderSaved(list) {
  const section = document.getElementById('saved-section');
  section.hidden = !list.length;
  document.getElementById('saved-label').textContent = `Saved sentences (${list.length})`;
  const ul = document.getElementById('saved-list');
  ul.replaceChildren();
  for (const b of list) {
    const li = document.createElement('li');
    const body = document.createElement('div');
    body.className = 'saved-body';
    const a = document.createElement('a');
    if (isLocal(b.videoId)) {
      a.href = '#';
      a.addEventListener('click', (e) => {
        e.preventDefault();
        openLocalPage(localFileName(b.videoId));
      });
      a.title = 'Open this file again';
    } else {
      a.href = momentUrl(b);
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = 'Open the video at this sentence';
    }
    a.textContent = b.text;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${b.title || (isLocal(b.videoId) ? 'Your video' : 'YouTube video')} · ${clock(b.start)}`;
    body.append(a, meta);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'remove-btn';
    rm.title = 'Remove';
    rm.setAttribute('aria-label', 'Remove saved sentence');
    rm.textContent = '×';
    rm.addEventListener('click', async () => {
      await ShadowHistory.removeBookmark(b.id);
      renderSaved(await ShadowHistory.listBookmarks());
    });
    li.append(body, rm);
    ul.append(li);
  }
}

/**
 * One CSV field: quoted, with quotes doubled. A field starting with = + - @
 * (or a tab/CR) would run as a formula if the file is opened in a spreadsheet;
 * fields are HTML (#html:true), so that first character becomes its character
 * reference, which Anki shows unchanged.
 */
function csvField(value) {
  const safe = String(value).replace(/^[=+\-@\t\r]/, (c) => `&#${c.charCodeAt(0)};`);
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Saved sentences as a CSV that Anki imports directly (File > Import): the
 * header lines tell Anki the separator, that fields hold HTML, the columns
 * and which one holds tags. Front: the sentence. Back: a link to the moment
 * in the video. Tags: shadow-talk and the language.
 */
function bookmarksCsv(list) {
  const lines = ['#separator:Comma', '#html:true', '#columns:Front,Back,Tags', '#tags column:3'];
  for (const b of list) {
    // A file on the learner's computer has no link to go back to.
    const back = isLocal(b.videoId)
      ? `${escapeHtml(b.title || 'Your video')} (${clock(b.start)})`
      : `<a href="${escapeHtml(momentUrl(b))}">${escapeHtml(b.title || 'YouTube video')}</a> (${clock(b.start)})`;
    const tags = ['shadow-talk', b.lang].filter(Boolean).map((t) => t.replace(/\s+/g, '_')).join(' ');
    // Fields are HTML (#html:true) and caption text comes from whoever made
    // the video, so the sentence is escaped too.
    lines.push([csvField(escapeHtml(b.text)), csvField(back), csvField(tags)].join(','));
  }
  return lines.join('\n') + '\n';
}

document.getElementById('export-csv').addEventListener('click', async () => {
  const csv = bookmarksCsv(await ShadowHistory.listBookmarks());
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'shadow-talk-saved-sentences.csv';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

/** Today's sentences against the daily goal, with the goal picker. */
function renderGoal({ today, goal, metToday }) {
  document.getElementById('goal-text').textContent =
    `${today} of ${goal} sentences today${metToday ? ' · goal reached 🎉' : ''}`;
  const fill = document.getElementById('goal-fill');
  fill.style.width = `${Math.min(100, Math.round((today / goal) * 100))}%`;
  fill.classList.toggle('done', metToday);
  const box = document.getElementById('goal-options');
  box.replaceChildren();
  for (const n of ShadowSettings.GOALS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(n === goal));
    b.dataset.goal = String(n);
    b.textContent = String(n);
    b.addEventListener('click', () => {
      ShadowSettings.set('goal', n);
      renderHistory();
    });
    box.append(b);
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
      <button class="btn btn-secondary" id="local-btn">Practise with your own video file</button>
    `;
    document.getElementById('local-btn').addEventListener('click', () => openLocalPage());
    return;
  }

  content.innerHTML = `
    <button class="btn btn-primary" id="toggle-btn">Start Shadow Talk</button>
    <div class="message">
      Click to toggle the Shadow Talk panel on the video page.
      <a href="#" id="local-link">Or practise with your own video file.</a>
    </div>
  `;
  document.getElementById('local-link').addEventListener('click', (e) => {
    e.preventDefault();
    openLocalPage();
  });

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
