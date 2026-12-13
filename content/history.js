/**
 * history.js — Practice history, saved in chrome.storage.local on this
 * device only. Used by the content script (save progress, offer resume) and
 * by the popup (recent videos, overall average).
 *
 * Stored under "history":
 *   videos: { [videoId]: {
 *     id, title, lang,
 *     total,          sentences in the video when last practised
 *     scores,         { [sentenceKey]: best score } — spoken attempts only
 *     resumeTime,     start time (s) of the next sentence to practise, or null
 *     resumeIndex,    its index, for display ("sentence 12 of 82")
 *     completed,      reached the end of the video
 *     updatedAt }     ms timestamp
 *   days: { 'YYYY-MM-DD': sentences practised that day }
 *   met: { 'YYYY-MM-DD': true }  days the daily goal was reached (streak)
 *   words: { ['lang|word']: {
 *     word, lang,
 *     count,          times missed or nearly missed, minus times said right
 *                     since; the word is dropped when it reaches 0
 *     updatedAt } }
 */

const ShadowHistory = (() => {
  const STORAGE_KEY = 'history';
  const MAX_VIDEOS = 100;
  const MAX_DAYS = 400;
  const MAX_WORDS = 500;

  // Short function words that get missed all the time and aren't worth
  // practising on their own (English only; other languages keep every word).
  const EN_SKIP = new Set(('a an the and or but of to in on at for by with from as is am are was were be been ' +
    'it its i you he she we they me him her us them my your his our their this that these those ' +
    'do does did not no so if then than there here').split(' '));

  // Writes are read-modify-write; chain them so quick successive updates
  // (score, then resume point) don't overwrite each other.
  let queue = Promise.resolve();

  async function read() {
    try {
      const h = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
      return {
        videos: (h && typeof h.videos === 'object' && h.videos) || {},
        days: (h && typeof h.days === 'object' && h.days) || {},
        met: (h && typeof h.met === 'object' && h.met) || {},
        words: (h && typeof h.words === 'object' && h.words) || {},
      };
    } catch (err) {
      // Extension context invalidated (content script outlived an update).
      console.warn('[ShadowTalk] Could not read history:', err);
      return { videos: {}, days: {}, met: {}, words: {} };
    }
  }

  function update(fn) {
    queue = queue.then(async () => {
      const h = await read();
      fn(h);
      prune(h);
      try {
        await chrome.storage.local.set({ [STORAGE_KEY]: h });
      } catch (err) {
        console.warn('[ShadowTalk] Could not save history:', err);
      }
    }).catch(() => {});
    return queue;
  }

  function prune(h) {
    const ids = Object.keys(h.videos);
    if (ids.length > MAX_VIDEOS) {
      ids.sort((a, b) => (h.videos[b].updatedAt || 0) - (h.videos[a].updatedAt || 0))
        .slice(MAX_VIDEOS)
        .forEach((id) => delete h.videos[id]);
    }
    const days = Object.keys(h.days);
    if (days.length > MAX_DAYS) {
      days.sort().slice(0, days.length - MAX_DAYS).forEach((d) => delete h.days[d]);
    }
    const met = Object.keys(h.met);
    if (met.length > MAX_DAYS) {
      met.sort().slice(0, met.length - MAX_DAYS).forEach((d) => delete h.met[d]);
    }
    const words = Object.keys(h.words);
    if (words.length > MAX_WORDS) {
      words.sort((a, b) => (h.words[a].count - h.words[b].count) ||
        ((h.words[a].updatedAt || 0) - (h.words[b].updatedAt || 0)))
        .slice(0, words.length - MAX_WORDS)
        .forEach((k) => delete h.words[k]);
    }
  }

  /** Local calendar date, 'YYYY-MM-DD'. */
  function dayKey(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /** Stable key for a sentence: its start time in tenths of a second. */
  function sentenceKey(sentence) {
    return String(Math.round(sentence.startTime * 10));
  }

  function touchVideo(h, video) {
    const v = h.videos[video.id] || {
      id: video.id, title: '', lang: null, total: 0, scores: {},
      resumeTime: null, resumeIndex: 0, completed: false, updatedAt: 0,
    };
    if (video.title) v.title = video.title;
    if (video.lang) v.lang = video.lang;
    if (video.total) v.total = video.total;
    v.updatedAt = Date.now();
    h.videos[video.id] = v;
    return v;
  }

  /**
   * Save an attempt's score. `firstInSession` counts the sentence towards
   * today's total (once per sentence per session); reaching `goal` that day
   * marks it for the streak.
   * video: { id, title, lang, total }
   */
  function recordScore(video, sentence, score, firstInSession, goal) {
    if (!video.id) return Promise.resolve();
    return update((h) => {
      const v = touchVideo(h, video);
      const key = sentenceKey(sentence);
      v.scores[key] = Math.max(score, v.scores[key] || 0);
      if (firstInSession) {
        const d = dayKey();
        h.days[d] = (h.days[d] || 0) + 1;
        if (goal && h.days[d] >= goal) h.met[d] = true;
      }
    });
  }

  function worthTracking(word, lang) {
    if (!word || word.length < 2 || /^\d+$/.test(word)) return false;
    if ((lang || '').toLowerCase().startsWith('en') && EN_SKIP.has(word)) return false;
    return true;
  }

  /**
   * Count the words of a scored attempt: missed or close words go up by one,
   * words already on the list that were said right go down by one.
   * `words`: ShadowScoring's result.words, [{ word, status }].
   */
  function recordWords(lang, words) {
    if (!words || !words.length) return Promise.resolve();
    return update((h) => {
      const now = Date.now();
      const seen = new Set();
      for (const { word, status } of words) {
        if (!worthTracking(word, lang) || seen.has(word)) continue;
        seen.add(word);
        const key = `${lang || ''}|${word}`;
        const entry = h.words[key];
        if (status === 'missed' || status === 'close') {
          h.words[key] = { word, lang: lang || null, count: (entry ? entry.count : 0) + 1, updatedAt: now };
        } else if (entry) {
          entry.count -= 1;
          entry.updatedAt = now;
          if (entry.count <= 0) delete h.words[key];
        }
      }
    });
  }

  /** Where to pick up next time: the sentence at `index`, or done if null. */
  function setResume(video, sentence, index) {
    if (!video.id) return Promise.resolve();
    return update((h) => {
      const v = touchVideo(h, video);
      if (sentence) {
        v.resumeTime = sentence.startTime;
        v.resumeIndex = index;
        v.completed = false;
      } else {
        v.resumeTime = null;
        v.resumeIndex = 0;
        v.completed = true;
      }
    });
  }

  async function getVideo(id) {
    if (!id) return null;
    await queue;
    return (await read()).videos[id] || null;
  }

  function averageOf(scores) {
    const values = Object.values(scores || {});
    return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
  }

  /** The calendar day before `key` ('YYYY-MM-DD'), local time. */
  function previousDay(key) {
    const [y, m, d] = key.split('-').map(Number);
    // Noon, so a daylight-saving change can't land on the wrong day.
    return dayKey(new Date(y, m - 1, d - 1, 12));
  }

  /**
   * Today's count against the goal, and the streak: consecutive days the goal
   * was met, ending today, or yesterday while today's goal isn't met yet (the
   * streak isn't lost until the day is over). A day counts as met if it was
   * marked when it happened or its count reaches the current goal.
   */
  function goalOf(h, goal) {
    const isMet = (d) => !!h.met[d] || (h.days[d] || 0) >= goal;
    const today = dayKey();
    let d = isMet(today) ? today : previousDay(today);
    let streak = 0;
    while (isMet(d)) {
      streak++;
      d = previousDay(d);
    }
    return { today: h.days[today] || 0, goal, metToday: isMet(today), streak };
  }

  async function goalStatus(goal) {
    await queue;
    return goalOf(await read(), goal);
  }

  /** Everything the popup shows. */
  async function summary(recentCount = 5, wordCount = 12, goal = 20) {
    await queue;
    const h = await read();
    const videos = Object.values(h.videos);
    const allScores = videos.flatMap((v) => Object.values(v.scores || {}));
    return {
      sentences: allScores.length,
      average: allScores.length ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null,
      today: h.days[dayKey()] || 0,
      days: h.days,
      goal: goalOf(h, goal),
      missedWords: Object.values(h.words)
        .sort((a, b) => (b.count - a.count) || ((b.updatedAt || 0) - (a.updatedAt || 0)))
        .slice(0, wordCount)
        .map(({ word, lang, count }) => ({ word, lang, count })),
      recent: videos
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        .slice(0, recentCount)
        .map((v) => ({
          id: v.id,
          title: v.title,
          practised: Object.keys(v.scores || {}).length,
          total: v.total,
          average: averageOf(v.scores),
          resumeTime: v.completed ? null : v.resumeTime,
          completed: !!v.completed,
          updatedAt: v.updatedAt,
        })),
    };
  }

  function clear() {
    return update((h) => {
      h.videos = {};
      h.days = {};
      h.met = {};
      h.words = {};
    });
  }

  // ---- Sentence fixes (Day 12), kept apart from history so Clear history
  // doesn't undo them: { edits: { [videoId]: { ops: [...], updatedAt } } }.

  const MAX_EDITED_VIDEOS = 200;
  let editQueue = Promise.resolve();

  async function getEdits(videoId) {
    if (!videoId) return [];
    await editQueue;
    try {
      const all = (await chrome.storage.local.get('edits')).edits || {};
      return (all[videoId] && all[videoId].ops) || [];
    } catch (err) {
      return [];
    }
  }

  function addEdit(videoId, op) {
    if (!videoId) return Promise.resolve();
    editQueue = editQueue.then(async () => {
      try {
        const all = (await chrome.storage.local.get('edits')).edits || {};
        const entry = all[videoId] || { ops: [] };
        entry.ops.push(op);
        entry.updatedAt = Date.now();
        all[videoId] = entry;
        const ids = Object.keys(all);
        if (ids.length > MAX_EDITED_VIDEOS) {
          ids.sort((a, b) => (all[b].updatedAt || 0) - (all[a].updatedAt || 0))
            .slice(MAX_EDITED_VIDEOS).forEach((id) => delete all[id]);
        }
        await chrome.storage.local.set({ edits: all });
      } catch (err) {
        console.warn('[ShadowTalk] Could not save sentence fix:', err);
      }
    }).catch(() => {});
    return editQueue;
  }

  function clearEdits(videoId) {
    editQueue = editQueue.then(async () => {
      try {
        const all = (await chrome.storage.local.get('edits')).edits || {};
        delete all[videoId];
        await chrome.storage.local.set({ edits: all });
      } catch (err) { /* ignore */ }
    }).catch(() => {});
    return editQueue;
  }

  // ---- Saved sentences (Day 13): { bookmarks: [ { id, videoId, title, text,
  // start, end, lang, savedAt } ] }, newest first.

  const MAX_BOOKMARKS = 1000;
  let bookmarkQueue = Promise.resolve();

  async function listBookmarks() {
    await bookmarkQueue;
    try {
      const list = (await chrome.storage.local.get('bookmarks')).bookmarks;
      return Array.isArray(list) ? list : [];
    } catch (err) {
      return [];
    }
  }

  function bookmarkId(videoId, sentence) {
    return `${videoId}|${sentenceKey(sentence)}`;
  }

  function changeBookmarks(fn) {
    bookmarkQueue = bookmarkQueue.then(async () => {
      try {
        const raw = (await chrome.storage.local.get('bookmarks')).bookmarks;
        const list = fn(Array.isArray(raw) ? raw : []);
        await chrome.storage.local.set({ bookmarks: list.slice(0, MAX_BOOKMARKS) });
      } catch (err) {
        console.warn('[ShadowTalk] Could not save bookmarks:', err);
      }
    }).catch(() => {});
    return bookmarkQueue;
  }

  /** Save or unsave a sentence. Resolves to true when it's now saved. */
  async function toggleBookmark(video, sentence) {
    const id = bookmarkId(video.id, sentence);
    let saved = false;
    await changeBookmarks((list) => {
      if (list.some((b) => b.id === id)) return list.filter((b) => b.id !== id);
      saved = true;
      return [{
        id, videoId: video.id, title: video.title || '', text: sentence.text,
        start: sentence.startTime, end: sentence.endTime, lang: video.lang || null, savedAt: Date.now(),
      }, ...list];
    });
    return saved;
  }

  function removeBookmark(id) {
    return changeBookmarks((list) => list.filter((b) => b.id !== id));
  }

  return {
    recordScore, recordWords, setResume, getVideo, summary, goalStatus, clear, averageOf, dayKey, sentenceKey,
    getEdits, addEdit, clearEdits,
    listBookmarks, bookmarkId, toggleBookmark, removeBookmark,
  };
})();
