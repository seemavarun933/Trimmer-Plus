// Trimmer-Plus Side Panel Controller

(() => {
  const MIN_CLIP_SEC = 30;
  const MAX_CLIP_SEC = 180;

  // --- DOM References ---
  const pillTrimmer = document.getElementById('pillTrimmer');
  const pillExplainer = document.getElementById('pillExplainer');

  const videoThumb = document.getElementById('videoThumb');
  const videoTitle = document.getElementById('videoTitle');
  const currentTimeLabel = document.getElementById('currentTimeLabel');
  const totalDurationLabel = document.getElementById('totalDurationLabel');
  const notYoutubeBanner = document.getElementById('notYoutubeBanner');

  const tabBtnTrimmer = document.getElementById('tabBtnTrimmer');
  const tabBtnExplainer = document.getElementById('tabBtnExplainer');
  const tabTrimmer = document.getElementById('tabTrimmer');
  const tabExplainer = document.getElementById('tabExplainer');

  // Trimmer DOM
  const startInput = document.getElementById('startInput');
  const endInput = document.getElementById('endInput');
  const startSlider = document.getElementById('startSlider');
  const endSlider = document.getElementById('endSlider');
  const btnSetStart = document.getElementById('btnSetStart');
  const btnSetEnd = document.getElementById('btnSetEnd');
  const clipDurationBadge = document.getElementById('clipDurationBadge');
  const durationWarning = document.getElementById('durationWarning');
  const btnPreview = document.getElementById('btnPreview');
  const btnTrim = document.getElementById('btnTrim');
  const trimProgressWrap = document.getElementById('trimProgressWrap');
  const trimProgressText = document.getElementById('trimProgressText');
  const trimProgressBar = document.getElementById('trimProgressBar');
  const btnCancelTrim = document.getElementById('btnCancelTrim');
  const trimStatusMsg = document.getElementById('trimStatusMsg');
  const clipsHistoryList = document.getElementById('clipsHistoryList');
  const btnClearHistory = document.getElementById('btnClearHistory');

  // Explainer DOM
  const btnToggleExplainer = document.getElementById('btnToggleExplainer');
  const liveCaptionText = document.getElementById('liveCaptionText');
  const detectedWordsList = document.getElementById('detectedWordsList');
  const btnClearDetected = document.getElementById('btnClearDetected');
  const dictCountBadge = document.getElementById('dictCountBadge');
  const dictSearchInput = document.getElementById('dictSearchInput');
  const myDictionaryList = document.getElementById('myDictionaryList');

  // --- App State ---
  const state = {
    activeTabId: null,
    isYouTubeWatch: false,
    videoId: '',
    title: '',
    duration: 0,
    currentTime: 0,
    startTime: 0,
    endTime: 30,
    trimmerBusy: false,
    previewing: false,
    explainerActive: false,
    detectedWords: [], // { word, displayWord, meaning, example }
    myDictionary: [], // { word, meaning, example, savedAt }
    clipHistory: []
  };

  // --- Formatting & Parsing Helpers ---
  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function parseMMSS(str) {
    if (!str) return null;
    const trimmed = str.trim();
    if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
    const parts = trimmed.split(':');
    if (parts.length === 2) {
      const m = parseInt(parts[0], 10);
      const s = parseInt(parts[1], 10);
      if (!Number.isNaN(m) && !Number.isNaN(s) && m >= 0 && s >= 0 && s < 60) {
        return m * 60 + s;
      }
    }
    return null;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  // --- Messaging Helper ---
  async function getActiveYouTubeTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0] || null;
  }

  async function sendToContent(message) {
    const tab = await getActiveYouTubeTab();
    if (!tab || !tab.id) return null;
    state.activeTabId = tab.id;
    try {
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch (_) {
      return null;
    }
  }

  // --- Tab Switching (keeps both features running simultaneously) ---
  function switchTab(tabName) {
    const isTrimmer = tabName === 'trimmer';
    tabBtnTrimmer.classList.toggle('active', isTrimmer);
    tabBtnExplainer.classList.toggle('active', !isTrimmer);
    tabBtnTrimmer.setAttribute('aria-selected', String(isTrimmer));
    tabBtnExplainer.setAttribute('aria-selected', String(!isTrimmer));
    tabTrimmer.classList.toggle('active', isTrimmer);
    tabTrimmer.classList.toggle('hidden', !isTrimmer);
    tabExplainer.classList.toggle('active', !isTrimmer);
    tabExplainer.classList.toggle('hidden', isTrimmer);
  }

  tabBtnTrimmer.addEventListener('click', () => switchTab('trimmer'));
  tabBtnExplainer.addEventListener('click', () => switchTab('explainer'));

  // --- Video State & Trimmer UI ---
  function validateClipRange() {
    const diff = state.endTime - state.startTime;
    clipDurationBadge.textContent = `${formatMMSS(Math.max(0, diff))} (${Math.max(0, Math.round(diff))}s)`;

    const invalid = !state.isYouTubeWatch || diff < MIN_CLIP_SEC || diff > MAX_CLIP_SEC;
    if (state.isYouTubeWatch && (diff < MIN_CLIP_SEC || diff > MAX_CLIP_SEC)) {
      durationWarning.classList.remove('hidden');
      if (diff < MIN_CLIP_SEC) {
        durationWarning.innerHTML = `Clip is <strong>${Math.round(diff)}s</strong>. Minimum duration is <strong>30 seconds</strong>.`;
      } else {
        durationWarning.innerHTML = `Clip is <strong>${Math.round(diff)}s</strong>. Maximum duration is <strong>3 minutes (180s)</strong>.`;
      }
    } else {
      durationWarning.classList.add('hidden');
    }

    btnPreview.disabled = invalid || state.trimmerBusy;
    btnTrim.disabled = invalid || state.trimmerBusy;
  }

  function syncTrimmerInputs() {
    startInput.value = formatMMSS(state.startTime);
    endInput.value = formatMMSS(state.endTime);
    startSlider.value = String(Math.floor(state.startTime));
    endSlider.value = String(Math.floor(state.endTime));
    validateClipRange();
  }

  function updateStatusPills() {
    if (state.trimmerBusy) {
      pillTrimmer.textContent = 'Trimmer: Recording';
      pillTrimmer.className = 'tp-pill tp-pill-live';
    } else if (state.previewing) {
      pillTrimmer.textContent = 'Trimmer: Previewing';
      pillTrimmer.className = 'tp-pill tp-pill-live';
    } else {
      pillTrimmer.textContent = 'Trimmer: Idle';
      pillTrimmer.className = 'tp-pill tp-pill-idle';
    }

    if (state.explainerActive) {
      pillExplainer.textContent = 'Explainer: Live';
      pillExplainer.className = 'tp-pill tp-pill-live';
      btnToggleExplainer.textContent = '■ STOP';
      btnToggleExplainer.classList.add('tp-btn-active-stop');
    } else {
      pillExplainer.textContent = 'Explainer: Off';
      pillExplainer.className = 'tp-pill tp-pill-off';
      btnToggleExplainer.textContent = '▶ START';
      btnToggleExplainer.classList.remove('tp-btn-active-stop');
    }
  }

  function applyVideoState(vs) {
    if (!vs || !vs.isYouTubeWatch) {
      state.isYouTubeWatch = false;
      notYoutubeBanner.classList.remove('hidden');
      videoTitle.textContent = 'Open a YouTube video to start';
      videoThumb.style.display = 'none';
      currentTimeLabel.textContent = '00:00';
      totalDurationLabel.textContent = '00:00';
      validateClipRange();
      updateStatusPills();
      return;
    }

    notYoutubeBanner.classList.add('hidden');
    const videoChanged = vs.videoId !== state.videoId;
    state.isYouTubeWatch = true;
    state.videoId = vs.videoId;
    state.title = vs.title || 'YouTube Video';
    state.duration = Math.floor(vs.duration || 0);
    state.currentTime = Math.floor(vs.currentTime || 0);
    state.trimmerBusy = Boolean(vs.trimmerBusy);
    state.previewing = Boolean(vs.previewing);
    state.explainerActive = Boolean(vs.explainerActive);

    videoTitle.textContent = state.title;
    if (vs.thumbnail) {
      videoThumb.src = vs.thumbnail;
      videoThumb.style.display = 'block';
    }
    currentTimeLabel.textContent = formatMMSS(state.currentTime);
    totalDurationLabel.textContent = formatMMSS(state.duration);

    const maxDur = Math.max(1, state.duration);
    startSlider.max = String(maxDur);
    endSlider.max = String(maxDur);

    if (videoChanged && state.duration > 0) {
      state.startTime = 0;
      state.endTime = Math.min(state.duration, 30);
      syncTrimmerInputs();
    }

    btnPreview.textContent = state.previewing ? '■ Stop Preview' : '▶ Preview Clip';
    validateClipRange();
    updateStatusPills();
  }

  // --- Trimmer Event Listeners ---
  startSlider.addEventListener('input', () => {
    state.startTime = Number(startSlider.value);
    if (state.startTime >= state.endTime) {
      state.endTime = Math.min(state.duration || 180, state.startTime + MIN_CLIP_SEC);
    }
    syncTrimmerInputs();
  });

  endSlider.addEventListener('input', () => {
    state.endTime = Number(endSlider.value);
    if (state.endTime <= state.startTime) {
      state.startTime = Math.max(0, state.endTime - MIN_CLIP_SEC);
    }
    syncTrimmerInputs();
  });

  startInput.addEventListener('change', () => {
    const parsed = parseMMSS(startInput.value);
    if (parsed !== null) {
      state.startTime = Math.max(0, Math.min(state.duration || parsed, parsed));
    }
    syncTrimmerInputs();
  });

  endInput.addEventListener('change', () => {
    const parsed = parseMMSS(endInput.value);
    if (parsed !== null) {
      state.endTime = Math.max(0, Math.min(state.duration || parsed, parsed));
    }
    syncTrimmerInputs();
  });

  btnSetStart.addEventListener('click', async () => {
    const vs = await sendToContent({ type: 'GET_VIDEO_STATE' });
    if (vs && vs.isYouTubeWatch) {
      state.startTime = Math.floor(vs.currentTime || 0);
      if (state.endTime <= state.startTime) {
        state.endTime = Math.min(state.duration, state.startTime + MIN_CLIP_SEC);
      }
      syncTrimmerInputs();
    }
  });

  btnSetEnd.addEventListener('click', async () => {
    const vs = await sendToContent({ type: 'GET_VIDEO_STATE' });
    if (vs && vs.isYouTubeWatch) {
      state.endTime = Math.floor(vs.currentTime || 0);
      syncTrimmerInputs();
    }
  });

  btnPreview.addEventListener('click', async () => {
    if (state.previewing) {
      const vs = await sendToContent({ type: 'STOP_PREVIEW' });
      applyVideoState(vs);
      return;
    }
    const res = await sendToContent({
      type: 'PREVIEW_CLIP',
      startTime: state.startTime,
      endTime: state.endTime
    });
    if (res && res.ok) {
      state.previewing = true;
      btnPreview.textContent = '■ Stop Preview';
      updateStatusPills();
    }
  });

  function showTrimStatus(text, isError = false) {
    trimStatusMsg.textContent = text;
    trimStatusMsg.className = `tp-status-msg ${isError ? 'tp-status-err' : 'tp-status-ok'}`;
    trimStatusMsg.classList.remove('hidden');
  }

  btnTrim.addEventListener('click', async () => {
    trimStatusMsg.classList.add('hidden');
    const res = await sendToContent({
      type: 'START_TRIM',
      startTime: state.startTime,
      endTime: state.endTime,
      title: state.title
    });
    if (res && res.ok) {
      state.trimmerBusy = true;
      trimProgressWrap.classList.remove('hidden');
      trimProgressBar.style.width = '0%';
      trimProgressText.textContent = 'Recording clip... 0%';
      validateClipRange();
      updateStatusPills();
    } else {
      showTrimStatus((res && res.error) || 'Could not start trim on this tab.', true);
    }
  });

  btnCancelTrim.addEventListener('click', async () => {
    await sendToContent({ type: 'CANCEL_TRIM' });
    state.trimmerBusy = false;
    trimProgressWrap.classList.add('hidden');
    validateClipRange();
    updateStatusPills();
  });

  // --- Clips History ---
  function renderClipsHistory() {
    if (!state.clipHistory.length) {
      clipsHistoryList.innerHTML = '<p class="tp-empty">No clips trimmed yet. Trim a clip to see it here.</p>';
      return;
    }
    clipsHistoryList.innerHTML = state.clipHistory
      .map((c) => {
        const dateStr = new Date(c.date).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
        return `
          <div class="tp-item-card">
            <div class="tp-item-title">${escapeHtml(c.videoName)}</div>
            <div class="tp-item-meta">
              <span>${formatMMSS(c.startTime)} – ${formatMMSS(c.endTime)} (${c.duration}s)</span>
              <span>${escapeHtml(dateStr)}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  btnClearHistory.addEventListener('click', async () => {
    state.clipHistory = [];
    await chrome.storage.local.set({ clipHistory: [] });
    renderClipsHistory();
  });

  // --- Live Captions Explainer ---
  btnToggleExplainer.addEventListener('click', async () => {
    if (state.explainerActive) {
      const res = await sendToContent({ type: 'STOP_EXPLAINER' });
      if (res) {
        state.explainerActive = false;
        updateStatusPills();
      }
    } else {
      const res = await sendToContent({ type: 'START_EXPLAINER' });
      if (res && res.ok) {
        state.explainerActive = true;
        liveCaptionText.textContent = 'Listening for live captions...';
        updateStatusPills();
      }
    }
  });

  btnClearDetected.addEventListener('click', () => {
    state.detectedWords = [];
    renderDetectedWords();
  });

  function isWordSaved(word) {
    return state.myDictionary.some((entry) => entry.word.toLowerCase() === word.toLowerCase());
  }

  function renderDetectedWords() {
    if (!state.detectedWords.length) {
      detectedWordsList.innerHTML =
        '<p class="tp-empty">No difficult words detected yet. Start the explainer while a video plays.</p>';
      return;
    }

    detectedWordsList.innerHTML = state.detectedWords
      .map((item) => {
        const saved = isWordSaved(item.word);
        return `
          <div class="tp-word-card">
            <div class="tp-word-top">
              <strong class="tp-word-term">${escapeHtml(item.word)}</strong>
              <button
                class="tp-btn tp-btn-sm ${saved ? 'tp-btn-saved' : 'tp-btn-ghost'}"
                data-save-word="${escapeHtml(item.word)}"
                ${saved ? 'disabled' : ''}
              >
                ${saved ? 'Saved ✓' : '+ Save to My Dictionary'}
              </button>
            </div>
            <div class="tp-word-meaning"><strong>Meaning:</strong> ${escapeHtml(item.meaning)}</div>
            <div class="tp-word-example"><strong>Example:</strong> "${escapeHtml(item.example)}"</div>
          </div>
        `;
      })
      .join('');
  }

  detectedWordsList.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-save-word]');
    if (!btn) return;
    const wordKey = btn.getAttribute('data-save-word');
    const found = state.detectedWords.find((w) => w.word === wordKey);
    if (!found || isWordSaved(found.word)) return;

    state.myDictionary.unshift({
      word: found.word,
      meaning: found.meaning,
      example: found.example,
      savedAt: new Date().toISOString()
    });
    await chrome.storage.local.set({ myDictionary: state.myDictionary });
    renderDetectedWords();
    renderMyDictionary();
  });

  // --- My Dictionary ---
  function renderMyDictionary() {
    const query = (dictSearchInput.value || '').trim().toLowerCase();
    dictCountBadge.textContent = String(state.myDictionary.length);

    const filtered = state.myDictionary.filter((item) => {
      if (!query) return true;
      return (
        item.word.toLowerCase().includes(query) ||
        item.meaning.toLowerCase().includes(query)
      );
    });

    if (!filtered.length) {
      myDictionaryList.innerHTML = query
        ? '<p class="tp-empty">No matching words found.</p>'
        : '<p class="tp-empty">Your saved words will appear here.</p>';
      return;
    }

    myDictionaryList.innerHTML = filtered
      .map(
        (item) => `
        <div class="tp-word-card">
          <div class="tp-word-top">
            <strong class="tp-word-term">${escapeHtml(item.word)}</strong>
            <button
              class="tp-link-btn tp-delete-btn"
              data-delete-word="${escapeHtml(item.word)}"
              type="button"
            >
              Delete
            </button>
          </div>
          <div class="tp-word-meaning">${escapeHtml(item.meaning)}</div>
          <div class="tp-word-example">"${escapeHtml(item.example)}"</div>
        </div>
      `
      )
      .join('');
  }

  dictSearchInput.addEventListener('input', renderMyDictionary);

  myDictionaryList.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete-word]');
    if (!btn) return;
    const wordKey = btn.getAttribute('data-delete-word');
    state.myDictionary = state.myDictionary.filter(
      (item) => item.word.toLowerCase() !== wordKey.toLowerCase()
    );
    await chrome.storage.local.set({ myDictionary: state.myDictionary });
    renderMyDictionary();
    renderDetectedWords();
  });

  // --- Incoming Messages from Content Script ---
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || !message.type) return;
    const p = message.payload || {};

    switch (message.type) {
      case 'VIDEO_STATE':
        applyVideoState(p);
        break;

      case 'TRIM_PROGRESS':
        trimProgressWrap.classList.remove('hidden');
        trimProgressBar.style.width = `${p.percent || 0}%`;
        trimProgressText.textContent = `Recording clip... ${p.percent || 0}% (${Math.round(p.elapsed || 0)}s / ${Math.round(p.total || 0)}s)`;
        break;

      case 'TRIM_COMPLETE':
        state.trimmerBusy = false;
        trimProgressWrap.classList.add('hidden');
        if (Array.isArray(p.history)) {
          state.clipHistory = p.history;
          renderClipsHistory();
        }
        showTrimStatus(`Downloaded: ${p.clip ? p.clip.filename : 'clip'}`);
        validateClipRange();
        updateStatusPills();
        break;

      case 'TRIM_ERROR':
        state.trimmerBusy = false;
        trimProgressWrap.classList.add('hidden');
        showTrimStatus(p.error || 'Trim failed.', true);
        validateClipRange();
        updateStatusPills();
        break;

      case 'EXPLAINER_STATUS':
        state.explainerActive = Boolean(p.active);
        updateStatusPills();
        break;

      case 'CAPTION_UPDATE':
        if (p.captionText) {
          liveCaptionText.textContent = p.captionText;
        }
        if (Array.isArray(p.words) && p.words.length) {
          for (const w of p.words) {
            const exists = state.detectedWords.some((d) => d.word === w.word);
            if (!exists) {
              state.detectedWords.unshift(w);
            }
          }
          state.detectedWords = state.detectedWords.slice(0, 40);
          renderDetectedWords();
        }
        break;
    }
  });

  // --- Initialization ---
  async function init() {
    const stored = await chrome.storage.local.get({
      clipHistory: [],
      myDictionary: []
    });
    state.clipHistory = Array.isArray(stored.clipHistory) ? stored.clipHistory : [];
    state.myDictionary = Array.isArray(stored.myDictionary) ? stored.myDictionary : [];
    renderClipsHistory();
    renderMyDictionary();

    const vs = await sendToContent({ type: 'GET_VIDEO_STATE' });
    applyVideoState(vs);
  }

  chrome.tabs.onActivated.addListener(async () => {
    const vs = await sendToContent({ type: 'GET_VIDEO_STATE' });
    applyVideoState(vs);
  });

  init();
})();
