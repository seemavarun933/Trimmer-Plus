// Trimmer-Plus Background Service Worker

chrome.runtime.onInstalled.addListener(() => {
  // Keep popup.html as the action popup; Side Panel opens via button or context.
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
});

// Track latest state per tab so sidepanel/popup can sync immediately
const tabStates = new Map();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'OPEN_SIDE_PANEL') {
    const windowId = message.windowId;
    if (windowId && chrome.sidePanel && chrome.sidePanel.open) {
      chrome.sidePanel
        .open({ windowId })
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (tab && chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel
          .open({ windowId: tab.windowId })
          .then(() => sendResponse({ ok: true }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
      } else {
        sendResponse({ ok: false, error: 'No active tab found.' });
      }
    });
    return true;
  }

  if (message.type === 'CONTENT_STATE_SYNC' && sender.tab) {
    tabStates.set(sender.tab.id, message.payload);
    return false;
  }

  if (message.type === 'GET_TAB_STATE') {
    const tabId = message.tabId;
    sendResponse({ state: tabStates.get(tabId) || null });
    return false;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStates.delete(tabId);
});
