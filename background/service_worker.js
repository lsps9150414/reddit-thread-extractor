'use strict';

// Orchestrates extraction across multiple tabs and triggers the JSON download

const PENDING_EXTRACTIONS = new Map(); // requestId -> { tabIds:Set<number>, results:[], timeoutId:number }
const TAB_TO_REQUEST = new Map(); // tabId -> requestId

function generateRequestId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function startExtraction(tabIds) {
  const requestId = generateRequestId();
  PENDING_EXTRACTIONS.set(requestId, {
    tabIds: new Set(tabIds),
    originalTabIds: [...tabIds],
    results: [],
    timeoutId: setTimeout(() => finalizeExtraction(requestId), 30000),
  });

  for (const tabId of tabIds) {
    TAB_TO_REQUEST.set(tabId, requestId);
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab?.url) {
        handleExtractionResult(requestId, { data: null, tabId });
        return;
      }
      fetchRedditJsonForUrl(tab.url)
        .then((data) => handleExtractionResult(requestId, { data, tabId }))
        .catch(() => handleExtractionResult(requestId, { data: null, tabId }));
    });
  }

  return requestId;
}

function handleExtractionResult(requestId, payload) {
  const ctx = PENDING_EXTRACTIONS.get(requestId);
  if (!ctx) return;
  ctx.results.push(payload.data || null);
  if (payload.tabId) {
    ctx.tabIds.delete(payload.tabId);
    try { chrome.runtime.sendMessage({ type: 'tabProcessed', tabId: payload.tabId }); } catch {}
  }
  if (ctx.tabIds.size === 0) {
    finalizeExtraction(requestId);
  }
}

function finalizeExtraction(requestId) {
  const ctx = PENDING_EXTRACTIONS.get(requestId);
  if (!ctx) return;
  clearTimeout(ctx.timeoutId);
  PENDING_EXTRACTIONS.delete(requestId);
  // Clean up reverse map
  for (const tabId of ctx.tabIds) {
    TAB_TO_REQUEST.delete(tabId);
  }

  const threads = ctx.results.filter(Boolean);
  const json = JSON.stringify(threads, null, 2);
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const filename = `reddit-threads-${yyyy}_${mm}_${dd}.json`;
  try {
    // Prefer Blob URL so Chrome honors filename in Save As dialog
    const blob = new Blob([json], { type: 'application/json' });
    const url = (self.URL || URL).createObjectURL(blob);
    chrome.downloads.download({ url, filename, saveAs: true }, (downloadId) => {
      const err = chrome.runtime.lastError;
      if (err || typeof downloadId !== 'number') {
        // User likely cancelled the Save As dialog
        try { chrome.runtime.sendMessage({ type: 'extractionCancelled', tabIds: ctx.originalTabIds }); } catch {}
      } else {
        try { chrome.runtime.sendMessage({ type: 'extractionComplete' }); } catch {}
      }
      setTimeout(() => (self.URL || URL).revokeObjectURL(url), 10000);
    });
  } catch {
    // Fallback to data URL
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const base64 = btoa(binary);
    const url = `data:application/json;base64,${base64}`;
    chrome.downloads.download({ url, filename, saveAs: true }, (downloadId) => {
      const err = chrome.runtime.lastError;
      if (err || typeof downloadId !== 'number') {
        try { chrome.runtime.sendMessage({ type: 'extractionCancelled', tabIds: ctx.originalTabIds }); } catch {}
      } else {
        try { chrome.runtime.sendMessage({ type: 'extractionComplete' }); } catch {}
      }
    });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'beginExtraction') {
    const tabIds = Array.isArray(message.tabIds) ? message.tabIds : [];
    const requestId = startExtraction(tabIds);
    sendResponse({ ok: true, requestId });
    return true;
  }
  // No longer expecting extractionResult messages when using API
});

function toThreadFromRedditJson(jsonArr) {
  if (!Array.isArray(jsonArr) || jsonArr.length < 2) return null;
  const postListing = jsonArr[0];
  const commentsListing = jsonArr[1];
  const post = postListing?.data?.children?.[0]?.data;
  if (!post) return null;

  function mapComment(c) {
    if (!c || c.kind !== 't1') return null;
    const d = c.data || {};
    const children = Array.isArray(d.replies?.data?.children) ? d.replies.data.children : [];
    const mappedChildren = children.map(mapComment).filter(Boolean);
    return {
      id: d.id || '',
      author: d.author || '',
      text: d.body || '',
      votes: typeof d.score === 'number' ? d.score : 0,
      url_path: typeof d.permalink === 'string' ? d.permalink : (typeof post.permalink === 'string' ? `${post.permalink}${d.id}/` : ''),
      comments: mappedChildren.length ? mappedChildren : null,
    };
  }

  const topLevel = Array.isArray(commentsListing?.data?.children) ? commentsListing.data.children : [];
  const mappedTop = topLevel.map(mapComment).filter(Boolean);

  return {
    id: post.id || '',
    author: post.author || '',
    title: post.title || '',
    post_content: post.selftext || '',
    votes: typeof post.score === 'number' ? post.score : 0,
    comments: mappedTop.length ? mappedTop : [],
  };
}

function buildJsonUrlFromPostUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    // Ensure we point to the comments path and append .json
    let path = u.pathname;
    if (!/\/comments\//.test(path)) return null;
    if (!path.endsWith('/')) path += '/';
    path = path.replace(/\/+$/, '/') + '.json';
    return `${u.origin}${path}${u.search}`;
  } catch {
    return null;
  }
}

async function fetchRedditJsonForUrl(urlStr) {
  const jsonUrl = buildJsonUrlFromPostUrl(urlStr);
  if (!jsonUrl) return null;
  const res = await fetch(jsonUrl, { credentials: 'omit' });
  if (!res.ok) throw new Error('fetch failed');
  const data = await res.json();
  return toThreadFromRedditJson(data);
}


