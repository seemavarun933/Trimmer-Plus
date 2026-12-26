// Trimmer-Plus Toolbar Popup Script

(() => {
  const popupVideoTitle = document.getElementById('popupVideoTitle');
  const popupTrimmerPill = document.getElementById('popupTrimmerPill');
  const popupExplainerPill = document.getElementById('popupExplainerPill');
  const btnOpenSidePanel = document.getElementById('btnOpenSidePanel');

  async function refreshStatus() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab || !tab.url || !tab.url.includes('youtube.com')) {
      popupVideoTitle.textContent = 'Open a YouTube video tab to begin';
      return;
    }

    try {
      const vs = await chrome.tabs.sendMessage(tab.id, { type: 'GET_VIDEO_STATE' });
      if (vs && vs.isYouTubeWatch) {
        popupVideoTitle.textContent = vs.title || 'YouTube Video Ready';
        popupTrimmerPill.textContent = vs.trimmerBusy ? 'Trimmer: Recording' : 'Trimmer: Idle';
        popupTrimmerPill.className = `tp-pill ${vs.trimmerBusy ? 'tp-pill-live' : 'tp-pill-idle'}`;
        popupExplainerPill.textContent = vs.explainerActive ? 'Explainer: Live' : 'Explainer: Off';
        popupExplainerPill.className = `tp-pill ${vs.explainerActive ? 'tp-pill-live' : 'tp-pill-off'}`;
      } else {
        popupVideoTitle.textContent = 'Navigate to a YouTube video';
      }
    } catch (_) {
      popupVideoTitle.textContent = 'Reload YouTube tab to connect';
    }
  }

  btnOpenSidePanel.addEventListener('click', async () => {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab && chrome.sidePanel && chrome.sidePanel.open) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    } else {
      chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' }, () => window.close());
    }
  });

  refreshStatus();
})();
