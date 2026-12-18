/**
 * content.js — Main content script. Wires transcript, player, speech,
 * recording, scoring, settings and UI together.
 */

(() => {
  // State
  let sentences = [];
  let language = 'en-US';
  let currentIndex = 0;
  let isActive = false;
  // Best score per sentence index for this session (skips count as 0).
  let results = new Map();
  // Which try of the current sentence this is, with "Repeat each sentence" > 1.
  let attempt = 1;
  let attemptFor = -1;
  // Auto-advance to the next sentence after showing the score. Session-only
  // (resets to true each session); toggled from the score screen.
  let autoAdvance = true;
  // What the session is doing: 'idle' | 'playing' (video plays the sentence)
  // | 'listening' (user speaks) | 'score' (result shown).
  let phase = 'idle';
  // Bumped per listen so a late result from an aborted listen is ignored.
  let listenToken = 0;
  let boundVideo = null;
  // The video's speed before the session, restored when it ends.
  let originalRate = null;
  // "Both" plays the original sentence on the video, then the recording.
  // While it does, our own video events are ignored. Bumped to cancel it.
  let previewing = false;
  let previewToken = 0;
  // 'speak' or 'type' (dictation), fixed for the session; and the text typed
  // so far for the current sentence, kept across a Replay.
  let mode = 'speak';
  let typedDraft = '';
  // Saved sentences of this video (bookmark ids), for the ☆ in the header.
  let savedIds = new Set();
  // The video being practised, for history and resume.
  let video = { id: null, title: '', lang: null, total: 0 };

  // Where the video and its transcript come from. On YouTube, the page and
  // its captions; the "Your own video" page (local/) sets window.ShadowSource
  // to a file the learner opened, with its subtitle file.
  const youtubeSource = {
    local: false,
    videoId: () => new URLSearchParams(location.search).get('v'),
    title: () => {
      const h1 = document.querySelector('h1.ytd-watch-metadata, #title h1');
      const text = h1 && h1.textContent.trim();
      return text || document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/, '').trim();
    },
    captionLanguage: () => ShadowTranscript.getCaptionLanguage(),
    transcript: () => ShadowTranscript.getTranscript(),
  };
  const source = window.ShadowSource || youtubeSource;

  /**
   * Initialize: create UI overlay, show start screen.
   */
  async function init() {
    // Prevent double-init
    if (document.getElementById('shadow-talk-overlay')) return;

    ShadowUI.create();
    ShadowSpeech.onModeChange(ShadowUI.setSpeechMode);
    ShadowUI.onSettingChange(onSettingChange);
    await ShadowSettings.load();
    ShadowUI.applyAppearance();
    await showStart();
  }

  /** The start screen, offering to resume if this video was left unfinished. */
  async function showStart() {
    const record = await ShadowHistory.getVideo(currentVideoId());
    const resume = record && !record.completed && record.resumeTime != null && record.resumeIndex > 0
      ? { index: record.resumeIndex, total: record.total, average: ShadowHistory.averageOf(record.scores) }
      : null;
    // A session may have started, or YouTube navigated away and the panel was
    // removed, while history was loading.
    const videoLang = ShadowSpeech.mapLanguage(await source.captionLanguage());
    if (isActive || !document.getElementById('shadow-talk-overlay')) return;
    ShadowUI.renderStart(startShadowing, resume, videoLang, source.local);
  }

  function currentVideoId() {
    return source.videoId();
  }

  function currentVideoTitle() {
    return source.title();
  }

  function onSettingChange(key, value) {
    if (key === 'rate' && isActive) ShadowPlayer.setPlaybackRate(value);
  }

  /**
   * Start the shadowing session.
   * @param {string} [selectedLang] - Language code from the UI selector (e.g. 'en-US')
   */
  async function startShadowing(selectedLang, options = {}) {
    ShadowUI.renderLoading();
    let failed = false;

    try {
      const typing = ShadowSettings.get('mode') === 'type';
      // Set up speech recognition before any other await: downloading an
      // on-device language pack is only allowed right after the user's click.
      // Dictation doesn't use the microphone at all.
      const speechReady = typing ? null : selectedLang
        ? ShadowSpeech.prepare(selectedLang, () => {
            if (!failed) ShadowUI.renderLoading('Downloading the on-device speech pack (one time only)…');
          })
        : null;

      const result = await source.transcript();
      // The learner's own fixes to how this video's captions are split.
      sentences = ShadowTranscript.applyEdits(result.sentences, await ShadowHistory.getEdits(currentVideoId()));
      // YouTube only gives us the video's default transcript. If it isn't in
      // the language the learner picked (English captions on an Arabic
      // video), say so instead of practising the wrong language.
      const sample = sentences.slice(0, 30).map((s) => s.text).join(' ');
      const transcriptLang = ShadowSpeech.transcriptLanguage(sample, ShadowSpeech.mapLanguage(result.language));
      language = selectedLang || transcriptLang || 'en-US';
      if (transcriptLang && !options.anyLanguage && !ShadowSpeech.sameLanguage(language, transcriptLang)) {
        ShadowUI.renderLanguageMismatch(language, transcriptLang, {
          local: source.local,
          onPractise: () => startShadowing(transcriptLang, options),
          onAnyway: () => startShadowing(selectedLang, { ...options, anyLanguage: true }),
          onBack: () => showStart(),
        });
        return;
      }
      if (!typing) {
        ShadowUI.setSpeechMode(await (speechReady && language === selectedLang ? speechReady : ShadowSpeech.prepare(language)));
      }

      video = { id: currentVideoId(), title: currentVideoTitle(), lang: language, total: sentences.length };
      let startIndex = 0;
      if (options.resume) {
        const record = await ShadowHistory.getVideo(video.id);
        if (record && record.resumeTime != null) startIndex = sentenceIndexAt(record.resumeTime);
        if (startIndex >= sentences.length) startIndex = 0;
      }
      savedIds = new Set((await ShadowHistory.listBookmarks())
        .filter((b) => b.videoId === video.id).map((b) => b.id));
      beginSession(startIndex);
    } catch (err) {
      console.error('[ShadowTalk]', err);
      failed = true;
      ShadowUI.renderError(err.message, () => startShadowing(selectedLang, options));
    }
  }

  /** (Re)start practising, from the first sentence or `startIndex`. */
  function beginSession(startIndex = 0) {
    currentIndex = startIndex;
    results = new Map();
    attempt = 1;
    attemptFor = -1;
    isActive = true;
    mode = ShadowSettings.get('mode');
    ShadowUI.setSentenceList(sentences, results, jumpTo, mode === 'type');
    ShadowUI.setBookmarks({
      isSaved: (i) => !!sentences[i] && savedIds.has(ShadowHistory.bookmarkId(video.id, sentences[i])),
      onToggle: async (i) => {
        const sentence = sentences[i];
        if (!sentence || !video.id) return false;
        const saved = await ShadowHistory.toggleBookmark(video, sentence);
        const id = ShadowHistory.bookmarkId(video.id, sentence);
        if (saved) savedIds.add(id); else savedIds.delete(id);
        return saved;
      },
    });
    if (originalRate === null) originalRate = ShadowPlayer.getPlaybackRate();
    playSentence(startIndex);
  }

  /**
   * Play video from current sentence start, pause at sentence end.
   */
  function playSentence(index) {
    if (!isActive || index >= sentences.length) {
      finishSession();
      return;
    }

    cancelPreview();
    bindVideoEvents();
    ShadowPlayer.setPlaybackRate(ShadowSettings.get('rate'));
    ShadowPlayer.seekTo(sentences[index].startTime);
    ShadowPlayer.play();
    followSentence(index);
  }

  /** Jump to a sentence picked from the panel's list and practise it. */
  function jumpTo(index) {
    if (!isActive || index < 0 || index >= sentences.length) return;
    stopListening();
    attemptFor = -1; // a fresh set of tries, even for the same sentence
    ShadowHistory.setResume(video, sentences[index], index);
    playSentence(index);
  }

  /**
   * Make `index` the current sentence and prompt the user when the video
   * reaches its end. Doesn't move the video.
   */
  function followSentence(index) {
    const sentence = sentences[index];
    if (index !== attemptFor) {
      attemptFor = index;
      attempt = 1;
      typedDraft = '';
    }
    currentIndex = index;
    phase = 'playing';
    ShadowUI.renderPlaying(sentence, index, sentences.length, stopShadowing, mode === 'type');
    ShadowPlayer.watchForTime(sentence.endTime, () => {
      promptUser(index);
    });
  }

  /** Index of the sentence playing at `time` (or the next one after a gap). */
  function sentenceIndexAt(time) {
    const i = sentences.findIndex((s) => time < s.endTime);
    return i === -1 ? sentences.length : i;
  }

  /**
   * The user played or seeked the video themselves: drop whatever the panel
   * was doing and follow the sentence at the video's current position.
   */
  function syncToVideo() {
    stopListening();
    const index = sentenceIndexAt(ShadowPlayer.getCurrentTime());
    if (index >= sentences.length) {
      finishSession();
      return;
    }
    followSentence(index);
    ShadowUI.setPaused(ShadowPlayer.isPaused());
  }

  function onVideoPause() {
    if (phase === 'playing') ShadowUI.setPaused(true);
  }

  function onVideoPlay() {
    if (previewing) return;
    if (phase === 'playing') {
      ShadowUI.setPaused(false);
    } else if (phase === 'listening' || phase === 'score') {
      syncToVideo();
    }
  }

  function onVideoSeeked() {
    if (phase === 'idle' || previewing) return;
    const t = ShadowPlayer.getCurrentTime();
    const current = sentences[currentIndex];
    // Our own seek to the sentence start lands here too.
    if (phase === 'playing' && t >= current.startTime - 0.5 && t < current.endTime) return;
    syncToVideo();
  }

  function bindVideoEvents() {
    const video = ShadowPlayer.getVideo();
    if (!video || video === boundVideo) return;
    unbindVideoEvents();
    video.addEventListener('pause', onVideoPause);
    video.addEventListener('play', onVideoPlay);
    video.addEventListener('seeked', onVideoSeeked);
    boundVideo = video;
  }

  function unbindVideoEvents() {
    if (!boundVideo) return;
    boundVideo.removeEventListener('pause', onVideoPause);
    boundVideo.removeEventListener('play', onVideoPlay);
    boundVideo.removeEventListener('seeked', onVideoSeeked);
    boundVideo = null;
  }

  /** Stop listening and recording, dropping the attempt in progress. */
  function stopListening() {
    ShadowSpeech.abort();
    ShadowRecorder.discard();
  }

  /**
   * Video has paused at sentence end. Now prompt user to speak.
   */
  function promptUser(index) {
    if (!isActive) return;

    cancelPreview();
    phase = 'listening';
    const token = ++listenToken;
    if (mode === 'type') {
      promptTyping(index, token);
      return;
    }
    const isCurrentListen = () => isActive && token === listenToken && phase === 'listening';
    const sentence = sentences[index];
    const pause = ShadowSettings.pausePreset();

    ShadowUI.renderListening(sentence, index, sentences.length, {
      onStop: stopShadowing,
      onDone: () => ShadowSpeech.stop(),
      onReplay: () => replaySentence(index),
      onSkip: () => skipSentence(index),
    }, attempt, ShadowSettings.get('repeat'));

    // Record the attempt alongside recognition so the learner can hear it.
    ShadowRecorder.start();

    // Start listening with live preview callback
    ShadowSpeech.listen(language, pause.listenMs, pause.silenceMs, (liveText) => {
      // Update the UI with what the user is saying in real-time
      const liveEl = document.querySelector('.st-live-text');
      if (liveEl) liveEl.textContent = liveText;
    })
      .catch((err) => {
        console.error('[ShadowTalk] Speech error:', err);
        return { transcript: '' };
      })
      .then(async (result) => {
        if (!isCurrentListen()) return;
        const canPlayback = await ShadowRecorder.stop();
        if (!isCurrentListen()) return;
        showScore(index, result.transcript, canPlayback);
      });
  }

  /** Dictation: wait for the learner to type the sentence, then score it. */
  function promptTyping(index, token) {
    ShadowUI.renderTyping(index, sentences.length, {
      onStop: stopShadowing,
      onSubmit: (text) => {
        if (!isActive || token !== listenToken || phase !== 'listening') return;
        typedDraft = '';
        showScore(index, text, false);
      },
      onDraft: (text) => { typedDraft = text; },
      onReplay: () => replaySentence(index),
      onSkip: () => skipSentence(index),
    }, attempt, ShadowSettings.get('repeat'), typedDraft);
  }

  /**
   * Show the scoring result.
   */
  function showScore(index, userTranscript, canPlayback) {
    if (!isActive) return;

    phase = 'score';
    const sentence = sentences[index];
    const result = ShadowScoring.score(sentence.text, userTranscript);
    const firstInSession = !results.has(index);
    const best = Math.max(result.score, results.get(index) || 0);
    results.set(index, best);
    ShadowHistory.recordScore(video, sentence, result.score, firstInSession, ShadowSettings.get('goal'));
    // Silence (no transcript) would mark every word missed; don't count it.
    if (userTranscript && userTranscript.trim()) ShadowHistory.recordWords(language, result.words);

    ShadowUI.renderScore(result, sentence, index, sentences.length, {
      onStop: stopShadowing,
      onReplay: () => replaySentence(index),
      onRetry: () => retrySentence(index),
      // The auto-advance timer can fire after the session moved on.
      onContinue: () => {
        if (phase === 'score' && currentIndex === index) continueAfterScore(index);
      },
      onToggleAuto: (enabled) => { autoAdvance = enabled; },
      onPlayMine: () => playMine(),
      onCompare: () => compareWithOriginal(index),
      onSayWord: (word) => sayWord(word),
      onMerge: () => mergeWithNext(index),
      onSplit: (word) => splitSentence(index, word),
    }, autoAdvance, {
      attempt,
      repeat: ShadowSettings.get('repeat'),
      best,
      canPlayback,
      typed: mode === 'type',
      delayFactor: ShadowSettings.pausePreset().countdownFactor,
    });
  }

  /** After a score: another try of the same sentence, or the next sentence. */
  function continueAfterScore(index) {
    if (attempt < ShadowSettings.get('repeat')) {
      attempt++;
      stopListening();
      playSentence(index);
    } else {
      nextSentence(index);
    }
  }

  /** Play back the learner's latest attempt. */
  function playMine() {
    if (phase !== 'score') return;
    cancelPreview();
    ShadowRecorder.play();
  }

  /** Play the original sentence on the video, then the learner's attempt. */
  async function compareWithOriginal(index) {
    if (phase !== 'score') return;
    cancelPreview();
    const token = previewToken;
    const sentence = sentences[index];

    previewing = true;
    ShadowPlayer.setPlaybackRate(ShadowSettings.get('rate'));
    ShadowPlayer.seekTo(sentence.startTime);
    ShadowPlayer.play();
    await new Promise((resolve) => ShadowPlayer.watchForTime(sentence.endTime, resolve));
    if (token !== previewToken) return;
    previewing = false;

    await new Promise((resolve) => setTimeout(resolve, 300));
    if (token !== previewToken || phase !== 'score') return;
    ShadowRecorder.play();
  }

  /**
   * Fix how the captions were split, save the fix for this video, and
   * practise the fixed sentence. `remap` moves the scores of later sentences
   * to their new positions (null drops a score: the sentence changed).
   */
  function applyFix(op, index, remap) {
    if (!isActive) return;
    stopListening();
    cancelPreview();
    ShadowHistory.addEdit(video.id, op);
    sentences = ShadowTranscript.applyEdits(sentences, [op]);
    const old = [...results];
    results.clear();
    for (const [k, v] of old) {
      const nk = remap(k);
      if (nk != null) results.set(nk, v);
    }
    video.total = sentences.length;
    ShadowUI.setSentenceList(sentences, results, jumpTo, mode === 'type');
    attemptFor = -1;
    playSentence(index);
  }

  function mergeWithNext(index) {
    if (index + 1 >= sentences.length) return;
    applyFix({ type: 'merge', at: ShadowHistory.sentenceKey(sentences[index]) }, index,
      (k) => (k < index ? k : k <= index + 1 ? null : k - 1));
  }

  function splitSentence(index, word) {
    applyFix({ type: 'split', at: ShadowHistory.sentenceKey(sentences[index]), word }, index,
      (k) => (k < index ? k : k === index ? null : k + 1));
  }

  /** Say one word of the sentence aloud, in the session's language. */
  function sayWord(word) {
    if (phase !== 'score') return;
    cancelPreview();
    ShadowPronounce.say(word, language);
  }

  /** Stop any "You"/"Both" playback or spoken word in progress. */
  function cancelPreview() {
    previewToken++;
    ShadowPronounce.stop();
    ShadowRecorder.stopPlayback();
    if (previewing) {
      previewing = false;
      ShadowPlayer.stopWatching();
      ShadowPlayer.pause();
    }
  }

  /**
   * Replay the current sentence (seek back and play again).
   */
  function replaySentence(index) {
    stopListening();
    playSentence(index);
  }

  /**
   * Retry speaking the same sentence (don't replay video). The best score
   * for the sentence is kept.
   */
  function retrySentence(index) {
    promptUser(index);
  }

  /**
   * Skip to next sentence.
   */
  function skipSentence(index) {
    stopListening();
    if (!results.has(index)) results.set(index, 0); // count a skip as 0
    nextSentence(index);
  }

  /**
   * Move to the next sentence.
   */
  function nextSentence(index) {
    stopListening();
    const next = index + 1;
    // Next time, pick up at the sentence after this one (or mark it done).
    ShadowHistory.setResume(video, sentences[next] || null, next);
    if (next >= sentences.length) {
      finishSession();
    } else {
      playSentence(next);
    }
  }

  /** Leave the session: stop listening, release the video and its speed. */
  function endSession() {
    isActive = false;
    phase = 'idle';
    ShadowUI.clearSentenceList();
    cancelPreview();
    unbindVideoEvents();
    ShadowPlayer.stopWatching();
    stopListening();
    ShadowPlayer.pause();
    if (originalRate !== null) {
      ShadowPlayer.setPlaybackRate(originalRate);
      originalRate = null;
    }
  }

  /**
   * End the shadowing session — show summary.
   */
  async function finishSession() {
    endSession();
    const goal = await ShadowHistory.goalStatus(ShadowSettings.get('goal'));

    const scores = [...results.values()];
    const avg =
      scores.length > 0
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : 0;

    ShadowUI.renderComplete(
      { averageScore: avg, totalSentences: scores.length, ofSentences: sentences.length, goal },
      () => beginSession(0),
      () => {
        ShadowUI.hide();
      }
    );
  }

  /**
   * Stop shadowing entirely.
   */
  function stopShadowing() {
    endSession();
    showStart();
  }

  /**
   * Listen for messages from popup or background.
   */
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'toggle') {
      const overlay = document.getElementById('shadow-talk-overlay');
      if (overlay && !overlay.classList.contains('st-hidden')) {
        ShadowUI.hide();
        if (isActive) stopShadowing();
      } else {
        init();
        ShadowUI.show();
      }
      sendResponse({ ok: true });
    }

    if (msg.action === 'getState') {
      sendResponse({
        isActive,
        hasOverlay: !!document.getElementById('shadow-talk-overlay'),
      });
    }
  });

  if (source.local) {
    // The "Your own video" page: (re)start whenever a new video and its
    // subtitles are opened there.
    window.ShadowApp = {
      async open() {
        if (isActive) endSession();
        ShadowPlayer.destroy();
        if (document.getElementById('shadow-talk-overlay')) {
          ShadowUI.show();
          await showStart();
        } else {
          await init();
        }
      },
      show() {
        ShadowUI.show();
      },
      close() {
        if (isActive) endSession();
        ShadowUI.hide();
      },
    };
    return;
  }

  // Handle YouTube SPA navigation — re-init when the URL changes
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      // Clean up old session
      if (isActive) stopShadowing();
      ShadowUI.destroy();
      ShadowPlayer.destroy();
      // Re-init after a short delay (wait for new page to load)
      setTimeout(() => {
        if (location.href.includes('youtube.com/watch')) {
          init();
        }
      }, 1500);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial load
  if (location.href.includes('youtube.com/watch')) {
    // Wait for video element to be available
    const waitForVideo = setInterval(() => {
      if (document.querySelector('video')) {
        clearInterval(waitForVideo);
        init();
      }
    }, 500);

    // Safety: stop waiting after 10 seconds
    setTimeout(() => clearInterval(waitForVideo), 10000);
  }
})();
