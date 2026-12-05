/**
 * background.js — Service worker for Shadow Talk extension.
 * Handles extension icon click as a shortcut to toggle the panel, and opens
 * the Welcome / What's New page on install and on announced updates.
 */

importScripts('welcome/changelog.js');

// When the extension icon is clicked and there's no popup (fallback)
chrome.action.onClicked.addListener((tab) => {
  if (tab.url && tab.url.includes('youtube.com/watch')) {
    chrome.tabs.sendMessage(tab.id, { action: 'toggle' });
  }
});

chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  const version = chrome.runtime.getManifest().version;
  const page = chrome.runtime.getURL('welcome/index.html');

  if (reason === chrome.runtime.OnInstalledReason.INSTALL) {
    chrome.tabs.create({ url: `${page}?reason=install` });
    return;
  }

  // Reloading the unpacked extension in development also reports 'update',
  // with the same version: skip that. Updates with nothing to announce
  // (no changelog entry, or announce: false) stay silent.
  if (
    reason === chrome.runtime.OnInstalledReason.UPDATE &&
    previousVersion &&
    previousVersion !== version &&
    shadowShouldAnnounce(previousVersion, version)
  ) {
    const from = encodeURIComponent(previousVersion);
    chrome.tabs.create({ url: `${page}?reason=update&from=${from}` });
  }
});
