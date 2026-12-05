/**
 * page.js — Fills the What's New / Welcome page from changelog.js.
 *
 * URL parameters (set by background.js):
 *   ?reason=install            first install: welcome + how-to
 *   ?reason=update&from=1.0.3  update: releases newer than `from`
 *   (none)                     opened from the popup: latest release
 */

(() => {
  const params = new URLSearchParams(location.search);
  const reason = params.get('reason');
  const from = params.get('from');
  const ext = globalThis.chrome && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime : null;
  const version = ext ? ext.getManifest().version : SHADOW_CHANGELOG.releases[0].version;
  const $ = (id) => document.getElementById(id);

  document.title = reason === 'install' ? 'Welcome to Shadow Talk' : "Shadow Talk — What's new";
  $('version').textContent = `v${version}`;

  // Store listing, for ratings. The unpacked dev build has a different id, which is fine.
  if (ext && ext.id) {
    $('rate-link').href = `https://chromewebstore.google.com/detail/${ext.id}/reviews`;
  } else {
    $('rate-link').hidden = true;
  }

  // Releases this visitor hasn't seen. Opened without `from`: just the latest.
  const known = SHADOW_CHANGELOG.releases.filter((r) => shadowCompareVersions(r.version, version) <= 0);
  let fresh = from ? shadowReleasesBetween(from, version) : known.slice(0, 1);
  if (!fresh.length) fresh = known.slice(0, 1);
  const earlier = known.filter((r) => !fresh.includes(r));

  if (reason === 'install') {
    $('eyebrow').textContent = 'Welcome';
    $('headline').textContent = 'Practice speaking with any YouTube video';
    $('lede').textContent =
      'Shadow Talk pauses after each sentence, listens while you repeat it, and shows you which words you got right.';
    $('how-to').hidden = false;
    // A new user doesn't need release notes; keep them under "Earlier releases".
    renderEarlier(known);
  } else {
    const latest = fresh[0];
    $('eyebrow').textContent = `What's new in ${version}`;
    $('headline').textContent = latest ? latest.title : 'Shadow Talk has been updated';
    $('lede').textContent = from
      ? `You've been updated from ${from}. Here's what changed.`
      : "Here's what changed in the latest release.";
    // One new release: its title is already the headline, so don't repeat it.
    const single = fresh.length === 1;
    $('releases').append(...fresh.map((r) => renderRelease(r, !single)));
    renderEarlier(earlier);
  }

  const upcoming = SHADOW_CHANGELOG.upcoming || [];
  if (upcoming.length) {
    $('upcoming').append(...upcoming.map((text) => el('li', {}, text)));
  } else {
    $('upcoming-card').hidden = true;
  }

  function renderEarlier(releases) {
    if (!releases.length) return;
    $('earlier').append(...releases.map((r) => renderRelease(r, true)));
    $('earlier-card').hidden = false;
  }

  function renderRelease(release, showTitle) {
    return el('article', { class: 'card release' },
      el('div', { class: 'release-head' },
        el('h2', {}, showTitle ? release.title : 'What changed'),
        el('span', { class: 'pill' }, `v${release.version}`)),
      el('ul', { class: 'items' }, ...release.items.map((item) =>
        el('li', {},
          el('strong', {}, item.title),
          el('span', {}, item.text)))));
  }

  /** Tiny DOM helper: el('p', {class: 'x'}, 'text', childNode). Text is never parsed as HTML. */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.append(...children);
    return node;
  }
})();
