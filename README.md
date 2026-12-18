<p align="center">
  <img src="icons/icon128.png" alt="" width="96" height="96">
</p>

<h1 align="center">Shadow Talk</h1>

<p align="center">
  Practise speaking a language by shadowing YouTube videos, sentence by sentence.<br>
  Free, open source, no account, no tracking.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/shadow-talk/glmhdggfpilpjpdccmncfhkpnkajjcjd"><b>Install from the Chrome Web Store</b></a>
  &nbsp;·&nbsp;
  <a href="https://mohammadmrd74.github.io/shadow-talk/">Website</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/mohammadmrd74/shadow-talk/issues">Report a problem</a>
</p>

---

Shadowing means listening to a native speaker and repeating what they say, right after them. Shadow Talk does the
tedious part for you: it pauses the video at the end of every sentence, listens while you repeat it, and shows how
close you got, word by word.

## How it works

1. Open a YouTube video with captions. Interviews, TED talks and lessons work best.
2. Click the Shadow Talk icon, pick your language and press **Start Shadowing**.
3. The video plays one sentence and pauses. Say it out loud.
4. You get a score with each word marked: green for right, red for missed. Hear yourself next to the speaker,
   try again, or let it move on to the next sentence.

You can also practise **your own video or audio files**: click the Shadow Talk icon, choose
**Practise with your own video file**, and open the video with its `.srt` or `.vtt` subtitle file. The files stay
on your computer.

## Features

- Word-by-word scoring with a live preview of what you're saying
- Hear your attempt on its own, or the speaker and then you, to compare
- Slow the video to 0.5× or 0.75×, and repeat each sentence 2 or 3 times
- A list of every sentence with its score; jump to any one
- Dictation mode: type what you hear instead of speaking
- Save sentences and export them as Anki flashcards
- Your most-missed words, a daily goal and a streak
- Resume a video where you stopped
- Fix sentences that automatic captions split in the wrong place
- Keyboard shortcuts, adjustable text size and panel opacity, light and dark themes
- 20 languages: English (US/UK), Spanish, French, German, Italian, Portuguese (BR/PT), Dutch, Russian, Japanese,
  Korean, Chinese (Simplified/Traditional), Arabic, Hindi, Turkish, Polish, Swedish and Persian

## Privacy

- No account, no servers, no analytics. Everything runs in your browser.
- Speech is recognised on your device when Chrome supports it for your language. Otherwise Chrome uses Google's
  online speech service, and the panel tells you so.
- Your recording is kept in memory only, so you can play it back, and is deleted when you move on.
- Scores, history and saved sentences stay in your browser's extension storage.

Full details: [Privacy policy](https://mohammadmrd74.github.io/shadow-talk/privacy.html).

## Run it from source

Chrome won't load the repository folder directly, because it also holds the website and Chrome rejects files
whose names start with `_` (the site's `_config.yml`). Copy the extension's files into a folder of their own:

```bash
git clone https://github.com/mohammadmrd74/shadow-talk.git
cd shadow-talk
mkdir -p dist/unpacked
cp -r manifest.json background.js content popup styles icons welcome local dist/unpacked/
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `dist/unpacked`.
After changing the code, run the `cp` line again and click reload on the extension.

No build step and no dependencies: it's plain JavaScript, HTML and CSS.

## How the code is organised

| Path | What it does |
| --- | --- |
| `manifest.json` | Chrome extension manifest (Manifest V3) |
| `background.js` | Opens the welcome and What's New page on install and update |
| `content/page-bridge.js` | Runs in YouTube's page to read the video's transcript and caption language |
| `content/transcript.js` | Turns captions or subtitle files into timed sentences |
| `content/player.js` | Plays, pauses and seeks the video |
| `content/speech.js` | Speech recognition (Web Speech API, on-device when available) |
| `content/recorder.js` | Records your attempt so you can play it back |
| `content/scoring.js` | Compares what you said with the sentence, word by word |
| `content/pronounce.js` | Says a word aloud when you click it |
| `content/history.js` | Practice history, saved sentences and sentence fixes (`chrome.storage.local`) |
| `content/settings.js` | Your settings |
| `content/ui.js` | The practice panel |
| `content/content.js` | Ties it all together and runs a session |
| `local/` | The "Your own video" page |
| `popup/` | The toolbar popup: stats, history, saved sentences |
| `welcome/` | Welcome and What's New page (`changelog.js` holds the release notes) |
| `index.html`, `site/`, `privacy.html` | The website, served by GitHub Pages |
| `scripts/publish.sh` | Builds the store zip and uploads it (maintainer only) |

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/mohammadmrd74/shadow-talk/issues). If Shadow Talk
doesn't work on a video, please include the video link and the language you picked.
