/**
 * ui.js — Overlay panel rendering for Shadow Talk.
 */

const ShadowUI = (() => {
  const CLOSE_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
  const MIC_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>';

  let overlay = null;
  // Dragged position, kept for the session so it survives re-renders and
  // SPA re-inits. Null until the user first drags the panel.
  let savedPos = null;
  let savedSize = null;
  let dragState = null;
  // 'local' | 'cloud' — where speech recognition runs, shown on the "your turn" screen.
  let speechMode = 'cloud';
  // Called with (key, value) when the learner changes a setting in the panel.
  let settingListener = null;
  let shortcutsBound = false;

  const PLAY_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

  // Keyboard shortcuts: each one clicks the panel button with that action, so
  // a key always does exactly what its button does. Keys YouTube uses
  // (k, j, l, m, f, t, c, i, arrows…) are avoided; Space is taken over only
  // while the panel offers Done/Continue.
  const SHORTCUTS = {
    ' ': ['done', 'continue'],
    r: ['replay'],
    a: ['retry'],
    s: ['skip'],
    p: ['play-mine'],
    b: ['compare'],
    escape: ['stop'],
  };

  /**
   * Create the overlay element and inject it into the page.
   */
  function create() {
    if (overlay && document.contains(overlay)) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'shadow-talk-overlay';
    overlay.classList.add('st-hidden');
    document.body.appendChild(overlay);
    _initDrag();
    _initResize();
    _initSettingClicks();
    _initShortcuts();
    _applySavedPos();
    return overlay;
  }

  // ---- Settings controls ----

  function onSettingChange(fn) {
    settingListener = fn;
  }

  /** Change a setting from the panel or a shortcut: save, update every control, notify. */
  function changeSetting(key, value) {
    if (!ShadowSettings.set(key, value)) return;
    if (overlay) {
      overlay.querySelectorAll(`[data-setting="${key}"]`).forEach((btn) => {
        btn.setAttribute('aria-checked', String(btn.dataset.value === String(value)));
      });
    }
    if (settingListener) settingListener(key, value);
  }

  function _initSettingClicks() {
    overlay.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-setting]');
      if (!btn || !overlay.contains(btn)) return;
      const key = btn.dataset.setting;
      const raw = btn.dataset.value;
      changeSetting(key, key === 'rate' || key === 'repeat' ? Number(raw) : raw);
    });
  }

  /** A row of radio-style buttons for one setting. `options` is [[value, text], …]. */
  function _renderSegmented(key, options, label, compact = false) {
    const current = String(ShadowSettings.get(key));
    const title = key === 'rate' ? ' title="Speed — slower [  faster ]"' : '';
    return `
      <div class="st-seg${compact ? ' st-seg-compact' : ''}" role="radiogroup" aria-label="${label}"${title}>
        ${options.map(([value, text]) => `
          <button type="button" role="radio" data-setting="${key}" data-value="${value}"
            aria-checked="${String(value) === current}">${text}</button>`).join('')}
      </div>`;
  }

  function _rateOptions() {
    return ShadowSettings.RATES.map((r) => [r, `${r}×`]);
  }

  function _stepRate(direction) {
    const rates = ShadowSettings.RATES;
    const i = rates.indexOf(ShadowSettings.get('rate'));
    const next = rates[Math.max(0, Math.min(rates.length - 1, i + direction))];
    if (next !== undefined && next !== ShadowSettings.get('rate')) changeSetting('rate', next);
  }

  /** Header for the in-session screens: progress count, speed switch, stop. */
  function _sessionHeader(sentenceIndex, totalSentences) {
    return `
      <div class="st-header">
        <span class="st-header-title">Shadow Talk</span>
        <span class="st-header-info">${sentenceIndex + 1} / ${totalSentences}</span>
        ${_renderSegmented('rate', _rateOptions(), 'Playback speed', true)}
        <button class="st-close-btn" data-action="stop" aria-label="Stop (Esc)" title="Stop (Esc)">${CLOSE_ICON}</button>
      </div>`;
  }

  /** One line of shortcut hints: [[key, text], …]. */
  function _renderHints(hints) {
    return `<div class="st-hints">${hints.map(([key, text]) =>
      `<span><kbd>${key}</kbd> ${text}</span>`).join('')}</div>`;
  }

  // ---- Keyboard shortcuts ----

  function _initShortcuts() {
    if (shortcutsBound) return;
    shortcutsBound = true;
    // Capture phase on window runs before YouTube's own key handlers, so a key
    // we use doesn't also pause the video or toggle anything.
    window.addEventListener('keydown', _onKeyDown, true);
  }

  function _isTyping(e) {
    const el = (e.composedPath && e.composedPath()[0]) || e.target;
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function _onKeyDown(e) {
    if (!overlay || !document.contains(overlay) || overlay.classList.contains('st-hidden')) return;
    // Only during a session: the session screens have a Stop button.
    if (!overlay.querySelector('[data-action="stop"]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || _isTyping(e)) return;

    const key = e.key === ' ' ? ' ' : e.key.toLowerCase();

    if (key === '[' || key === ']') {
      e.preventDefault();
      e.stopImmediatePropagation();
      _stepRate(key === '[' ? -1 : 1);
      return;
    }

    // Esc also leaves fullscreen; don't stop the session for that.
    if (key === 'escape' && document.fullscreenElement) return;

    const actions = SHORTCUTS[key];
    if (!actions) return;
    const btn = actions
      .map((action) => overlay.querySelector(`[data-action="${action}"]`))
      .find((b) => b && !b.disabled);
    if (!btn) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    btn.click();
  }

  /**
   * Switch from bottom/right anchoring to left/top so the panel can be
   * dragged freely and resized from its bottom-right corner.
   */
  function _pinTopLeft() {
    const rect = overlay.getBoundingClientRect();
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.right = 'auto';
    overlay.style.bottom = 'auto';
    return rect;
  }

  /**
   * Make the panel draggable by its header. Uses event delegation on the
   * overlay so it keeps working after each innerHTML re-render.
   */
  function _initDrag() {
    overlay.addEventListener('mousedown', (e) => {
      const header = e.target.closest('.st-header');
      if (!header || !overlay.contains(header)) return;
      if (e.target.closest('button')) return; // let close/stop buttons work

      e.preventDefault();
      const rect = _pinTopLeft();
      dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };

      document.addEventListener('mousemove', _onDragMove);
      document.addEventListener('mouseup', _onDragEnd);
    });
  }

  /**
   * The native CSS resize grip only targets the overlay itself (children
   * cover the rest of it), so a mousedown there means a resize is starting.
   */
  function _initResize() {
    overlay.addEventListener('mousedown', (e) => {
      if (e.target !== overlay) return;
      _pinTopLeft();
      overlay.style.maxHeight = 'calc(100vh - 20px)';
      overlay.style.maxWidth = 'calc(100vw - 20px)';
    });
    new ResizeObserver(() => {
      if (overlay && overlay.style.height) {
        savedSize = { width: overlay.style.width, height: overlay.style.height };
        savedPos = { left: parseFloat(overlay.style.left), top: parseFloat(overlay.style.top) };
      }
    }).observe(overlay);
  }

  function _onDragMove(e) {
    if (!dragState) return;
    const w = overlay.offsetWidth;
    const h = overlay.offsetHeight;
    let left = Math.max(0, Math.min(e.clientX - dragState.dx, window.innerWidth - w));
    let top = Math.max(0, Math.min(e.clientY - dragState.dy, window.innerHeight - h));
    overlay.style.left = left + 'px';
    overlay.style.top = top + 'px';
    savedPos = { left, top };
  }

  function _onDragEnd() {
    dragState = null;
    document.removeEventListener('mousemove', _onDragMove);
    document.removeEventListener('mouseup', _onDragEnd);
  }

  function _applySavedPos() {
    if (!overlay) return;
    if (savedSize) {
      overlay.style.width = savedSize.width;
      overlay.style.height = savedSize.height;
      overlay.style.maxHeight = 'calc(100vh - 20px)';
      overlay.style.maxWidth = 'calc(100vw - 20px)';
    }
    if (!savedPos) return;
    overlay.style.left = savedPos.left + 'px';
    overlay.style.top = savedPos.top + 'px';
    overlay.style.right = 'auto';
    overlay.style.bottom = 'auto';
  }

  /**
   * Show the overlay.
   */
  function show() {
    if (!overlay) create();
    overlay.classList.remove('st-hidden');
  }

  /**
   * Hide the overlay.
   */
  function hide() {
    if (overlay) overlay.classList.add('st-hidden');
  }

  /**
   * Remove the overlay from the DOM entirely.
   */
  function destroy() {
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    overlay = null;
  }

  /**
   * Render the start screen (before shadowing begins).
   */
  /**
   * `resume`: { index, total, average } when this video was left unfinished,
   * to offer "Resume" next to "Start over".
   */
  function renderStart(onStart, resume = null) {
    show();
    const resumeCard = resume ? `
          <div class="st-sentence st-resume">
            <div class="st-label">Welcome back</div>
            <div>You stopped at sentence ${resume.index + 1}${resume.total ? ` of ${resume.total}` : ''}${
              resume.average != null ? ` · average ${resume.average}%` : ''}.</div>
          </div>` : '';
    const startButtons = resume ? `
          <div class="st-buttons">
            <button class="st-btn st-btn-secondary" data-action="start">Start over</button>
            <button class="st-btn st-btn-primary" data-action="resume">Resume</button>
          </div>` : `
          <button class="st-btn st-btn-primary st-btn-block" data-action="start">
            Start Shadowing
          </button>`;
    overlay.innerHTML = `
      <div class="st-header">
        <span class="st-header-title">Shadow Talk</span>
        <button class="st-close-btn" data-action="close" aria-label="Close">${CLOSE_ICON}</button>
      </div>
      <div class="st-body">
        <div class="st-start">
          <div class="st-start-text">
            Practice speaking by shadowing this video sentence by sentence.
          </div>${resumeCard}
          <div class="st-field">
            <label class="st-label" for="st-lang-select">Language</label>
            <select id="st-lang-select" class="st-select">
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="es-ES">Spanish</option>
              <option value="fr-FR">French</option>
              <option value="de-DE">German</option>
              <option value="it-IT">Italian</option>
              <option value="pt-BR">Portuguese (BR)</option>
              <option value="pt-PT">Portuguese (PT)</option>
              <option value="nl-NL">Dutch</option>
              <option value="ru-RU">Russian</option>
              <option value="ja-JP">Japanese</option>
              <option value="ko-KR">Korean</option>
              <option value="zh-CN">Chinese (Simplified)</option>
              <option value="zh-TW">Chinese (Traditional)</option>
              <option value="ar-SA">Arabic</option>
              <option value="hi-IN">Hindi</option>
              <option value="tr-TR">Turkish</option>
              <option value="pl-PL">Polish</option>
              <option value="sv-SE">Swedish</option>
              <option value="fa-IR">Persian (Farsi)</option>
            </select>
          </div>
          <div class="st-setting-row">
            <span class="st-label">Speed</span>
            ${_renderSegmented('rate', _rateOptions(), 'Playback speed')}
          </div>
          <div class="st-setting-row">
            <span class="st-label">Repeat each sentence</span>
            ${_renderSegmented('repeat', ShadowSettings.REPEATS.map((n) => [n, `${n}×`]), 'Repeat each sentence')}
          </div>
          <div class="st-setting-row">
            <span class="st-label">Pause length</span>
            ${_renderSegmented('pause', [['short', 'Short'], ['normal', 'Normal'], ['long', 'Long']], 'Pause length')}
          </div>
          ${startButtons}
        </div>
      </div>
    `;

    const select = overlay.querySelector('#st-lang-select');
    const savedLang = ShadowSettings.get('lang');
    if (savedLang && select.querySelector(`option[value="${savedLang}"]`)) select.value = savedLang;

    overlay.querySelector('[data-action="start"]').onclick = () => {
      ShadowSettings.set('lang', select.value);
      onStart(select.value);
    };
    if (resume) {
      overlay.querySelector('[data-action="resume"]').onclick = () => {
        ShadowSettings.set('lang', select.value);
        onStart(select.value, { resume: true });
      };
    }
    overlay.querySelector('[data-action="close"]').onclick = () => hide();
  }

  /**
   * Render loading state.
   */
  function renderLoading(message = 'Loading transcript…') {
    show();
    overlay.innerHTML = `
      <div class="st-header">
        <span class="st-header-title">Shadow Talk</span>
        <button class="st-close-btn" data-action="close" aria-label="Close">${CLOSE_ICON}</button>
      </div>
      <div class="st-body">
        <div class="st-status">
          <span class="st-status-dot st-playing"></span>
          ${_escapeHtml(message)}
        </div>
      </div>
    `;
    overlay.querySelector('[data-action="close"]').onclick = () => hide();
  }

  /**
   * Render error state.
   */
  function renderError(message, onRetry) {
    show();
    overlay.innerHTML = `
      <div class="st-header">
        <span class="st-header-title">Shadow Talk</span>
        <button class="st-close-btn" data-action="close" aria-label="Close">${CLOSE_ICON}</button>
      </div>
      <div class="st-body">
        <div class="st-error">${_escapeHtml(message)}</div>
        <div class="st-buttons">
          <button class="st-btn st-btn-secondary" data-action="close-panel">Close</button>
          ${onRetry ? '<button class="st-btn st-btn-primary" data-action="retry">Retry</button>' : ''}
        </div>
      </div>
    `;

    overlay.querySelector('[data-action="close"]').onclick = () => hide();
    overlay.querySelector('[data-action="close-panel"]').onclick = () => hide();
    if (onRetry) {
      overlay.querySelector('[data-action="retry"]').onclick = onRetry;
    }
  }

  /**
   * Render the "playing" state — video is playing, waiting for sentence end.
   */
  function renderPlaying(sentence, sentenceIndex, totalSentences, onStop) {
    show();
    overlay.innerHTML = `
      ${_sessionHeader(sentenceIndex, totalSentences)}
      <div class="st-body">
        ${_renderProgress(sentenceIndex, totalSentences)}
        <div class="st-status">
          <span class="st-status-dot st-playing"></span>
          Listening to sentence…
        </div>
        <div class="st-sentence">
          <div class="st-label">Upcoming</div>
          <div class="st-sentence-text">${_escapeHtml(sentence.text)}</div>
        </div>
      </div>
    `;

    overlay.querySelector('[data-action="stop"]').onclick = onStop;
  }

  /**
   * Reflect the video's play/pause state on the playing screen.
   */
  function setPaused(paused) {
    const status = overlay && overlay.querySelector('.st-status');
    if (!status) return;
    status.innerHTML = paused
      ? '<span class="st-status-dot"></span>Paused — play the video to continue'
      : '<span class="st-status-dot st-playing"></span>Listening to sentence…';
  }

  /**
   * Render the "your turn" state — video paused, waiting for user to speak.
   */
  function renderListening(sentence, sentenceIndex, totalSentences, callbacks, attempt = 1, repeat = 1) {
    show();
    const tryText = repeat > 1 ? ` · try ${attempt} of ${repeat}` : '';
    overlay.innerHTML = `
      ${_sessionHeader(sentenceIndex, totalSentences)}
      <div class="st-body">
        ${_renderProgress(sentenceIndex, totalSentences)}
        <div class="st-sentence">
          <div class="st-label">Repeat this sentence${tryText}</div>
          <div class="st-sentence-text">${_escapeHtml(sentence.text)}</div>
        </div>
        <div class="st-mic">
          <span class="st-mic-icon">${MIC_ICON}</span>
          Listening… speak now
        </div>
        ${_renderSpeechNotice()}
        <div class="st-sentence">
          <div class="st-label">You're saying</div>
          <div class="st-sentence-text st-live-text">…</div>
        </div>
      </div>
      <div class="st-footer">
        <div class="st-buttons">
          <button class="st-btn st-btn-primary" data-action="done" title="Done (Space)">Done</button>
          <button class="st-btn st-btn-secondary" data-action="replay" title="Replay (R)">Replay</button>
          <button class="st-btn st-btn-secondary" data-action="skip" title="Skip (S)">Skip</button>
        </div>
        ${_renderHints([['Space', 'done'], ['R', 'replay'], ['S', 'skip'], ['[ ]', 'speed']])}
      </div>
    `;

    overlay.querySelector('[data-action="stop"]').onclick = callbacks.onStop;
    overlay.querySelector('[data-action="done"]').onclick = callbacks.onDone;
    overlay.querySelector('[data-action="replay"]').onclick = callbacks.onReplay;
    overlay.querySelector('[data-action="skip"]').onclick = callbacks.onSkip;
  }

  /**
   * Auto-advance delay (ms), scaled to the score: a good rep moves on quickly,
   * a poor rep gives the learner time to read the word-diff.
   */
  function _autoAdvanceDelay(score, factor = 1) {
    const base = score >= 80 ? 2000 : score >= 50 ? 3000 : 4500;
    return Math.round(base * factor);
  }

  /**
   * Render the score result after user speaks.
   *
   * When `autoAdvance` is enabled, a visible countdown bar drains over a
   * score-scaled delay and then fires `onContinue`. Replay/Retry, toggling
   * auto-advance off, or hovering the panel cancels the countdown so the
   * learner can study at their own pace. `Continue` always advances now.
   */
  /**
   * `info`: { attempt, repeat, best, canPlayback, delayFactor }. With repeats,
   * Continue becomes "Again" until the last try; `best` is the best score so
   * far for this sentence.
   */
  function renderScore(result, sentence, sentenceIndex, totalSentences, callbacks, autoAdvance, info = {}) {
    const { attempt = 1, repeat = 1, best = result.score, canPlayback = false, delayFactor = 1 } = info;
    const moreTries = attempt < repeat;
    const continueText = moreTries ? `Again (${attempt + 1}/${repeat})` : 'Continue';
    const bestText = attempt > 1 ? ` · best ${best}%` : '';
    const scoreClass =
      result.score >= 80 ? 'st-score-great' :
      result.score >= 50 ? 'st-score-good' : 'st-score-poor';

    const scoreLabel =
      result.score >= 80 ? 'Great job!' :
      result.score >= 50 ? 'Good effort!' : 'Try again!';

    show();
    overlay.innerHTML = `
      ${_sessionHeader(sentenceIndex, totalSentences)}
      <div class="st-body">
        ${_renderProgress(sentenceIndex + 1, totalSentences)}
        <div class="st-score">
          <div class="st-score-number ${scoreClass}">${result.score}%</div>
          <div class="st-score-label">${scoreLabel} (${result.matchedCount}/${result.totalCount} words)${bestText}</div>
        </div>
        <div class="st-sentence">
          <div class="st-label">Original</div>
          <div class="st-sentence-text">${_renderWordDiff(result.words)}</div>
        </div>
        <div class="st-sentence">
          <div class="st-label-row">
            <span class="st-label">You said</span>
            ${canPlayback ? `
              <span class="st-mini-actions">
                <button type="button" class="st-mini-btn" data-action="play-mine" title="Hear yourself (P)">${PLAY_ICON}You</button>
                <button type="button" class="st-mini-btn" data-action="compare" title="Original, then you (B)">${PLAY_ICON}Both</button>
              </span>` : ''}
          </div>
          <div class="st-sentence-text">${_renderUserWords(result.userWords)}</div>
        </div>
      </div>
      <div class="st-footer">
        <div class="st-countdown ${autoAdvance ? '' : 'st-hidden'}">
          <div class="st-countdown-fill"></div>
        </div>
        <div class="st-buttons">
          <button class="st-btn st-btn-secondary" data-action="replay" title="Replay (R)">Replay</button>
          <button class="st-btn st-btn-secondary" data-action="retry" title="Retry (A)">Retry</button>
          <button class="st-btn st-btn-primary" data-action="continue" title="${continueText} (Space)">${continueText}</button>
        </div>
        <div class="st-footer-row">
          <label class="st-auto-toggle">
            <input type="checkbox" data-action="toggle-auto" ${autoAdvance ? 'checked' : ''}>
            <span>Auto-continue</span>
          </label>
          ${_renderHints(canPlayback
            ? [['Space', moreTries ? 'again' : 'next'], ['A', 'retry'], ['P', 'hear you']]
            : [['Space', moreTries ? 'again' : 'next'], ['A', 'retry'], ['R', 'replay']])}
        </div>
      </div>
    `;

    // --- Countdown / auto-advance wiring ---
    let timerId = null;
    let cancelled = false;

    const cancelAuto = () => {
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      cancelled = true;
      const fill = overlay.querySelector('.st-countdown-fill');
      if (fill) {
        // Freeze the bar where it is.
        const w = getComputedStyle(fill).width;
        fill.style.transition = 'none';
        fill.style.width = w;
      }
      const bar = overlay.querySelector('.st-countdown');
      if (bar) bar.classList.add('st-hidden');
    };

    const startAuto = () => {
      cancelled = false;
      const delay = _autoAdvanceDelay(result.score, delayFactor);
      const bar = overlay.querySelector('.st-countdown');
      const fill = overlay.querySelector('.st-countdown-fill');
      if (bar) bar.classList.remove('st-hidden');
      if (fill) {
        fill.style.transition = 'none';
        fill.style.width = '100%';
        // Next frame: animate to 0 over the delay.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            fill.style.transition = `width ${delay}ms linear`;
            fill.style.width = '0%';
          });
        });
      }
      timerId = setTimeout(() => {
        if (!cancelled) callbacks.onContinue();
      }, delay);
    };

    overlay.querySelector('[data-action="stop"]').onclick = () => {
      cancelAuto();
      callbacks.onStop();
    };
    overlay.querySelector('[data-action="replay"]').onclick = () => {
      cancelAuto();
      callbacks.onReplay();
    };
    overlay.querySelector('[data-action="retry"]').onclick = () => {
      cancelAuto();
      callbacks.onRetry();
    };
    overlay.querySelector('[data-action="continue"]').onclick = () => {
      cancelAuto();
      callbacks.onContinue();
    };
    if (canPlayback) {
      overlay.querySelector('[data-action="play-mine"]').onclick = () => {
        cancelAuto();
        callbacks.onPlayMine();
      };
      overlay.querySelector('[data-action="compare"]').onclick = () => {
        cancelAuto();
        callbacks.onCompare();
      };
    }

    const toggle = overlay.querySelector('[data-action="toggle-auto"]');
    toggle.onchange = () => {
      if (callbacks.onToggleAuto) callbacks.onToggleAuto(toggle.checked);
      if (toggle.checked) {
        startAuto();
      } else {
        cancelAuto();
      }
    };

    // Hovering the panel means the learner wants to study — pause the countdown.
    overlay.addEventListener('mouseenter', cancelAuto, { once: true });

    if (autoAdvance) startAuto();
  }

  /**
   * Render completion screen.
   */
  function renderComplete(stats, onRestart, onClose) {
    show();
    overlay.innerHTML = `
      <div class="st-header">
        <span class="st-header-title">Shadow Talk</span>
        <button class="st-close-btn" data-action="close" aria-label="Close">${CLOSE_ICON}</button>
      </div>
      <div class="st-body">
        <div class="st-score">
          <div class="st-score-number st-score-great">${stats.averageScore}%</div>
          <div class="st-score-label">Average Score — ${stats.totalSentences} sentences completed</div>
        </div>
        <div class="st-buttons">
          <button class="st-btn st-btn-secondary" data-action="close-panel">Close</button>
          <button class="st-btn st-btn-primary" data-action="restart">Restart</button>
        </div>
      </div>
    `;

    overlay.querySelector('[data-action="close"]').onclick = onClose || (() => hide());
    overlay.querySelector('[data-action="close-panel"]').onclick = onClose || (() => hide());
    overlay.querySelector('[data-action="restart"]').onclick = onRestart;
  }

  // ---- Private helpers ----

  /** Where the user's voice is processed, so the privacy claim is visible. */
  function setSpeechMode(mode) {
    speechMode = mode;
    const notice = overlay && overlay.querySelector('.st-speech-notice');
    if (notice) notice.outerHTML = _renderSpeechNotice();
  }

  function _renderSpeechNotice() {
    return speechMode === 'local'
      ? '<div class="st-speech-notice">On-device recognition — your voice stays on this computer</div>'
      : '<div class="st-speech-notice st-speech-cloud">Online recognition — Chrome sends your voice to Google\'s speech service</div>';
  }

  function _renderProgress(current, total) {
    const pct = total > 0 ? Math.round((current / total) * 100) : 0;
    return `
      <div class="st-progress">
        <div class="st-progress-bar">
          <div class="st-progress-fill" style="width: ${pct}%"></div>
        </div>
        <span class="st-progress-text">${pct}%</span>
      </div>
    `;
  }

  function _renderWordDiff(words) {
    return words
      .map((w) => `<span class="st-word-${w.status}">${_escapeHtml(w.word)}</span>`)
      .join(' ');
  }

  function _renderUserWords(words) {
    if (!words || words.length === 0) return '<span class="st-word-missed">(no speech detected)</span>';
    return words
      .map((w) => `<span class="st-word-${w.status}">${_escapeHtml(w.word)}</span>`)
      .join(' ');
  }

  function _escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  return {
    create,
    show,
    hide,
    destroy,
    renderStart,
    renderLoading,
    setSpeechMode,
    onSettingChange,
    changeSetting,
    renderError,
    renderPlaying,
    setPaused,
    renderListening,
    renderScore,
    renderComplete,
  };
})();
