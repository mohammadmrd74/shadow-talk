/**
 * changelog.js — Release notes for the What's New page (welcome/index.html).
 *
 * Loaded by the page and by background.js (importScripts), so keep it plain
 * script: no imports, no DOM.
 *
 * When you release:
 *   - Add an entry at the top whose `version` matches manifest.json.
 *   - Users updating to a version with an entry get the page opened once.
 *     Set `announce: false` for a small fix you don't want to interrupt
 *     anyone with (it's still listed on the page).
 *   - Move shipped items out of `upcoming`.
 */

const SHADOW_CHANGELOG = {
  releases: [
    {
      version: '1.5.0',
      title: 'Practise with your own videos',
      items: [
        {
          title: 'Your own video files',
          text: 'Open a video or audio file from your computer with its subtitle file (.srt or .vtt) and shadow it ' +
            'like a YouTube video: it pauses after each sentence, listens and scores you. Your files stay on your computer. ' +
            'Click the Shadow Talk icon and choose \u201cPractise with your own video file\u201d.',
        },
      ],
    },
    {
      version: '1.4.1',
      title: 'Know which language you\u2019re practising',
      items: [
        {
          title: 'The transcript\u2019s language is shown',
          text: 'YouTube only shares a video\u2019s main transcript. The start screen now says which language it\u2019s in, ' +
            'and if it isn\u2019t the language you picked, Shadow Talk tells you instead of quietly switching.',
        },
      ],
    },
    {
      version: '1.4.0',
      title: 'Every language scores now, plus daily goals and dictation',
      items: [
        {
          title: 'Fixed: Arabic and other languages weren\u2019t scored',
          text: 'Speech in Arabic, Persian, Russian, Hindi, Chinese and other non-Latin languages was heard but scored 0%. ' +
            'It\u2019s scored properly now, the panel picks the video\u2019s language for you, and Arabic counts the same ' +
            'word with or without vowel marks.',
        },
        {
          title: 'Daily goal and streak',
          text: 'Pick a goal of 10 to 50 sentences a day in the Shadow Talk popup. ' +
            'Meet it on consecutive days to build a streak; the end of each session shows how you\u2019re doing.',
        },
        {
          title: 'Dictation mode',
          text: 'Choose Type instead of Speak on the start screen: the sentence stays hidden, you type what you heard, ' +
            'and it\u2019s scored the same way. No microphone needed.',
        },
        {
          title: 'Save sentences, export to Anki',
          text: 'Press \u2606 in the panel to save a sentence. Saved sentences are listed in the popup with a link back to ' +
            'that moment, and Export for Anki turns them into flashcards.',
        },
        {
          title: 'Fix badly split sentences',
          text: 'Automatic captions sometimes cut a sentence in the wrong place. On the score screen, use Merge with next ' +
            'or Split; the fix is remembered for that video.',
        },
        {
          title: 'Text size and opacity',
          text: 'Under Appearance on the start screen. A see-through panel turns solid when your mouse is over it.',
        },
      ],
    },
    {
      version: '1.3.0',
      title: 'Work on the words that trip you up',
      items: [
        {
          title: 'Jump to any sentence',
          text: 'Click the sentence count at the top of the panel to see every sentence with its score. ' +
            'Click one to practise it.',
        },
        {
          title: 'Your most-missed words',
          text: 'Shadow Talk counts the words you miss and shows the ones you miss most in the popup. ' +
            'Say a word right later and it moves down the list.',
        },
        {
          title: 'Click a word to hear it',
          text: 'On the score screen, click any word of the sentence to hear it on its own, in the video\u2019s language. ' +
            'Words in the most-missed list can be clicked too.',
        },
        {
          title: 'No more repeating \u201c(Laughter)\u201d',
          text: 'Sound cues in captions, like (Laughter), (Applause) and [Music], are left out of the sentences you practise.',
        },
      ],
    },
    {
      version: '1.2.0',
      title: 'Hear yourself next to the speaker',
      items: [
        {
          title: 'Record and compare',
          text: 'After each try, press \u25b6 You to hear yourself, or \u25b6 Both to hear the speaker and then you. ' +
            'Only your latest try is kept, in memory, and it\u2019s never saved or uploaded.',
        },
        {
          title: 'Slow it down',
          text: 'Pick 0.5\u00d7, 0.75\u00d7 or 1\u00d7 speed right in the panel. Your normal YouTube speed comes back when you stop.',
        },
        {
          title: 'Repeat each sentence',
          text: 'Practise every sentence 2 or 3 times before moving on. Shadow Talk keeps your best score.',
        },
        {
          title: 'Take your time',
          text: 'Set the pause length to Long if you get cut off mid-sentence, or Short to keep a fast pace.',
        },
        {
          title: 'Keyboard shortcuts',
          text: 'Space for Done / Continue, R to replay, A to retry, S to skip, P to hear yourself, [ and ] for speed, Esc to stop.',
        },
        {
          title: 'Pick up where you left off',
          text: 'Reopen a video you didn\u2019t finish and press Resume to continue from your last sentence.',
        },
        {
          title: 'Your practice history',
          text: 'The Shadow Talk icon now shows your average, sentences practised today and your recent videos. ' +
            'It\u2019s stored on this computer only, and you can clear it any time.',
        },
        {
          title: 'Remembers your settings',
          text: 'Your language, speed, repeat and pause settings are kept for next time.',
        },
      ],
    },
    {
      version: '1.1.0',
      title: 'Your voice stays on your computer',
      items: [
        {
          title: 'On-device speech recognition',
          text: 'Shadow Talk now asks Chrome to recognize your speech on your own computer. ' +
            'The first time, Chrome downloads a small language pack. ' +
            'If your language isn’t supported on-device yet, the panel tells you it’s using Google’s online service instead.',
        },
        {
          title: 'Retry works after an error',
          text: 'Pressing Retry after a failed transcript load keeps the language you picked.',
        },
      ],
    },
    {
      version: '1.0.3',
      title: 'A YouTube-style panel',
      announce: false,
      items: [
        { title: 'New look', text: 'The panel matches YouTube’s design, in light and dark mode.' },
        { title: 'Always-visible buttons', text: 'Controls stay on screen, even in a small panel.' },
        { title: 'Follows the video', text: 'Pause, play or seek the video yourself and the panel keeps up.' },
      ],
    },
    {
      version: '1.0.2',
      title: 'Hands-free practice',
      announce: false,
      items: [
        { title: 'Auto-advance', text: 'Moves to the next sentence after a short countdown you can cancel.' },
        { title: 'Draggable panel', text: 'Move the panel anywhere over the video.' },
        { title: 'Better sentences', text: 'More reliable captions and smarter sentence splitting.' },
      ],
    },
  ],

  // Shown under "Coming next". Keep it honest: only things on the roadmap.
  upcoming: [
    'See your pitch next to the speaker\u2019s',
    'Translate the current sentence, on your device',
  ],
};

/** Compare dotted versions numerically: -1, 0 or 1. */
function shadowCompareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Releases after `fromVersion` up to and including `toVersion`, newest first. */
function shadowReleasesBetween(fromVersion, toVersion) {
  return SHADOW_CHANGELOG.releases.filter((r) =>
    (!fromVersion || shadowCompareVersions(r.version, fromVersion) > 0) &&
    shadowCompareVersions(r.version, toVersion) <= 0);
}

/** Should updating from `fromVersion` to `toVersion` open the What's New page? */
function shadowShouldAnnounce(fromVersion, toVersion) {
  return shadowReleasesBetween(fromVersion, toVersion).some((r) => r.announce !== false);
}
