# Privacy Policy — Shadow Talk

**Last updated:** December 18, 2026

## Overview

Shadow Talk is a browser extension that helps users practice speaking by shadowing YouTube videos. This privacy policy explains what data the extension accesses and how it is handled.

## Data Collection

**Shadow Talk does not collect, store, transmit, or share any personal data.**

## What the Extension Accesses

The extension accesses the following data. Apart from online speech recognition (see below), all of it stays on your device:

### YouTube Page Content
- The extension reads caption/transcript data from YouTube video pages to display sentences for shadowing practice.
- This data is read directly from the YouTube page you are viewing and is not sent anywhere.

### Your Own Video Files
- On the "Your own video" page, you can open a video or audio file and a subtitle file from your computer. The extension reads them in that page only: they are never uploaded, copied or sent anywhere.
- For history and saved sentences, it stores the video file's name and size (instead of a YouTube video ID) and the sentence text from the subtitles, on your device like the rest of your history.

### Speech Recognition
- The extension uses the Web Speech API built into your browser (Chrome) to recognize your speech during practice sessions.
- **On-device first:** the extension asks Chrome to recognize speech on your device. If Chrome supports this for your language, it downloads a language pack once, and your audio never leaves your computer.
- **Online fallback:** if on-device recognition isn't available (an older Chrome version, or an unsupported language), Chrome sends your audio to Google's speech service for processing. The practice panel shows which mode is in use while you speak. See [Google's Privacy Policy](https://policies.google.com/privacy) for how Google handles it.
- **Hearing yourself:** while you speak, the extension records your attempt so you can play it back next to the speaker. Only your latest attempt is kept, in memory. It is deleted when you move to the next sentence or stop, and is never saved to disk or uploaded. The microphone is only on while you're speaking.

### Practice History
- To let you resume a video and see your progress, the extension saves your practice history in your browser's extension storage (`chrome.storage.local`): the YouTube video ID and title (or, for your own files, the file name and size), your best score for each sentence, where you stopped, how many sentences you practised each day, and a count of the words you missed most (up to 500 words).
- It stays on your device and is never sent anywhere. Only the 100 most recent videos are kept.
- You can delete it any time with **Clear history** in the extension's popup. Removing the extension also deletes it.

### Hearing a Word
- When you click a word to hear it, it is spoken by your browser's built-in text-to-speech (`speechSynthesis`). The extension picks a voice installed on your device when there is one. If the only voice for that language is an online one (such as Chrome's Google voices), your browser sends that single word to its speech service to say it. Nothing else is sent.

### Saved Sentences and Sentence Fixes
- Sentences you save with ☆ (their text, the video ID and title, and the time in the video) and your fixes to how a video's captions are split are kept in your browser's extension storage. They stay on your device and are never sent anywhere.
- Remove a saved sentence with × in the popup. **Export for Anki** creates a CSV file on your computer; nothing is uploaded.

### Preferences
- Your practice settings (language, mode, playback speed, repeat count, pause length, daily goal, text size and opacity) are saved in your browser's extension storage (`chrome.storage.local`) so they're kept for next time.
- They stay on your device and are never sent anywhere. Removing the extension deletes them.

## Permissions Explained

| Permission | Why It's Needed |
|-----------|----------------|
| `activeTab` | To interact with the YouTube page when you click the extension icon |
| `scripting` | To load the practice panel into the active YouTube tab when you activate the extension (e.g. after navigating between videos within YouTube). Runs only on youtube.com and only in response to your action. |
| `storage` | To remember your practice settings and history on your device |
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
