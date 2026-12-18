/**
 * transcript.js — Get YouTube transcripts via the page-bridge.
 *
 * The page-bridge.js runs in MAIN world (page context) and has access to
 * YouTube's JS objects + session cookies. This content script communicates
 * with it via CustomEvents.
 */

const ShadowTranscript = (() => {

  /**
   * Send a request to the page-bridge and wait for response.
   */
  function bridgeRequest(action, args = {}) {
    return new Promise((resolve, reject) => {
      const requestId = 'req_' + Math.random().toString(36).slice(2);

      const handler = (e) => {
        if (e.detail.requestId !== requestId) return;
        window.removeEventListener('shadowtalk-response', handler);

        if (e.detail.error) {
          reject(new Error(e.detail.error));
        } else {
          resolve(e.detail.result);
        }
      };

      window.addEventListener('shadowtalk-response', handler);

      window.dispatchEvent(new CustomEvent('shadowtalk-request', {
        detail: { requestId, action, args },
      }));

      // Timeout after 15s
      setTimeout(() => {
        window.removeEventListener('shadowtalk-response', handler);
        reject(new Error('Bridge request timed out.'));
      }, 15000);
    });
  }

  /**
   * The language of the current video's captions (a YouTube code such as
   * 'ar' or 'en-GB'), or null if it can't be told within `timeoutMs`.
   */
  async function getCaptionLanguage(timeoutMs = 1000) {
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs));
    try {
      return await Promise.race([bridgeRequest('getCaptionLanguage'), timeout]);
    } catch {
      return null;
    }
  }

  /**
   * Main entry: get transcript for the current video.
   */
  async function getTranscript(preferredLang) {
    console.log('[ShadowTalk] Requesting transcript via page bridge...');

    const data = await bridgeRequest('getTranscript', { preferredLang });

    console.log('[ShadowTalk] Bridge returned:', JSON.stringify(data).substring(0, 300));

    let segments;

    // If bridge returned pre-parsed segments (InnerTube API path)
    if (data.segments && data.segments.length > 0) {
      segments = data.segments;
      console.log(`[ShadowTalk] Got ${segments.length} pre-parsed segments from InnerTube`);
    }
    // If bridge returned raw text (timedtext fallback path)
    else if (data.rawText && data.rawText.trim().length > 0) {
      if (data.fmt === 'json3') {
        segments = _parseJson3(data.rawText);
      } else {
        segments = _parseXml(data.rawText);
      }
      console.log(`[ShadowTalk] Parsed ${segments.length} segments from rawText (fmt=${data.fmt})`);
    }
    else {
      throw new Error('Transcript response was empty.');
    }

    const sentences = mergeIntoSentences(segments);
    console.log(`[ShadowTalk] Merged into ${sentences.length} sentences`);

    if (sentences.length === 0) {
      throw new Error('Transcript is empty — no sentences found.');
    }

    return {
      sentences,
      language: data.language,
      trackName: data.trackName,
      availableTracks: data.allTracks,
    };
  }

  /** Parse json3 format */
  function _parseJson3(rawText) {
    const data = JSON.parse(rawText);
    const events = data.events || [];
    const segments = [];
    for (const event of events) {
      if (!event.segs) continue;
      const text = event.segs.map((s) => s.utf8 || '').join('').trim();
      if (!text || text === '\n') continue;
      segments.push({
        text,
        start: (event.tStartMs || 0) / 1000,
        duration: (event.dDurationMs || 0) / 1000,
      });
    }
    return segments;
  }

  /** Parse XML-based formats (srv3/srv1) */
  function _parseXml(rawText) {
    const segments = [];

    // Try <p t="ms" d="ms"> (srv3)
    let regex = /<p\s[^>]*?t="(\d+)"[^>]*?d="(\d+)"[^>]*?>([\s\S]*?)<\/p>/g;
    let match;
    while ((match = regex.exec(rawText)) !== null) {
      const text = _decode(match[3].replace(/<[^>]+>/g, '')).trim();
      if (!text) continue;
      segments.push({
        text,
        start: parseInt(match[1], 10) / 1000,
        duration: parseInt(match[2], 10) / 1000,
      });
    }

    // Fallback: <text start="" dur=""> (srv1)
    if (segments.length === 0) {
      regex = /<text\s+start="([^"]*)"(?:\s+dur="([^"]*)")?[^>]*>([\s\S]*?)<\/text>/g;
      while ((match = regex.exec(rawText)) !== null) {
        const text = _decode(match[3].replace(/<[^>]+>/g, '')).trim();
        if (!text) continue;
        segments.push({
          text,
          start: parseFloat(match[1] || '0'),
          duration: parseFloat(match[2] || '0'),
        });
      }
    }

    return segments;
  }

  function _decode(str) {
    return str
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
  }

  /**
   * Merge raw caption segments into sentences.
   *
   * Captions rarely line up with sentences — a single segment can hold the end
   * of one sentence and the start of the next ("...stand mixer. Then,"). So we
   * flatten everything into timed words (each word gets a timestamp
   * interpolated across its segment's span) and then break on sentence-ending
   * punctuation wherever it occurs — mid-segment included.
   */
  /**
   * Remove sound cues nobody should repeat: "[Music]", "[Applause]",
   * "(Laughter)", "(Applause)", "♪". Bracketed text always goes; parentheses
   * only when short (≤ 3 words), so a real spoken aside survives.
   */
  function stripCues(text) {
    return text
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\(\s*([^()]*?)\s*\)/g, (m, inner) => (inner.split(/\s+/).filter(Boolean).length <= 3 ? ' ' : m))
      .replace(/[♪♫]+/g, ' ');
  }

  function mergeIntoSentences(segments) {
    if (segments.length === 0) return [];

    // 1) Flatten segments into a stream of timed words.
    const words = [];
    for (const seg of segments) {
      const segWords = stripCues(seg.text).trim().split(/\s+/).filter(Boolean);
      if (segWords.length === 0) continue;
      const span = Math.max(0, seg.duration || 0);
      for (let j = 0; j < segWords.length; j++) {
        // Spread words evenly across the segment's time span.
        const t = seg.start + (span * j) / segWords.length;
        words.push({ word: segWords[j], time: t });
      }
    }
    if (words.length === 0) return [];

    // Also the question mark of Arabic and Persian (؟), the Urdu full stop (۔),
    // the Hindi danda (।) and the Chinese/Japanese 。！？.
    const sentenceEnder = /[.!?؟۔।。！？]["')\]»”’」』]?$/u;
    const GAP_THRESHOLD = 0.8;
    const MAX_WORDS = 15;      // chunk size for unpunctuated transcripts
    const HARD_CAP = 40;       // safety cap so a missed period can't run away

    // Decide whether this transcript is genuinely punctuated by RATIO, not by
    // "any". Auto-generated transcripts have ~0% sentence-enders; a stray period
    // (e.g. "24.7", "645.") must not flip the whole thing into punctuation mode.
    const enderCount = words.filter((w) => sentenceEnder.test(w.word)).length;
    const hasPunctuation = enderCount >= words.length / 30;

    // 2) Walk the words, flushing a sentence at each boundary.
    const sentences = [];
    let buf = [];
    let bufStart = words[0].time;

    const flush = (endTime) => {
      if (buf.length === 0) return;
      const text = buf.map((w) => w.word).join(' ').trim();
      if (text) sentences.push({ text, startTime: bufStart, endTime });
      buf = [];
    };

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (buf.length === 0) bufStart = w.time;
      buf.push(w);

      const next = words[i + 1];
      // A sentence ends right where the next one begins (or +2s for the last).
      const endTime = next ? next.time : w.time + 2;

      let shouldBreak = false;
      if (hasPunctuation) {
        shouldBreak = sentenceEnder.test(w.word) || buf.length >= HARD_CAP;
      } else {
        if (next && next.time - w.time >= GAP_THRESHOLD) shouldBreak = true;
        if (buf.length >= MAX_WORDS) shouldBreak = true;
      }
      if (i === words.length - 1) shouldBreak = true;

      if (shouldBreak) flush(endTime);
    }

    return sentences;
  }

  /**
   * Apply the learner's sentence fixes, in the order they were made. Each op
   * names its sentence by start time in tenths of a second (`at`):
   *   { type: 'merge', at }        join that sentence with the next one
   *   { type: 'split', at, word }  start a new sentence at word `word`
   * A split's time is estimated from the word's position in the sentence.
   * Ops that no longer match (captions changed) are skipped.
   */
  function applyEdits(sentences, ops) {
    let list = sentences.slice();
    const keyOf = (s) => String(Math.round(s.startTime * 10));
    for (const op of ops || []) {
      const i = list.findIndex((s) => keyOf(s) === String(op.at));
      if (i === -1) continue;
      const s = list[i];
      if (op.type === 'merge' && i + 1 < list.length) {
        const next = list[i + 1];
        list.splice(i, 2, { text: `${s.text} ${next.text}`, startTime: s.startTime, endTime: next.endTime });
      } else if (op.type === 'split') {
        const words = s.text.split(/\s+/).filter(Boolean);
        if (!(op.word > 0 && op.word < words.length)) continue;
        const t = s.startTime + ((s.endTime - s.startTime) * op.word) / words.length;
        list.splice(i, 1,
          { text: words.slice(0, op.word).join(' '), startTime: s.startTime, endTime: t },
          { text: words.slice(op.word).join(' '), startTime: t, endTime: s.endTime });
      }
    }
    return list;
  }

  /**
   * Parse a subtitle file (SubRip .srt or WebVTT .vtt) into caption segments
   * ({ text, start, duration } in seconds), in time order. Formatting tags,
   * speaker tags, dialogue dashes and VTT notes/styles are dropped. Rolling
   * captions (each cue repeating the previous cue's last line, as in YouTube
   * auto-captions saved as VTT) keep only the new lines.
   */
  function parseSubtitles(text) {
    const time = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
    const seconds = (m) => (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000;
    const clean = (line) => _decode(line
      .replace(/<[^>]*>/g, '')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lrm;|&rlm;|[\u200e\u200f]/g, ''))
      .replace(/^\s*[-–—]\s*/, '')
      .trim();

    const blocks = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/);
    const cues = [];
    for (const block of blocks) {
      const lines = block.split('\n');
      const at = lines.findIndex((l) => l.includes('-->'));
      if (at === -1) continue; // header, NOTE, STYLE, or junk
      const [from, to] = lines[at].split('-->');
      const a = time.exec(from);
      const b = time.exec(to);
      if (!a || !b) continue;
      const start = seconds(a);
      const end = seconds(b);
      cues.push({ start, end: Math.max(start, end), lines: lines.slice(at + 1).map(clean).filter(Boolean) });
    }
    cues.sort((x, y) => x.start - y.start);

    const segments = [];
    let prevLast = null;
    for (const cue of cues) {
      const lines = cue.lines.slice();
      if (lines.length && lines[0] === prevLast) lines.shift();
      if (!lines.length) continue;
      prevLast = lines[lines.length - 1];
      segments.push({ text: lines.join(' '), start: cue.start, duration: cue.end - cue.start });
    }
    return segments;
  }

  return { getTranscript, getCaptionLanguage, mergeIntoSentences, stripCues, applyEdits, parseSubtitles };
})();
