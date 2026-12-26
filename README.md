# Trimmer-Plus (Chrome Extension)

**Trimmer-Plus** is a Manifest V3 Chrome Extension that lets you **trim YouTube videos (30s–180s)** and **explain difficult English live captions in real-time** — **simultaneously** inside one Chrome Side Panel.

## Features

### 1. Video Trimmer (Tab 1)
- Displays the current YouTube **Video Title**, **Thumbnail**, **Current Time**, and **Total Duration**.
- Set **Start Time (`MM:SS`)** and **End Time (`MM:SS`)** using text inputs, **Set Current as Start / End** buttons, or range sliders.
- Enforces **30 seconds minimum** and **180 seconds (3 minutes) maximum** with live warnings.
- **Preview Clip**: Seeks and plays only the selected range.
- **TRIM & DOWNLOAD**: Seeks to Start Time, captures video + audio via `MediaRecorder` + `<canvas>`, and auto-downloads as `.mp4` or `.webm`.
- **My Clips History**: Stores the last 5 trimmed clips in `chrome.storage.local`.

### 2. Live Captions Explainer (Tab 2)
- Independent **START / STOP** toggle that runs simultaneously with the Video Trimmer.
- Captures YouTube live captions in real-time (and enables CC automatically if turned off).
- Detects difficult/academic/technical English terminology and displays **Word — Simple Meaning — Example**.
- **Save to My Dictionary**: Save words to `chrome.storage.local`, search them, and delete them anytime.

---

## How to Load in Google Chrome (Developer Mode)

1. Open Google Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked**.
4. Select the **`Trimmer-Plus`** folder (`c:\Users\ADMIN\OneDrive\Desktop\Trimmer-Plus`).
5. Open any YouTube video (`https://www.youtube.com/watch?v=...`).
6. Click the **Trimmer-Plus** extension icon in the toolbar and click **Open Trimmer-Plus Side Panel**.

## How to Upload to the Chrome Web Store Developer Portal

1. Use the packaged **`Trimmer-Plus.zip`** file located in the `Trimmer-Plus` folder (it contains `manifest.json` and all extension assets at the archive root).
2. Go to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
3. Click **New Item** and upload `Trimmer-Plus.zip`.
