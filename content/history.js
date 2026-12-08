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
 *   days: { 'YYYY-MM-DD': sentences practised that day }  (for streaks)
 */

const ShadowHistory = (() => {
  const STORAGE_KEY = 'history';
  const MAX_VIDEOS = 100;
  const MAX_DAYS = 400;

  // Writes are read-modify-write; chain them so quick successive updates
  // (score, then resume point) don't overwrite each other.
  let queue = Promise.resolve();

  async function read() {
    try {
      const h = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
      return {
        videos: (h && typeof h.videos === 'object' && h.videos) || {},
        days: (h && typeof h.days === 'object' && h.days) || {},
      };
    } catch (err) {
      // Extension context invalidated (content script outlived an update).
      console.warn('[ShadowTalk] Could not read history:', err);
      return { videos: {}, days: {} };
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
   * Save a spoken attempt's score. `firstInSession` counts the sentence
   * towards today's total (once per sentence per session).
   * video: { id, title, lang, total }
   */
  function recordScore(video, sentence, score, firstInSession) {
    if (!video.id) return Promise.resolve();
    return update((h) => {
      const v = touchVideo(h, video);
      const key = sentenceKey(sentence);
      v.scores[key] = Math.max(score, v.scores[key] || 0);
      if (firstInSession) {
        const d = dayKey();
        h.days[d] = (h.days[d] || 0) + 1;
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

  /** Everything the popup shows. */
  async function summary(recentCount = 5) {
    await queue;
    const h = await read();
    const videos = Object.values(h.videos);
    const allScores = videos.flatMap((v) => Object.values(v.scores || {}));
    return {
      sentences: allScores.length,
      average: allScores.length ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null,
      today: h.days[dayKey()] || 0,
      days: h.days,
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
    });
  }

  return { recordScore, setResume, getVideo, summary, clear, averageOf, dayKey };
})();
