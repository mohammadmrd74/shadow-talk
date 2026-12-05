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
    'Playback speed control',
    'Keyboard shortcuts',
    'Repeat each sentence and longer pauses',
    'Record yourself and compare with the speaker',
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
