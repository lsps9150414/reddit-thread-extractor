'use strict';

function text(el) {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function bySel(root, sel) {
  return root.querySelector(sel);
}

function bySelAll(root, sel) {
  return Array.from(root.querySelectorAll(sel));
}

function getThreadIdFromUrl() {
  try {
    const u = new URL(location.href);
    const idx = u.pathname.split('/').indexOf('comments');
    if (idx !== -1 && u.pathname.split('/')[idx + 1]) {
      return u.pathname.split('/')[idx + 1];
    }
  } catch {}
  return '';
}

function scrapeNewReddit() {
  const container = bySel(document, 'div[data-test-id="post-content"]') || document;
  const titleEl = bySel(container, 'h1, h1[data-testid="post-title"]');
  const authorEl = bySel(document, 'a[data-testid="post_author_link"], a[href^="/user/"]');
  const postTextEl = bySel(container, 'div[slot="text-body"], [data-click-id="text"]');

  // Votes near the post (best-effort)
  let votesText = '';
  const voteCandidates = [
    ...bySelAll(container, '[aria-label*="upvote"], [id^="vote-arrows"] ~ span'),
    ...bySelAll(container, 'faceplate-number, [data-testid="upvoteRatio"]')
  ];
  for (const v of voteCandidates) {
    const t = text(v);
    if (t && /[0-9kKmM]/.test(t)) { votesText = t; break; }
  }

  const comments = scrapeCommentsNew();

  return {
    id: getThreadIdFromUrl(),
    author: text(authorEl),
    title: text(titleEl),
    post_content: text(postTextEl),
    votes: votesText,
    comments,
  };
}

function scrapeCommentsNew() {
  const commentRoots = bySelAll(document, 'div[data-test-id="comment"]');
  const seen = new Set();

  function scrapeNode(node) {
    const idAttr = node.getAttribute('id') || node.getAttribute('data-test-id') || '';
    const cid = idAttr || `c_${Math.random().toString(36).slice(2, 8)}`;
    if (seen.has(cid)) return null;
    seen.add(cid);

    const author = text(bySel(node, 'a[data-testid="comment_author_link"], a[href^="/user/"]'));
    const textEl = bySel(node, '[data-testid="comment"] p, div[slot="comment"] p') || bySel(node, '.RichTextJSON-root, .md p');
    const content = text(textEl);
    let votesText = '';
    const voteEl = bySel(node, '[aria-label*="upvote"]')?.parentElement?.querySelector('span');
    if (voteEl) votesText = text(voteEl);

    // Replies: nested comment blocks within this node
    const childrenContainer = node;
    const nested = bySelAll(childrenContainer, ':scope div[data-test-id="comment"]');
    const replies = [];
    for (const child of nested) {
      if (child === node) continue;
      const parsed = scrapeNode(child);
      if (parsed) replies.push(parsed);
    }
    return {
      id: cid,
      author,
      text: content,
      votes: votesText,
      replies: replies.length ? replies : null,
    };
  }

  const topLevel = [];
  for (const root of commentRoots) {
    const parsed = scrapeNode(root);
    if (parsed) topLevel.push(parsed);
  }
  return topLevel;
}

function scrapeOldReddit() {
  const titleEl = bySel(document, '.thing.link .title a.title');
  const authorEl = bySel(document, '.thing.link .tagline .author');
  const postTextEl = bySel(document, '.expando .usertext-body');
  const votesEl = bySel(document, '.thing.link .score');

  const comments = [];
  bySelAll(document, '.comment').forEach(c => {
    const author = text(bySel(c, '.author'));
    const body = text(bySel(c, '.usertext-body'));
    const votes = text(bySel(c, '.score'));
    const idAttr = c.getAttribute('data-fullname') || c.id || `c_${Math.random().toString(36).slice(2, 8)}`;
    comments.push({ id: idAttr, author, text: body, votes, replies: null });
  });

  return {
    id: getThreadIdFromUrl(),
    author: text(authorEl),
    title: text(titleEl),
    post_content: text(postTextEl),
    votes: text(votesEl),
    comments,
  };
}

function isOldReddit() {
  return /(^|\.)old\.reddit\.com$/.test(location.hostname);
}

(async function main() {
  try {
    const thread = isOldReddit() ? scrapeOldReddit() : scrapeNewReddit();
    const start = performance?.timeOrigin || Date.now();
    const requestId = (window.__extractionRequestId || `${start}`);
    chrome.runtime.sendMessage({ type: 'extractionResult', data: thread, requestId });
  } catch (e) {
    chrome.runtime.sendMessage({ type: 'extractionResult', data: null });
  }
})();


