/**
 * site.js — Animates the demo panel on the landing page through one shadowing
 * loop: the sentence plays, the user repeats it, the score appears.
 * With reduced motion, it just shows the score screen.
 */

(() => {
  const body = document.getElementById('demo-body');
  const scrub = document.getElementById('demo-scrub');
  const play = document.getElementById('demo-play');
  const caption = document.getElementById('demo-caption');
  if (!body) return;

  const SENTENCE = 'The best way to learn a language is to speak it every day.';
  const SAID = ['the', 'best', 'way', 'to', 'learn', 'a', 'language', 'is', 'to', 'speak', 'it', 'everyday'];
  // [word, class] as the real word diff renders them.
  const DIFF = [
    ['The', 'correct'], ['best', 'correct'], ['way', 'correct'], ['to', 'correct'],
    ['learn', 'correct'], ['a', 'correct'], ['language', 'correct'], ['is', 'correct'],
    ['to', 'correct'], ['speak', 'correct'], ['it', 'correct'], ['every', 'close'], ['day.', 'missed'],
  ];

  const progress = (pct) => `
    <div class="st-progress">
      <div class="st-progress-bar"><div class="st-progress-fill" style="width:${pct}%"></div></div>
      <span class="st-progress-text">${pct}%</span>
    </div>`;

  const playing = () => `
    ${progress(7)}
    <div class="st-status"><span class="st-status-dot st-playing"></span>Listening to sentence…</div>
    <div class="st-sentence">
      <div class="st-label">Upcoming</div>
      <div class="st-sentence-text">${SENTENCE}</div>
    </div>`;

  const listening = (heard) => `
    ${progress(7)}
    <div class="st-sentence">
      <div class="st-label">Repeat this sentence</div>
      <div class="st-sentence-text">${SENTENCE}</div>
    </div>
    <div class="st-mic">
      <span class="st-mic-icon"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg></span>
      Listening… speak now
    </div>
    <div class="st-sentence">
      <div class="st-label">You're saying</div>
      <div class="st-sentence-text st-live-text">${heard || '…'}</div>
    </div>`;

  const score = () => `
    ${progress(9)}
    <div class="st-score">
      <div class="st-score-number st-score-great">92%</div>
      <div class="st-score-label">Great job! (12/13 words)</div>
    </div>
    <div class="st-sentence">
      <div class="st-label">Original</div>
      <div class="st-sentence-text">${DIFF.map(([w, c]) => `<span class="st-word-${c}">${w}</span>`).join(' ')}</div>
    </div>
    <div class="st-buttons">
      <button class="st-btn st-btn-secondary" tabindex="-1">Replay</button>
      <button class="st-btn st-btn-secondary" tabindex="-1">Retry</button>
      <button class="st-btn st-btn-primary" tabindex="-1">Continue</button>
    </div>`;

  const setVideo = (isPlaying, pct) => {
    play.classList.toggle('is-playing', isPlaying);
    caption.classList.toggle('is-hidden', !isPlaying);
    scrub.style.width = `${pct}%`;
  };

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setVideo(false, 6);
    body.innerHTML = score();
    return;
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function loop() {
    for (;;) {
      setVideo(true, 4);
      body.innerHTML = playing();
      await wait(50);
      scrub.style.width = '6%';
      await wait(2800);

      setVideo(false, 6);
      body.innerHTML = listening('');
      await wait(900);
      for (let i = 1; i <= SAID.length; i++) {
        body.querySelector('.st-live-text').textContent = SAID.slice(0, i).join(' ');
        await wait(220);
      }
      await wait(900);

      body.innerHTML = score();
      await wait(4200);
    }
  }

  loop();
})();
