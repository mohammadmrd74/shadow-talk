# Privacy Policy — Shadow Talk

**Last updated:** December 5, 2026

## Overview

Shadow Talk is a browser extension that helps users practice speaking by shadowing YouTube videos. This privacy policy explains what data the extension accesses and how it is handled.

## Data Collection

**Shadow Talk does not collect, store, transmit, or share any personal data.**

## What the Extension Accesses

The extension accesses the following data. Apart from online speech recognition (see below), all of it stays on your device:

### YouTube Page Content
- The extension reads caption/transcript data from YouTube video pages to display sentences for shadowing practice.
- This data is read directly from the YouTube page you are viewing and is not sent anywhere.

### Speech Recognition
- The extension uses the Web Speech API built into your browser (Chrome) to recognize your speech during practice sessions.
- **On-device first:** the extension asks Chrome to recognize speech on your device. If Chrome supports this for your language, it downloads a language pack once, and your audio never leaves your computer.
- **Online fallback:** if on-device recognition isn't available (an older Chrome version, or an unsupported language), Chrome sends your audio to Google's speech service for processing. The practice panel shows which mode is in use while you speak. See [Google's Privacy Policy](https://policies.google.com/privacy) for how Google handles it.
- The extension itself does not record, store, or transmit any audio.

### Preferences
- Preferences such as your selected language are kept in memory for the current session only.
- Nothing is persisted to disk or sent anywhere.

## Permissions Explained

| Permission | Why It's Needed |
|-----------|----------------|
| `activeTab` | To interact with the YouTube page when you click the extension icon |
| `scripting` | To load the practice panel into the active YouTube tab when you activate the extension (e.g. after navigating between videos within YouTube). Runs only on youtube.com and only in response to your action. |
| `host_permissions: youtube.com` | To inject the shadowing interface on YouTube video pages |

## Third-Party Services

Shadow Talk does not use any third-party analytics, tracking, advertising, or data collection services.

## Data Sharing

Shadow Talk does not share any data with anyone. There is no server, no backend, and no external API calls made by the extension. The only data that can leave your device is your speech audio, sent by Chrome itself to Google's speech service when on-device recognition isn't available.

## Changes to This Policy

If this privacy policy is updated, the changes will be reflected in the extension's source code repository and the "Last updated" date above will be changed.

## Contact

If you have questions about this privacy policy, please open an issue on the project's GitHub repository.

## Open Source

Shadow Talk is open source. You can inspect the complete source code to verify these privacy claims.
