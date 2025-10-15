<!-- 25a9b49c-5026-4635-84bf-0d685b34845c f3d5c01c-ddc8-4c7e-99a2-9b93046a6ffa -->
# Chrome MV3 Reddit DOM Scraper

### Goals

- Popup lists currently open Reddit thread tabs; user selects which to extract.
- DOM-scrape each selected tab (no Reddit API).
- Map fields to match `reddit-example-extraction.json` exactly.
- Download a single JSON file containing an array of extracted threads.

### Files to Add

- `manifest.json` (MV3)
- `popup/popup.html`, `popup/popup.js`, `popup/popup.css`
- `background/service_worker.js`
- `content/extract_reddit.js`
- `icons/*` (placeholder 16/32/48/128 pngs)

### Permissions

- `permissions`: `tabs`, `scripting`, `downloads`
- `host_permissions`: `https://*.reddit.com/*`
- `action.default_popup`: `popup/popup.html`

### Key Implementation Details

- Popup flow:

1) Query tabs: `chrome.tabs.query({url: ['*://*.reddit.com/*comments*']})`.

2) Render checkbox list (title + URL) and a “Extract” button.

3) On click, for each selected tabId call `chrome.scripting.executeScript` with `content/extract_reddit.js`.

4) Collect results via `chrome.runtime.onMessage` → send to service worker, aggregate, trigger download.

- Service worker:
  - Orchestrates multiple tab extractions; receives messages `{type:'extractionResult', data}`.
  - After all selected tabs complete (or timeout), builds array and calls `chrome.downloads.download` with a Blob URL.

- Content script (`extract_reddit.js`):
  - Scrape the visible DOM; support new Reddit selectors first, fallback to old.reddit.net structure.
  - Extract:
    - `id`: derive from URL segment after `/comments/`.
    - `author`: the OP username displayed near the post.
    - `title`: thread title element.
    - `post_content`: text content of the self-post (fallback to empty for link/image posts).
    - `votes`: visible score text (string).
    - `comments[]`: depth-first scrape of loaded comments only:
      - `id`: from `data-testid`/`id` or build stable hash from author+snippet.
      - `author`, `text`, `votes` (string), `replies` (recursive or null when none).
  - Normalize whitespace; strip flair/award text. Keep only plain text.
  - Return a single object per tab.

### Schema Mapping (must match example)

- Top-level per thread object:
  - `id` (string)
  - `author` (string)
  - `title` (string)
  - `post_content` (string)
  - `votes` (string)
  - `comments` (array of comment objects)
- Comment object:
  - `id` (string)
  - `author` (string)
  - `text` (string)
  - `votes` (string)
  - `replies` (array or null)
- Output: an array of thread objects, e.g., `[{...}, {...}]`.

### Resilient Selectors (New Reddit first)

- Thread title: `[data-test-id="post-content"] h1, h1[data-testid="post-title"]`
- OP author: `a[data-testid="post_author_link"]`
- Post text: `div[data-test-id="post-content"] div[slot="text-body"], div[data-test-id="post-content"] [data-click-id="text"]`
- Votes: container near title `div[data-test-id="post-content"] [id^="vote-arrows"], [data-testid="upvoteRatio"]` (fallback: aria labels near vote buttons)
- Comment root: `div[data-test-id="comment"]`
  - Author: `a[data-testid="comment_author_link"]`
  - Text: `[data-testid="comment">] p, div[slot="comment"] p` (aggregate paragraphs)
  - Votes: `div[role="button"][aria-label*="upvote"] ~ span`, or within comment header
  - Replies: nested `div[data-test-id="comment"]` inside current comment block

### Edge Cases & Behavior

- Only extracts comments currently loaded in DOM (no auto-expand). User can expand more then re-run.
- If any field missing, fill with empty string, and `replies: null` when no children.
- Votes are captured as-is (string), do not parse or compute.
- Timeouts: 8s per tab; return best-effort partials.
- Old Reddit fallback: use `.thing.link`, `.expando .usertext-body`, `.comment .entry .usertext-body`, `.author`, `.score`.

### Minimal Snippets

- `manifest.json` essentials:
```startLine:endLine:manifest.json
{
  "manifest_version": 3,
  "name": "Reddit Thread Extractor",
  "version": "0.1.0",
  "action": { "default_popup": "popup/popup.html" },
  "permissions": ["tabs", "scripting", "downloads"],
  "host_permissions": ["https://*.reddit.com/*"],
  "background": { "service_worker": "background/service_worker.js" }
}
```

- Executing content script from popup:
```startLine:endLine:popup/popup.js
chrome.scripting.executeScript({
  target: { tabId },
  files: ["content/extract_reddit.js"],
});
```

- Send result to service worker:
```startLine:endLine:content/extract_reddit.js
chrome.runtime.sendMessage({ type: 'extractionResult', data: thread });
```

- Trigger download:
```startLine:endLine:background/service_worker.js
const blob = new Blob([JSON.stringify(resultArray, null, 2)], { type: 'application/json' });
const url = URL.createObjectURL(blob);
chrome.downloads.download({ url, filename: `reddit-threads.json`, saveAs: true });
```


### Testing

- Test against: new Reddit UI, a self-post, an image/link post, old.reddit.com.
- Verify file validates against provided example schema.

### To-dos

- [ ] Create MV3 manifest with permissions and background worker
- [ ] Implement popup UI to list reddit tabs and select targets
- [ ] Wire popup to execute content script in selected tabs
- [ ] Implement resilient DOM scraper for post and comments
- [ ] Aggregate results and download JSON array via service worker
- [ ] QA on new/old Reddit, verify JSON matches schema