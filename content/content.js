/**
 * content.js — Main content script. Wires transcript, player, speech, scoring, and UI together.
 */

(() => {
  // State
  let sentences = [];
  let language = 'en-US';
  let currentIndex = 0;
  let isActive = false;
  let scores = [];
  // Auto-advance to the next sentence after showing the score. Session-only
  // (resets to true each session); toggled from the score screen.
  let autoAdvance = true;
  // What the session is doing: 'idle' | 'playing' (video plays the sentence)
  // | 'listening' (user speaks) | 'score' (result shown).
  let phase = 'idle';
  // Bumped per listen so a late result from an aborted listen is ignored.
  let listenToken = 0;
  let boundVideo = null;

  /**
   * Initialize: create UI overlay, show start screen.
   */
  function init() {
    // Prevent double-init
    if (document.getElementById('shadow-talk-overlay')) return;

    ShadowUI.create();
    ShadowSpeech.onModeChange(ShadowUI.setSpeechMode);
    ShadowUI.renderStart(startShadowing);
  }

  /**
   * Start the shadowing session.
   * @param {string} [selectedLang] - Language code from the UI selector (e.g. 'en-US')
   */
  async function startShadowing(selectedLang) {
    ShadowUI.renderLoading();
    let failed = false;

    try {
      // Set up speech recognition before any other await: downloading an
      // on-device language pack is only allowed right after the user's click.
      const speechReady = selectedLang
        ? ShadowSpeech.prepare(selectedLang, () => {
            if (!failed) ShadowUI.renderLoading('Downloading the on-device speech pack (one time only)…');
          })
        : null;

      const result = await ShadowTranscript.getTranscript();
      sentences = result.sentences;
      // Use user-selected language for speech recognition, fall back to transcript language
      language = selectedLang || ShadowSpeech.mapLanguage(result.language);
      ShadowUI.setSpeechMode(await (speechReady || ShadowSpeech.prepare(language)));
      currentIndex = 0;
      scores = [];
      isActive = true;

      playSentence(currentIndex);
    } catch (err) {
      console.error('[ShadowTalk]', err);
      failed = true;
      ShadowUI.renderError(err.message, () => startShadowing(selectedLang));
    }
  }

  /**
   * Play video from current sentence start, pause at sentence end.
   */
  function playSentence(index) {
    if (!isActive || index >= sentences.length) {
      finishSession();
      return;
    }

    bindVideoEvents();
    ShadowPlayer.seekTo(sentences[index].startTime);
    ShadowPlayer.play();
    followSentence(index);
  }

  /**
   * Make `index` the current sentence and prompt the user when the video
   * reaches its end. Doesn't move the video.
   */
  function followSentence(index) {
    const sentence = sentences[index];
    currentIndex = index;
    phase = 'playing';
    ShadowUI.renderPlaying(sentence, index, sentences.length, stopShadowing);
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
    ShadowSpeech.abort();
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
    if (phase === 'playing') {
      ShadowUI.setPaused(false);
    } else if (phase === 'listening' || phase === 'score') {
      syncToVideo();
    }
  }

  function onVideoSeeked() {
    if (phase === 'idle') return;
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

  /**
   * Video has paused at sentence end. Now prompt user to speak.
   */
  function promptUser(index) {
    if (!isActive) return;

    phase = 'listening';
    const token = ++listenToken;
    const isCurrentListen = () => isActive && token === listenToken && phase === 'listening';
    const sentence = sentences[index];

    ShadowUI.renderListening(sentence, index, sentences.length, {
      onStop: stopShadowing,
      onDone: () => ShadowSpeech.stop(),
      onReplay: () => replaySentence(index),
      onSkip: () => skipSentence(index),
    });

    // Start listening with live preview callback
    ShadowSpeech.listen(language, 20000, 2000, (liveText) => {
      // Update the UI with what the user is saying in real-time
      const liveEl = document.querySelector('.st-live-text');
      if (liveEl) liveEl.textContent = liveText;
    })
      .then((result) => {
        if (!isCurrentListen()) return;
        showScore(index, result.transcript);
      })
      .catch((err) => {
        console.error('[ShadowTalk] Speech error:', err);
        if (!isCurrentListen()) return;
        showScore(index, '');
      });
  }

  /**
   * Show the scoring result.
   */
  function showScore(index, userTranscript) {
    if (!isActive) return;

    phase = 'score';
    const sentence = sentences[index];
    const result = ShadowScoring.score(sentence.text, userTranscript);

    scores.push(result.score);

    ShadowUI.renderScore(result, sentence, index, sentences.length, {
      onStop: stopShadowing,
      onReplay: () => replaySentence(index),
      onRetry: () => retrySentence(index),
      // The auto-advance timer can fire after the session moved on.
      onContinue: () => {
        if (phase === 'score' && currentIndex === index) nextSentence(index);
      },
      onToggleAuto: (enabled) => { autoAdvance = enabled; },
    }, autoAdvance);
  }

  /**
   * Replay the current sentence (seek back and play again).
   */
  function replaySentence(index) {
    ShadowSpeech.abort();
    playSentence(index);
  }

  /**
   * Retry speaking the same sentence (don't replay video).
   */
  function retrySentence(index) {
    // Remove last score since we're retrying
    if (scores.length > 0) scores.pop();
    promptUser(index);
  }

  /**
   * Skip to next sentence.
   */
  function skipSentence(index) {
    ShadowSpeech.abort();
    scores.push(0); // count skip as 0
    nextSentence(index);
  }

  /**
   * Move to the next sentence.
   */
  function nextSentence(index) {
    ShadowSpeech.abort();
    const next = index + 1;
    if (next >= sentences.length) {
      finishSession();
    } else {
      playSentence(next);
    }
  }

  /**
   * End the shadowing session — show summary.
   */
  function finishSession() {
    isActive = false;
    phase = 'idle';
    unbindVideoEvents();
    ShadowPlayer.stopWatching();
    ShadowSpeech.abort();
    ShadowPlayer.pause();

    const avg =
      scores.length > 0
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : 0;

    ShadowUI.renderComplete(
      { averageScore: avg, totalSentences: scores.length },
      () => {
        currentIndex = 0;
        scores = [];
        isActive = true;
        playSentence(0);
      },
      () => {
        ShadowUI.hide();
      }
    );
  }

  /**
   * Stop shadowing entirely.
   */
  function stopShadowing() {
    isActive = false;
    phase = 'idle';
    unbindVideoEvents();
    ShadowPlayer.stopWatching();
    ShadowSpeech.abort();
    ShadowPlayer.pause();
    ShadowUI.renderStart(startShadowing);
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
