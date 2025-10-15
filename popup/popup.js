'use strict';

const listEl = document.getElementById('list');
const refreshBtn = document.getElementById('refresh');
const selectAllBtn = document.getElementById('selectAll');
const extractBtn = document.getElementById('extract');
const statusEl = document.getElementById('status');
const filterEl = document.getElementById('filter');
const tabCountEl = document.getElementById('tab-count');

let currentTabs = [];
let filteredTabs = [];
let extracting = false;
const processedTabIds = new Set();
let currentCategory = 'all';
const globalSelections = new Set(); // Track selections globally across all categories

function setStatus(text) {
  statusEl.textContent = text || '';
}

function isRedditThreadUrl(url) {
  try {
    const u = new URL(url);
    return /reddit\.com$/.test(u.hostname) && /\/comments\//.test(u.pathname);
  } catch {
    return false;
  }
}

function getSubredditFromUrl(url) {
  try {
    const u = new URL(url);
    const match = u.pathname.match(/\/r\/([^\/]+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function getTabsByCategory(tabs, category) {
  if (category === 'all') return tabs;
  if (category === 'selected') {
    return tabs.filter(tab => globalSelections.has(String(tab.id)) && !processedTabIds.has(tab.id));
  }
  return tabs.filter(tab => getSubredditFromUrl(tab.url) === category);
}

function applyFilter() {
  // Update global selections before filtering to preserve hidden selections
  updateGlobalSelections();

  const filterText = filterEl.value.toLowerCase().trim();
  let categoryTabs = getTabsByCategory(currentTabs, currentCategory);

  if (!filterText) {
    filteredTabs = categoryTabs;
  } else {
    filteredTabs = categoryTabs.filter(tab =>
      (tab.title || '').toLowerCase().includes(filterText)
    );
  }
  updateTabCount();
  renderList();
  updateExtractButtonState();
  updateTabCount();
}

function updateGlobalSelections() {
  // Update global selections from current DOM state
  listEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    const tabId = cb.dataset.tabId;
    if (cb.checked) {
      globalSelections.add(tabId);
    } else {
      globalSelections.delete(tabId);
    }
  });
}

function restoreGlobalSelections() {
  // Restore selections from global state
  listEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.checked = globalSelections.has(cb.dataset.tabId);
  });
}

function updateTabCount() {
  const filteredVisible = filteredTabs.length;
  const categoryTabs = getTabsByCategory(currentTabs, currentCategory);
  const allVisibleInCategory = categoryTabs.length;
  tabCountEl.textContent = `${filteredVisible}/${allVisibleInCategory}`;
}

function renderList() {
  listEl.innerHTML = '';
  if (!filteredTabs.length) {
    const empty = document.createElement('div');
    empty.textContent = currentTabs.length ? 'No tabs match the filter.' : 'No Reddit thread tabs found.';
    listEl.appendChild(empty);
    extractBtn.disabled = true;
    updateTabCount();
    return;
  }

  filteredTabs.forEach(tab => {
    const row = document.createElement('div');
    row.className = 'tab-item';

    const cbContainer = document.createElement('div');
    if (processedTabIds.has(tab.id)) {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.disabled = true;
      cb.dataset.tabId = String(tab.id);
      cbContainer.appendChild(cb);
    } else {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.tabId = String(tab.id);
      if (extracting) cb.disabled = true;
      cbContainer.appendChild(cb);
    }

    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = tab.title || '(no title)';
    info.appendChild(title);

    row.appendChild(cbContainer);
    row.appendChild(info);

    // Make row clickable to toggle checkbox
    row.addEventListener('click', (e) => {
      if (e.target.type === 'checkbox') return; // Don't interfere with checkbox clicks
      const cb = row.querySelector('input[type="checkbox"]');
      if (cb && !cb.disabled) {
        cb.checked = !cb.checked;
        updateGlobalSelections();
        updateExtractButtonState();
        updateTabCount();
        renderCategoryTabs(); // Update Selected tab count
      }
    });

    listEl.appendChild(row);
  });

  updateExtractButtonState();
  updateTabCount();
  restoreGlobalSelections();
  renderCategoryTabs(); // Update Selected tab count after restoring selections
}

function updateExtractButtonState() {
  // Check if there are any actively selected pages (excluding processed ones)
  const activeSelected = Array.from(globalSelections).filter(tabId => {
    const tab = currentTabs.find(t => String(t.id) === tabId);
    return tab && !processedTabIds.has(tab.id);
  }).length;

  extractBtn.disabled = activeSelected === 0;
  extractBtn.textContent = 'Extract';
}

listEl.addEventListener('change', () => {
  updateGlobalSelections();
  updateExtractButtonState();
  updateTabCount();
  renderCategoryTabs(); // Update Selected tab count
});

function renderCategoryTabs() {
  const categoryTabsEl = document.querySelector('#category-tabs');
  const subredditCounts = new Map();

  currentTabs.forEach(tab => {
    const subreddit = getSubredditFromUrl(tab.url);
    if (subreddit) {
      subredditCounts.set(subreddit, (subredditCounts.get(subreddit) || 0) + 1);
    }
  });

  const sortedSubreddits = Array.from(subredditCounts.entries())
    .sort((a, b) => b[1] - a[1]) // Sort by count descending
    .map(([subreddit]) => subreddit);

  const allCount = currentTabs.length;
  const selectedCount = Array.from(globalSelections).filter(tabId => {
    const tab = currentTabs.find(t => String(t.id) === tabId);
    return tab && !processedTabIds.has(tab.id);
  }).length;

  categoryTabsEl.innerHTML = `
    <button class="category-tab ${currentCategory === 'selected' ? 'active' : ''}" data-category="selected">Selected (${selectedCount})</button>
    <button class="category-tab ${currentCategory === 'all' ? 'active' : ''}" data-category="all">All (${allCount})</button>
    ${sortedSubreddits.map(sub => {
      const count = subredditCounts.get(sub);
      return `<button class="category-tab ${currentCategory === sub ? 'active' : ''}" data-category="${sub}">r/${sub} (${count})</button>`;
    }).join('')}
  `;

  // Add click handlers
  categoryTabsEl.addEventListener('click', (e) => {
    if (e.target.classList.contains('category-tab')) {
      currentCategory = e.target.dataset.category;
      // Update active state
      categoryTabsEl.querySelectorAll('.category-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.category === currentCategory);
      });
      applyFilter();
    }
  });
}

async function loadRedditTabs() {
  setStatus('Loading tabs...');
  const tabs = await chrome.tabs.query({});
  currentTabs = tabs.filter(t => t.url && isRedditThreadUrl(t.url));
  renderCategoryTabs();
  applyFilter();
  setStatus('');
}

refreshBtn.addEventListener('click', () => {
  // Reset everything first
  processedTabIds.clear();
  globalSelections.clear();
  currentCategory = 'all';
  filterEl.value = '';
  setStatus('');
  extracting = false;
  setButtonsEnabled(true);

  // Force uncheck all visible checkboxes immediately
  listEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.checked = false;
  });

  // Then reload tabs
  loadRedditTabs();
});

selectAllBtn.addEventListener('click', () => {
  const boxes = Array.from(listEl.querySelectorAll('input[type="checkbox"]:not([disabled])'));
  boxes.forEach(cb => { cb.checked = true; });
  updateGlobalSelections();
  updateExtractButtonState();
  updateTabCount();
  renderCategoryTabs(); // Update Selected tab count
});

extractBtn.addEventListener('click', async () => {
  const checked = Array.from(listEl.querySelectorAll('input[type="checkbox"]:checked'));
  if (!checked.length) return;
  setStatus('Extracting...');
  extracting = true;
  setButtonsEnabled(false);
  renderList();

  const tabIds = checked.map(cb => Number(cb.dataset.tabId));
  chrome.runtime.sendMessage({ type: 'beginExtraction', tabIds }, (res) => {
    if (chrome.runtime.lastError) {
      setStatus('Failed to start extraction.');
      extracting = false;
      setButtonsEnabled(true);
      renderList();
      return;
    }
    setStatus('Extraction started...');
    updateExtractButtonState();
  });
});

document.addEventListener('DOMContentLoaded', () => {
  loadRedditTabs();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'tabProcessed' && extracting) {
    processedTabIds.add(message.tabId);
    renderList();
  }
  if (message?.type === 'extractionComplete' && extracting) {
    setStatus('Extraction complete.');
    extracting = false;
    setButtonsEnabled(true);
    applyFilter();
    updateExtractButtonState();
  }
  if (message?.type === 'extractionCancelled') {
    // Re-enable selection and restore previous checked state for the tabs passed back
    extracting = false;
    setButtonsEnabled(true);
    setStatus('Download cancelled. You can adjust selection and extract again.');
    processedTabIds.clear();
    // Restore previous selections to global state
    const ids = new Set(message.tabIds || []);
    globalSelections.clear();
    ids.forEach(id => globalSelections.add(String(id)));
    applyFilter();
    updateExtractButtonState();
  }
});

function setButtonsEnabled(enabled) {
  for (const btn of [refreshBtn, selectAllBtn, extractBtn]) {
    btn.disabled = !enabled;
  }
}


filterEl.addEventListener('input', applyFilter);


