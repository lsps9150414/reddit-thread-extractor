# Reddit Thread Extractor

A Chrome extension that extracts Reddit thread content and comments into structured JSON format.

## Features

- **Multi-tab Selection**: Select multiple Reddit thread tabs for batch extraction
- **Subreddit Grouping**: Organize tabs by subreddit with page counts
- **Smart Filtering**: Filter threads by title with persistent selection state
- **JSON Export**: Downloads structured JSON matching Reddit's data format
- **Nested Comments**: Preserves comment hierarchy and replies
- **URL Paths**: Includes comment permalink URLs for reference

## Installation

1. Clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select this directory

## Usage

1. Open multiple Reddit thread tabs
2. Click the extension icon to open the popup
3. Use category tabs to filter by subreddit or view all/selected tabs
4. Select threads using checkboxes or by clicking the row
5. Click "Extract" to download JSON file with date stamp

## JSON Schema

The extracted JSON follows this structure:

```json
[
  {
    "id": "thread_id",
    "author": "username",
    "title": "Thread Title",
    "post_content": "Thread content text",
    "votes": 123,
    "comments": [
      {
        "id": "comment_id",
        "author": "username", 
        "text": "Comment text",
        "votes": 45,
        "url_path": "/r/subreddit/comments/thread_id/comment_id/",
        "comments": [
          // Nested replies
        ]
      }
    ]
  }
]
```

## Technical Details

- **Manifest V3**: Uses latest Chrome extension APIs
- **Reddit JSON API**: Fetches structured data directly from Reddit's API
- **Persistent State**: Maintains selections across filter/category changes
- **Error Handling**: Graceful fallbacks for failed extractions

## Files

- `manifest.json` - Extension configuration
- `popup/` - Extension popup UI (HTML, CSS, JS)
- `background/service_worker.js` - Background processing and API calls
- `content/extract_reddit.js` - Content script for DOM extraction (legacy)

## License

MIT License
