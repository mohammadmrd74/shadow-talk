/**
 * local.js — "Your own video": practise a video or audio file from the
 * learner's computer with its subtitle file (.srt or .vtt). The files are
 * read in the page and never leave it.
 *
 * Loaded before content/content.js: it sets window.ShadowSource, which
 * content.js uses instead of YouTube's page and captions.
 */

(() => {
  // The opened video and its subtitles, as content.js sees them.
  const current = { id: null, title: '', language: null, sentences: [] };

  window.ShadowSource = {
    local: true,
    videoId: () => current.id,
    title: () => current.title,
    captionLanguage: async () => current.language,
    transcript: async () => {
      if (!current.sentences.length) throw new Error('Open a video and its subtitle file first.');
      return { sentences: current.sentences, language: current.language };
    },
  };

  const $ = (id) => document.getElementById(id);
  const videoEl = $('video');
  let videoFile = null;
  let subsFile = null;
  let subsBytes = null;
  let videoUrl = null;

  // The panel's dark colours follow the page (YouTube marks dark mode on <html>).
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => document.documentElement.toggleAttribute('dark', dark.matches);
  applyTheme();
  dark.addEventListener('change', applyTheme);

  // From the popup's history: say which file to open to carry on.
  const wanted = new URLSearchParams(location.search).get('file');
  if (wanted) {
    $('video-name').textContent = `Choose ${wanted} to continue`;
  }

  const SUBTITLE = /\.(srt|vtt)$/i;

  function pickVideo(file) {
    videoFile = file;
    $('video-name').textContent = file.name;
  }

  async function pickSubs(file) {
    subsFile = file;
    subsBytes = new Uint8Array(await file.arrayBuffer());
    $('subs-name').textContent = file.name;
  }

  $('video-input').addEventListener('change', (e) => {
    if (e.target.files[0]) pickVideo(e.target.files[0]);
    tryOpen();
  });

  $('subs-input').addEventListener('change', async (e) => {
    if (e.target.files[0]) await pickSubs(e.target.files[0]);
    tryOpen();
  });

  const drop = $('drop');
  for (const type of ['dragenter', 'dragover']) {
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.add('over');
    });
  }
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    for (const file of e.dataTransfer.files) {
      if (SUBTITLE.test(file.name)) await pickSubs(file);
      else pickVideo(file);
    }
    tryOpen();
  });
  // A file dropped anywhere else would make Chrome navigate away to it.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  /**
   * A language code in the subtitle file's name, such as "movie.ar.srt" or
   * "talk.pt-BR.vtt", or null.
   */
  function languageFromName(name) {
    const m = /\.([a-z]{2})(?:[-_]([a-z]{2}))?\.(srt|vtt)$/i.exec(name);
    if (!m) return null;
    const code = m[2] ? `${m[1].toLowerCase()}-${m[2].toUpperCase()}` : m[1].toLowerCase();
    try {
      const names = new Intl.DisplayNames(['en'], { type: 'language' });
      return names.of(m[1].toLowerCase()) !== m[1].toLowerCase() ? code : null;
    } catch {
      return null;
    }
  }

  const LEGACY_ENCODING = {
    ar: 'windows-1256', fa: 'windows-1256', ur: 'windows-1256',
    ru: 'windows-1251', uk: 'windows-1251', bg: 'windows-1251', sr: 'windows-1251', mk: 'windows-1251', be: 'windows-1251',
    el: 'windows-1253', tr: 'windows-1254', az: 'windows-1254', he: 'windows-1255', iw: 'windows-1255',
    pl: 'windows-1250', cs: 'windows-1250', sk: 'windows-1250', hu: 'windows-1250', ro: 'windows-1250',
    hr: 'windows-1250', sl: 'windows-1250', th: 'windows-874', ja: 'shift_jis', ko: 'euc-kr', zh: 'gb18030',
  };

  /** Best guess at an old (not UTF-8) subtitle file's encoding. */
  function guessEncoding(lang) {
    const candidates = [lang, ...(navigator.languages || [])].filter(Boolean);
    for (const code of candidates) {
      if (/^zh-(TW|HK|Hant)/i.test(code)) return 'big5';
      const enc = LEGACY_ENCODING[code.split('-')[0].toLowerCase()];
      if (enc) return enc;
    }
    return 'windows-1252';
  }

  /**
   * The subtitle file as text: UTF-8 or UTF-16 when it is, else the legacy
   * encoding `fallback` (the learner can change it if the text looks wrong).
   */
  function decode(bytes, fallback) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), legacy: false };
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), legacy: false };
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), legacy: false };
    } catch {
      return { text: new TextDecoder(fallback).decode(bytes), legacy: true };
    }
  }

  function showError(message) {
    $('error').textContent = message;
    $('error').hidden = !message;
  }

  /** Read the subtitles (in `encoding` if they aren't UTF-8). False if there are none. */
  function loadSubtitles(encoding) {
    const nameLang = languageFromName(subsFile.name);
    const { text, legacy } = decode(subsBytes, encoding || guessEncoding(nameLang));
    const sentences = ShadowTranscript.mergeIntoSentences(ShadowTranscript.parseSubtitles(text));
    if (!sentences.length) return false;

    const field = $('encoding-field');
    field.hidden = !legacy;
    if (legacy) $('encoding').value = encoding || guessEncoding(nameLang);

    const sample = sentences.slice(0, 30).map((s) => s.text).join(' ');
    current.sentences = sentences;
    current.language = ShadowSpeech.transcriptLanguage(sample, ShadowSpeech.mapLanguage(nameLang)) || nameLang;
    return true;
  }

  async function tryOpen() {
    showError('');
    if (!videoFile || !subsFile) return;
    if (!loadSubtitles()) {
      showError(`No subtitles found in ${subsFile.name}. Is it an .srt or .vtt subtitle file?`);
      return;
    }

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = URL.createObjectURL(videoFile);
    videoEl.src = videoUrl;
    current.id = `local:${videoFile.name}:${videoFile.size}`;
    current.title = videoFile.name.replace(/\.[^.]+$/, '');
    document.title = `${current.title} — Shadow Talk`;
    $('now-playing').textContent = `${videoFile.name} · ${subsFile.name} · ${current.sentences.length} sentences`;

    $('picker').hidden = true;
    $('player').hidden = false;
    $('playing-actions').hidden = false;
    await window.ShadowApp.open();
  }

  videoEl.addEventListener('error', () => {
    if (!videoEl.getAttribute('src')) return;
    showError(`Chrome can't play ${videoFile ? videoFile.name : 'this file'}. Try converting it to MP4 (H.264 video, AAC audio).`);
    $('change-files').click();
  });

  $('encoding').addEventListener('change', async (e) => {
    if (!subsFile) return;
    loadSubtitles(e.target.value);
    $('now-playing').textContent = `${videoFile.name} · ${subsFile.name} · ${current.sentences.length} sentences`;
    await window.ShadowApp.open();
  });

  $('show-panel').addEventListener('click', () => window.ShadowApp.show());

  // Back to the file pickers, with nothing chosen yet.
  $('change-files').addEventListener('click', () => {
    window.ShadowApp.close();
    videoEl.pause();
    videoFile = null;
    subsFile = null;
    subsBytes = null;
    $('video-input').value = '';
    $('subs-input').value = '';
    $('video-name').textContent = 'Choose a file';
    $('subs-name').textContent = 'Choose a file';
    $('player').hidden = true;
    $('playing-actions').hidden = true;
    $('picker').hidden = false;
  });
})();
