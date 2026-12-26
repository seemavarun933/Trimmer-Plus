// Trimmer-Plus Content Script (runs on YouTube)
// Both Video Trimmer and Live Captions Explainer run independently and simultaneously.

(() => {
  if (window.__TRIMMER_PLUS_LOADED__) return;
  window.__TRIMMER_PLUS_LOADED__ = true;

  // --- Shared Helpers ---
  function getVideoElement() {
    return (
      document.querySelector('video.html5-main-video') ||
      document.querySelector('video')
    );
  }

  function getVideoId() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('v')) return url.searchParams.get('v');
      const shortsMatch = url.pathname.match(/\/shorts\/([a-zA-Z0-9_-]+)/);
      if (shortsMatch) return shortsMatch[1];
    } catch (_) {}
    return '';
  }

  function getVideoTitle() {
    const el =
      document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
      document.querySelector('#title h1 yt-formatted-string') ||
      document.querySelector('ytd-watch-metadata h1');
    const raw = el ? el.textContent.trim() : document.title.replace(/ - YouTube$/, '').trim();
    return raw || 'YouTube Video';
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function sanitizeFilename(name) {
    return (name || 'clip')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 60);
  }

  function getFullState() {
    const video = getVideoElement();
    const videoId = getVideoId();
    return {
      isYouTubeWatch: Boolean(videoId && video),
      videoId,
      title: getVideoTitle(),
      thumbnail: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '',
      duration: video && Number.isFinite(video.duration) ? video.duration : 0,
      currentTime: video && Number.isFinite(video.currentTime) ? video.currentTime : 0,
      paused: video ? video.paused : true,
      trimmerBusy: trimmerState.recording,
      previewing: trimmerState.previewing,
      explainerActive: explainerState.active
    };
  }

  function broadcast(type, payload) {
    try {
      chrome.runtime.sendMessage({ type, payload }).catch(() => {});
    } catch (_) {}
  }

  // --- Feature 1: Video Trimmer (Independent State) ---
  const trimmerState = {
    previewing: false,
    previewEnd: 0,
    previewTimer: null,
    recording: false,
    recorder: null,
    drawInterval: null,
    stopCheckInterval: null,
    stream: null
  };

  function stopPreview() {
    if (trimmerState.previewTimer) {
      clearInterval(trimmerState.previewTimer);
      trimmerState.previewTimer = null;
    }
    trimmerState.previewing = false;
  }

  function startPreview(startTime, endTime) {
    const video = getVideoElement();
    if (!video) return { ok: false, error: 'No video player found.' };

    stopPreview();
    trimmerState.previewing = true;
    trimmerState.previewEnd = endTime;
    video.currentTime = startTime;
    video.play().catch(() => {});

    trimmerState.previewTimer = setInterval(() => {
      const v = getVideoElement();
      if (!v || !trimmerState.previewing) {
        stopPreview();
        return;
      }
      if (v.currentTime >= trimmerState.previewEnd || v.ended) {
        v.pause();
        stopPreview();
        broadcast('VIDEO_STATE', getFullState());
      }
    }, 150);

    broadcast('VIDEO_STATE', getFullState());
    return { ok: true };
  }

  function pickSupportedMimeType() {
    const candidates = [
      { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
      { mime: 'video/mp4', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mime: 'video/webm', ext: 'webm' }
    ];
    for (const c of candidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) {
        return c;
      }
    }
    return { mime: '', ext: 'webm' };
  }

  function cleanupRecorder() {
    if (trimmerState.drawInterval) {
      clearInterval(trimmerState.drawInterval);
      trimmerState.drawInterval = null;
    }
    if (trimmerState.stopCheckInterval) {
      clearInterval(trimmerState.stopCheckInterval);
      trimmerState.stopCheckInterval = null;
    }
    if (trimmerState.stream) {
      trimmerState.stream.getTracks().forEach((t) => {
        try { t.stop(); } catch (_) {}
      });
      trimmerState.stream = null;
    }
    trimmerState.recording = false;
    trimmerState.recorder = null;
  }

  async function saveClipToHistory(clipRecord) {
    try {
      const data = await chrome.storage.local.get({ clipHistory: [] });
      const history = Array.isArray(data.clipHistory) ? data.clipHistory : [];
      history.unshift(clipRecord);
      const trimmed = history.slice(0, 5);
      await chrome.storage.local.set({ clipHistory: trimmed });
      return trimmed;
    } catch (_) {
      return [];
    }
  }

  function startTrimAndDownload(startTime, endTime, customTitle) {
    if (trimmerState.recording) {
      return { ok: false, error: 'A trim is already in progress.' };
    }
    const video = getVideoElement();
    if (!video) return { ok: false, error: 'No YouTube video element found.' };

    const clipDuration = endTime - startTime;
    if (clipDuration < 30 || clipDuration > 180) {
      return { ok: false, error: 'Clip duration must be between 30s and 180s.' };
    }

    stopPreview();
    trimmerState.recording = true;
    broadcast('VIDEO_STATE', getFullState());

    const title = customTitle || getVideoTitle();
    const videoId = getVideoId();

    const beginCapture = () => {
      try {
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        const scale = Math.min(1, 1280 / vw);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(vw * scale));
        canvas.height = Math.max(2, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');

        // Draw initial frame
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const canvasStream = canvas.captureStream(30);
        const combinedTracks = [...canvasStream.getVideoTracks()];

        // Attach audio track from video if accessible
        try {
          const captureFn = video.captureStream || video.mozCaptureStream;
          if (typeof captureFn === 'function') {
            const mediaStream = captureFn.call(video);
            mediaStream.getAudioTracks().forEach((track) => combinedTracks.push(track));
          }
        } catch (_) {
          // Proceed with video-only if audio capture is restricted
        }

        const finalStream = new MediaStream(combinedTracks);
        trimmerState.stream = finalStream;

        const { mime, ext } = pickSupportedMimeType();
        const options = mime ? { mimeType: mime } : undefined;
        const recorder = new MediaRecorder(finalStream, options);
        trimmerState.recorder = recorder;

        const chunks = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onerror = (e) => {
          cleanupRecorder();
          broadcast('TRIM_ERROR', { error: e.error ? e.error.message : 'Recording failed.' });
          broadcast('VIDEO_STATE', getFullState());
        };

        recorder.onstop = async () => {
          try {
            const blobType = mime || 'video/webm';
            const blob = new Blob(chunks, { type: blobType });
            const url = URL.createObjectURL(blob);
            const filename = `${sanitizeFilename(title)}_${formatMMSS(startTime).replace(':', '-')}_to_${formatMMSS(endTime).replace(':', '-')}.${ext}`;

            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
              URL.revokeObjectURL(url);
              a.remove();
            }, 15000);

            const clipRecord = {
              id: `${Date.now()}`,
              videoId,
              videoName: title,
              startTime,
              endTime,
              duration: Math.round(clipDuration),
              date: new Date().toISOString(),
              filename
            };
            const history = await saveClipToHistory(clipRecord);
            cleanupRecorder();
            broadcast('TRIM_COMPLETE', { clip: clipRecord, history });
            broadcast('VIDEO_STATE', getFullState());
          } catch (err) {
            cleanupRecorder();
            broadcast('TRIM_ERROR', { error: err.message || 'Failed to save clip.' });
            broadcast('VIDEO_STATE', getFullState());
          }
        };

        // Keep drawing frames at 30fps
        trimmerState.drawInterval = setInterval(() => {
          if (!trimmerState.recording) return;
          try {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          } catch (_) {}
        }, 33);

        recorder.start(500);
        const startedAt = Date.now();
        video.play().catch(() => {});

        trimmerState.stopCheckInterval = setInterval(() => {
          if (!trimmerState.recording) return;
          const elapsedSec = (Date.now() - startedAt) / 1000;
          const videoProgress = Math.max(0, video.currentTime - startTime);
          const effectiveElapsed = Math.max(elapsedSec, videoProgress);
          const percent = Math.min(100, Math.round((effectiveElapsed / clipDuration) * 100));

          broadcast('TRIM_PROGRESS', {
            percent,
            elapsed: Math.min(clipDuration, effectiveElapsed),
            total: clipDuration
          });

          if (video.currentTime >= endTime || elapsedSec >= clipDuration + 0.6 || video.ended) {
            video.pause();
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          }
        }, 200);
      } catch (err) {
        cleanupRecorder();
        broadcast('TRIM_ERROR', { error: err.message || 'Unable to initialize recorder.' });
        broadcast('VIDEO_STATE', getFullState());
      }
    };

    // Seek to startTime first, then start recording
    let seekDone = false;
    const onSeeked = () => {
      if (seekDone) return;
      seekDone = true;
      video.removeEventListener('seeked', onSeeked);
      beginCapture();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = startTime;

    // Fallback if already at startTime or seeked doesn't fire
    setTimeout(() => {
      if (!seekDone) {
        seekDone = true;
        video.removeEventListener('seeked', onSeeked);
        beginCapture();
      }
    }, 1200);

    return { ok: true };
  }

  function cancelTrim() {
    if (!trimmerState.recording) return { ok: true };
    const video = getVideoElement();
    if (video) video.pause();
    if (trimmerState.recorder && trimmerState.recorder.state !== 'inactive') {
      try {
        // Detach onstop download on manual cancel
        trimmerState.recorder.onstop = () => {
          cleanupRecorder();
          broadcast('TRIM_ERROR', { error: 'Trim cancelled by user.' });
          broadcast('VIDEO_STATE', getFullState());
        };
        trimmerState.recorder.stop();
      } catch (_) {
        cleanupRecorder();
      }
    } else {
      cleanupRecorder();
    }
    return { ok: true };
  }

  // --- Feature 2: Live Captions Explainer (Independent State) ---
  const explainerState = {
    active: false,
    observer: null,
    pollTimer: null,
    lastCaption: '',
    recentWords: new Map() // word -> timestamp to avoid immediate duplicates
  };

  function ensureCaptionsEnabled() {
    const ccBtn = document.querySelector('.ytp-subtitles-button');
    if (ccBtn && ccBtn.getAttribute('aria-pressed') === 'false') {
      ccBtn.click();
      return true;
    }
    return Boolean(ccBtn);
  }

  function readCurrentCaptionText() {
    const segments = document.querySelectorAll('.ytp-caption-segment');
    if (!segments || segments.length === 0) return '';
    return Array.from(segments)
      .map((s) => s.textContent.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function processCaptionText(text) {
    if (!explainerState.active || !text) return;
    if (text === explainerState.lastCaption) return;
    explainerState.lastCaption = text;

    const detected =
      typeof window.detectDifficultWords === 'function'
        ? window.detectDifficultWords(text)
        : [];

    const now = Date.now();
    // Keep words from repeating within 12 seconds
    const freshWords = detected.filter((item) => {
      const prev = explainerState.recentWords.get(item.word);
      if (prev && now - prev < 12000) return false;
      explainerState.recentWords.set(item.word, now);
      return true;
    });

    // Prune old entries
    for (const [k, ts] of explainerState.recentWords.entries()) {
      if (now - ts > 60000) explainerState.recentWords.delete(k);
    }

    broadcast('CAPTION_UPDATE', {
      captionText: text,
      words: freshWords,
      timestamp: now
    });
  }

  function startExplainer() {
    if (explainerState.active) return { ok: true, active: true };
    explainerState.active = true;
    explainerState.lastCaption = '';

    const hasCCButton = ensureCaptionsEnabled();

    const attachObserver = () => {
      if (explainerState.observer) explainerState.observer.disconnect();
      const target =
        document.querySelector('.ytp-caption-window-container') ||
        document.querySelector('#movie_player') ||
        document.body;

      explainerState.observer = new MutationObserver(() => {
        if (!explainerState.active) return;
        const text = readCurrentCaptionText();
        if (text) processCaptionText(text);
      });

      explainerState.observer.observe(target, {
        childList: true,
        subtree: true,
        characterData: true
      });
    };

    attachObserver();

    // Backup poll in case YouTube mounts .ytp-caption-window-container dynamically
    explainerState.pollTimer = setInterval(() => {
      if (!explainerState.active) return;
      const text = readCurrentCaptionText();
      if (text) processCaptionText(text);
    }, 600);

    broadcast('EXPLAINER_STATUS', { active: true, hasCCButton });
    broadcast('VIDEO_STATE', getFullState());
    return { ok: true, active: true, hasCCButton };
  }

  function stopExplainer() {
    explainerState.active = false;
    if (explainerState.observer) {
      explainerState.observer.disconnect();
      explainerState.observer = null;
    }
    if (explainerState.pollTimer) {
      clearInterval(explainerState.pollTimer);
      explainerState.pollTimer = null;
    }
    broadcast('EXPLAINER_STATUS', { active: false });
    broadcast('VIDEO_STATE', getFullState());
    return { ok: true, active: false };
  }

  // --- Message Listener ---
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    switch (message.type) {
      case 'GET_VIDEO_STATE':
        sendResponse(getFullState());
        return false;

      case 'SEEK_VIDEO': {
        const video = getVideoElement();
        if (video && typeof message.time === 'number') {
          video.currentTime = Math.max(0, Math.min(video.duration || 0, message.time));
        }
        sendResponse(getFullState());
        return false;
      }

      case 'PREVIEW_CLIP':
        sendResponse(startPreview(message.startTime, message.endTime));
        return false;

      case 'STOP_PREVIEW':
        stopPreview();
        sendResponse(getFullState());
        return false;

      case 'START_TRIM':
        sendResponse(startTrimAndDownload(message.startTime, message.endTime, message.title));
        return false;

      case 'CANCEL_TRIM':
        sendResponse(cancelTrim());
        return false;

      case 'START_EXPLAINER':
        sendResponse(startExplainer());
        return false;

      case 'STOP_EXPLAINER':
        sendResponse(stopExplainer());
        return false;

      default:
        return false;
    }
  });

  // --- Sync on YouTube SPA Navigation & Periodic Time Updates ---
  window.addEventListener('yt-navigate-finish', () => {
    stopPreview();
    if (trimmerState.recording) cancelTrim();
    explainerState.lastCaption = '';
    setTimeout(() => broadcast('VIDEO_STATE', getFullState()), 400);
  });

  setInterval(() => {
    if (getVideoId()) {
      broadcast('VIDEO_STATE', getFullState());
    }
  }, 800);
})();
