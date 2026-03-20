# DiscogsStreamFinder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Manifest V3 browser extension (Chrome/Edge/Firefox) that detects Discogs listings and injects clickable Spotify album pill-buttons inline next to each listing row.

**Architecture:** Content script detects listing rows via MutationObserver, sends artist/title to service worker via messaging. Service worker checks a persistent cache, then queries the Spotify Web API (exact then fuzzy). Results are cached in `chrome.storage.local`. Found items get a green pill-button injected next to the listing row. esbuild bundles content scripts and popup; service worker runs as native ES module.

**Tech Stack:** Plain ES modules, esbuild (bundler for content scripts), Jest + `jest-webextension-mock` + `jest-fetch-mock` for tests, `webextension-polyfill` for Firefox, Spotify Web API (OAuth PKCE).

---

## File Map

| File | Responsibility |
|------|---------------|
| `manifest.json` | Extension manifest (MV3) |
| `background.js` | Service worker — message router, wires cache + provider |
| `content/selectors.js` | DOM selector config + extraction helpers |
| `content/discogs-injector.js` | Content script — MutationObserver + pill injection |
| `utils/cache.js` | Cache get/set/evict + TTL logic |
| `utils/throttle.js` | Concurrent queue (max N tasks) |
| `utils/pkce.js` | OAuth PKCE code verifier/challenge helpers |
| `providers/spotify.js` | Spotify OAuth + search + token storage |
| `oauth-callback.html` | Firefox OAuth redirect page |
| `popup/popup.html` | Extension popup HTML |
| `popup/popup.js` | Popup logic — login/logout/status |
| `build.js` | esbuild config — bundles dist/ |
| `jest.config.js` | Jest config |
| `tests/cache.test.js` | Cache unit tests |
| `tests/throttle.test.js` | Throttle queue unit tests |
| `tests/dom-selectors.test.js` | Selector helpers unit tests |
| `tests/pkce.test.js` | PKCE helper unit tests |
| `tests/spotify-search.test.js` | Spotify search logic tests |
| `tests/background.test.js` | Service worker message router tests |
| `tests/injector.test.js` | Content script integration tests |

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `jest.config.js`
- Create: `manifest.json`
- Create: `build.js`
- Create: `.gitignore`
- Create: `tests/.setup.js`

- [ ] **Step 1: Initialise git repository**

```bash
cd D:/src/Github/DiscogsStreamFinder
git init
```

- [ ] **Step 2: Create `package.json`**

```json
{
  "name": "discogs-stream-finder",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "build": "node build.js",
    "test": "node --experimental-vm-modules node_modules/.bin/jest",
    "test:watch": "node --experimental-vm-modules node_modules/.bin/jest --watch"
  },
  "devDependencies": {
    "esbuild": "^0.20.0",
    "jest": "^29.7.0",
    "jest-environment-jsdom": "^29.7.0",
    "jest-webextension-mock": "^3.8.9",
    "jest-fetch-mock": "^3.0.3"
  },
  "dependencies": {
    "webextension-polyfill": "^0.10.0"
  }
}
```

- [ ] **Step 3: Install dependencies**

```bash
npm install
```

Expected: `node_modules/` created with all packages.

- [ ] **Step 4: Create `jest.config.js`**

```javascript
export default {
  testEnvironment: 'node',
  setupFiles: ['jest-webextension-mock'],
  setupFilesAfterFramework: ['./tests/.setup.js'],
  transform: {},
  testMatch: ['**/tests/**/*.test.js'],
};
```

- [ ] **Step 5: Create `tests/.setup.js`**

```javascript
import fetchMock from 'jest-fetch-mock';
fetchMock.enableMocks();
```

- [ ] **Step 6: Create `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "DiscogsStreamFinder",
  "version": "1.0.0",
  "description": "Vindt Spotify-albums voor Discogs-listings",
  "permissions": ["storage", "identity"],
  "host_permissions": [
    "https://www.discogs.com/*",
    "https://discogs.com/*",
    "https://api.spotify.com/*",
    "https://accounts.spotify.com/*"
  ],
  "background": {
    "service_worker": "dist/background.js",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": [
        "https://www.discogs.com/*",
        "https://discogs.com/*"
      ],
      "js": ["dist/content.js"]
    }
  ],
  "action": {
    "default_popup": "popup/popup.html"
  },
  "web_accessible_resources": [
    {
      "resources": ["oauth-callback.html"],
      "matches": ["https://accounts.spotify.com/*"]
    }
  ],
  "browser_specific_settings": {
    "gecko": {
      "id": "discogs-stream-finder@example.com",
      "strict_min_version": "109.0"
    }
  }
}
```

- [ ] **Step 7: Create `build.js`**

```javascript
import * as esbuild from 'esbuild';

const common = { bundle: true, platform: 'browser', target: 'chrome112' };

await Promise.all([
  esbuild.build({
    ...common,
    entryPoints: ['background.js'],
    outfile: 'dist/background.js',
    format: 'esm',
  }),
  esbuild.build({
    ...common,
    entryPoints: ['content/discogs-injector.js'],
    outfile: 'dist/content.js',
    format: 'iife',
  }),
  esbuild.build({
    ...common,
    entryPoints: ['popup/popup.js'],
    outfile: 'dist/popup.js',
    format: 'iife',
  }),
]);

console.log('Build complete -> dist/');
```

- [ ] **Step 8: Create `.gitignore`**

```
node_modules/
dist/
.superpowers/
*.zip
```

- [ ] **Step 9: Create empty directory stubs**

```bash
mkdir -p content providers utils popup tests icons dist
touch content/.gitkeep providers/.gitkeep utils/.gitkeep icons/.gitkeep dist/.gitkeep
```

- [ ] **Step 10: Verify Jest runs (no tests yet)**

```bash
npm test
```

Expected: "Test Suites: 0 passed" — no errors.

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "chore: project scaffolding — manifest, jest, esbuild, package.json"
```

---

## Task 2: Cache Utility

**Files:**
- Create: `utils/cache.js`
- Create: `tests/cache.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/cache.test.js`:

```javascript
import { cacheKey, getCached, setCached, clearCache, NOT_FOUND_SENTINEL } from '../utils/cache.js';

describe('cacheKey', () => {
  it('lowercases artist and title', () => {
    expect(cacheKey('The Beatles', 'Abbey Road')).toBe('cache:the beatles|||abbey road');
  });

  it('trims whitespace', () => {
    expect(cacheKey('  Artist  ', '  Title  ')).toBe('cache:artist|||title');
  });

  it('uses ||| separator', () => {
    expect(cacheKey('a', 'b')).toBe('cache:a|||b');
  });
});

describe('getCached / setCached', () => {
  beforeEach(() => {
    chrome.storage.local.clear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns null when not in cache', async () => {
    const result = await getCached('Unknown', 'Track');
    expect(result).toBeNull();
  });

  it('returns stored URL when found', async () => {
    await setCached('Artist', 'Title', 'https://open.spotify.com/album/123');
    const result = await getCached('Artist', 'Title');
    expect(result).toBe('https://open.spotify.com/album/123');
  });

  it('returns NOT_FOUND_SENTINEL for a cached "not found" entry', async () => {
    await setCached('Artist', 'Unknown', null);
    const result = await getCached('Artist', 'Unknown');
    expect(result).toBe(NOT_FOUND_SENTINEL);
  });

  it('treats expired entries as cache miss and removes them', async () => {
    await setCached('Artist', 'Title', 'https://open.spotify.com/album/old');
    jest.advanceTimersByTime(31 * 24 * 60 * 60 * 1000); // 31 days
    const result = await getCached('Artist', 'Title');
    expect(result).toBeNull();
    const stored = await chrome.storage.local.get(cacheKey('Artist', 'Title'));
    expect(stored[cacheKey('Artist', 'Title')]).toBeUndefined();
  });

  it('is case-insensitive', async () => {
    await setCached('The Beatles', 'Abbey Road', 'https://open.spotify.com/album/abc');
    const result = await getCached('the beatles', 'abbey road');
    expect(result).toBe('https://open.spotify.com/album/abc');
  });
});

describe('clearCache', () => {
  it('removes all cache entries but not other storage keys', async () => {
    await setCached('Artist', 'Title', 'https://open.spotify.com/album/123');
    await chrome.storage.local.set({ spotify_access_token: 'token123' });
    await clearCache();
    const remaining = await chrome.storage.local.get(null);
    expect(remaining['cache:artist|||title']).toBeUndefined();
    expect(remaining['spotify_access_token']).toBe('token123');
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=cache
```

Expected: FAIL — "Cannot find module '../utils/cache.js'"

- [ ] **Step 3: Implement `utils/cache.js`**

```javascript
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const CACHE_MAX_BYTES = 8 * 1024 * 1024; // 8 MB (80% of 10 MB limit)
export const NOT_FOUND_SENTINEL = 'NOT_FOUND';

export function cacheKey(artist, title) {
  return 'cache:' + (artist + '|||' + title).toLowerCase().trim();
}

/**
 * Returns:
 *  - null          : not in cache (or expired)
 *  - NOT_FOUND_SENTINEL : cached as "not found on Spotify"
 *  - string URL    : cached album URL
 */
export async function getCached(artist, title) {
  const key = cacheKey(artist, title);
  const result = await chrome.storage.local.get(key);
  const entry = result[key];
  if (!entry) return null;

  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    await chrome.storage.local.remove(key);
    return null;
  }

  return entry.url === null ? NOT_FOUND_SENTINEL : entry.url;
}

/** url: string if found, null if not found on Spotify */
export async function setCached(artist, title, url) {
  await evictIfNeeded();
  const key = cacheKey(artist, title);
  await chrome.storage.local.set({ [key]: { url, timestamp: Date.now() } });
}

async function evictIfNeeded() {
  let bytesInUse;
  try {
    bytesInUse = await chrome.storage.local.getBytesInUse(null);
  } catch {
    return; // not available in all test environments
  }
  if (bytesInUse < CACHE_MAX_BYTES) return;

  const all = await chrome.storage.local.get(null);
  const entries = Object.entries(all)
    .filter(([k]) => k.startsWith('cache:'))
    .sort(([, a], [, b]) => a.timestamp - b.timestamp);

  const toRemove = entries
    .slice(0, Math.ceil(entries.length * 0.2))
    .map(([k]) => k);

  if (toRemove.length > 0) {
    await chrome.storage.local.remove(toRemove);
  }
}

export async function clearCache() {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('cache:'));
  if (keys.length > 0) {
    await chrome.storage.local.remove(keys);
  }
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=cache
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add utils/cache.js tests/cache.test.js
git commit -m "feat: cache utility with TTL and eviction"
```

---

## Task 3: Throttle Queue Utility

**Files:**
- Create: `utils/throttle.js`
- Create: `tests/throttle.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/throttle.test.js`:

```javascript
import { createQueue } from '../utils/throttle.js';

describe('createQueue', () => {
  it('executes a single task and returns its result', async () => {
    const queue = createQueue(3);
    const result = await queue(() => Promise.resolve(42));
    expect(result).toBe(42);
  });

  it('runs at most maxConcurrent tasks simultaneously', async () => {
    const queue = createQueue(2);
    let running = 0;
    let maxRunning = 0;

    const task = () =>
      new Promise((resolve) => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        setTimeout(() => { running--; resolve(); }, 10);
      });

    await Promise.all([task, task, task, task].map((t) => queue(t)));
    expect(maxRunning).toBeLessThanOrEqual(2);
  });

  it('processes all tasks even when queue exceeds concurrency limit', async () => {
    const queue = createQueue(2);
    const results = [];
    for (const n of [1, 2, 3, 4, 5]) {
      results.push(await queue(() => Promise.resolve(n)));
    }
    expect(results).toEqual([1, 2, 3, 4, 5]);
  });

  it('propagates task errors without stopping the queue', async () => {
    const queue = createQueue(3);
    await expect(queue(() => Promise.reject(new Error('oops')))).rejects.toThrow('oops');
    const result = await queue(() => Promise.resolve('ok'));
    expect(result).toBe('ok');
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=throttle
```

Expected: FAIL — "Cannot find module '../utils/throttle.js'"

- [ ] **Step 3: Implement `utils/throttle.js`**

```javascript
export function createQueue(maxConcurrent = 3) {
  let running = 0;
  const queue = [];

  function next() {
    if (running >= maxConcurrent || queue.length === 0) return;
    const { fn, resolve, reject } = queue.shift();
    running++;
    Promise.resolve()
      .then(() => fn())
      .then((result) => { running--; resolve(result); next(); })
      .catch((err) => { running--; reject(err); next(); });
  }

  return function enqueue(fn) {
    return new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
  };
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=throttle
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add utils/throttle.js tests/throttle.test.js
git commit -m "feat: concurrent throttle queue utility"
```

---

## Task 4: DOM Selectors

**Files:**
- Create: `content/selectors.js`
- Create: `tests/dom-selectors.test.js`

Note: These tests use jsdom — the `@jest-environment jsdom` docblock at the top of the file sets this.

- [ ] **Step 1: Write failing tests**

Create `tests/dom-selectors.test.js`:

```javascript
/**
 * @jest-environment jsdom
 */
import {
  extractArtist,
  extractTitle,
  findListingRows,
  findPriceCell,
} from '../content/selectors.js';

function makeRow(cells) {
  const tr = document.createElement('tr');
  cells.forEach((html) => {
    const td = document.createElement('td');
    // Build DOM from description string using a text-safe parser
    const range = document.createRange();
    const fragment = range.createContextualFragment(html);
    td.appendChild(fragment);
    tr.appendChild(td);
  });
  return tr;
}

describe('extractArtist', () => {
  it('extracts artist from marketplace selector', () => {
    const a = document.createElement('a');
    a.textContent = 'The Beatles';
    const div = document.createElement('div');
    div.className = 'item_description_title';
    div.appendChild(a);
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.appendChild(div);
    row.appendChild(td);
    expect(extractArtist(row)).toBe('The Beatles');
  });

  it('extracts artist from seller profile selector', () => {
    const span = document.createElement('span');
    span.className = 'artist';
    span.textContent = 'Pink Floyd';
    const td = document.createElement('td');
    td.className = 'seller_info';
    td.appendChild(span);
    const row = document.createElement('tr');
    row.appendChild(td);
    expect(extractArtist(row)).toBe('Pink Floyd');
  });

  it('returns null when no artist found', () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Nothing here';
    row.appendChild(td);
    expect(extractArtist(row)).toBeNull();
  });
});

describe('extractTitle', () => {
  it('extracts title from item_description_title (strips artist link)', () => {
    const a = document.createElement('a');
    a.textContent = 'The Beatles';
    const div = document.createElement('div');
    div.className = 'item_description_title';
    div.appendChild(a);
    div.appendChild(document.createTextNode(' - Abbey Road'));
    const td = document.createElement('td');
    td.appendChild(div);
    const row = document.createElement('tr');
    row.appendChild(td);
    expect(extractTitle(row)).toBe('Abbey Road');
  });

  it('extracts title from seller_info', () => {
    const span = document.createElement('span');
    span.className = 'title';
    span.textContent = 'The Dark Side of the Moon';
    const td = document.createElement('td');
    td.className = 'seller_info';
    td.appendChild(span);
    const row = document.createElement('tr');
    row.appendChild(td);
    expect(extractTitle(row)).toBe('The Dark Side of the Moon');
  });

  it('returns null when no title found', () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Nothing';
    row.appendChild(td);
    expect(extractTitle(row)).toBeNull();
  });
});

describe('findListingRows', () => {
  it('finds rows by tr.shortcut_navigable', () => {
    document.body.textContent = '';
    const table = document.createElement('table');
    for (let i = 0; i < 2; i++) {
      const tr = document.createElement('tr');
      tr.className = 'shortcut_navigable';
      table.appendChild(tr);
    }
    document.body.appendChild(table);
    expect(findListingRows(document)).toHaveLength(2);
  });

  it('falls back to .item_description when no tr found', () => {
    document.body.textContent = '';
    for (let i = 0; i < 2; i++) {
      const div = document.createElement('div');
      div.className = 'item_description';
      document.body.appendChild(div);
    }
    expect(findListingRows(document)).toHaveLength(2);
  });

  it('returns empty array when no rows found', () => {
    document.body.textContent = '';
    const div = document.createElement('div');
    div.textContent = 'No listings';
    document.body.appendChild(div);
    expect(findListingRows(document)).toEqual([]);
  });
});

describe('findPriceCell', () => {
  it('finds td.item_price', () => {
    const row = document.createElement('tr');
    const td1 = document.createElement('td');
    td1.textContent = 'artist';
    const td2 = document.createElement('td');
    td2.className = 'item_price';
    td2.textContent = '$10';
    row.appendChild(td1);
    row.appendChild(td2);
    expect(findPriceCell(row).classList.contains('item_price')).toBe(true);
  });

  it('falls back to the row itself when no price cell found', () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Only one cell';
    row.appendChild(td);
    expect(findPriceCell(row)).toBe(row);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=dom-selectors
```

Expected: FAIL — "Cannot find module '../content/selectors.js'"

- [ ] **Step 3: Implement `content/selectors.js`**

```javascript
export const SELECTORS = {
  listingRows: ['tr.shortcut_navigable', '.item_description'],
  artist: ['.item_description_title a', '.seller_info .artist', '[data-artist]'],
  title: ['.item_description_title', '.seller_info .title', '[data-title]'],
  priceCell: ['td.item_price', '.item_price', 'td:last-child'],
};

export function extractArtist(row) {
  for (const sel of SELECTORS.artist) {
    const el = row.querySelector(sel);
    if (el) return el.textContent.trim();
  }
  return null;
}

export function extractTitle(row) {
  for (const sel of SELECTORS.title) {
    const el = row.querySelector(sel);
    if (!el) continue;
    const clone = el.cloneNode(true);
    // Remove artist links to isolate the title text
    clone.querySelectorAll('a').forEach((a) => a.remove());
    const text = clone.textContent.trim().replace(/^[-\u2013\u2014]\s*/, '');
    if (text) return text;
  }
  return null;
}

export function findListingRows(root = document) {
  for (const sel of SELECTORS.listingRows) {
    const rows = root.querySelectorAll(sel);
    if (rows.length > 0) return Array.from(rows);
  }
  return [];
}

export function findPriceCell(row) {
  for (const sel of SELECTORS.priceCell) {
    const el = row.querySelector(sel);
    if (el) return el;
  }
  return row;
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=dom-selectors
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add content/selectors.js tests/dom-selectors.test.js
git commit -m "feat: DOM selector helpers for Discogs listing rows"
```

---

## Task 5: PKCE Helpers

**Files:**
- Create: `utils/pkce.js`
- Create: `tests/pkce.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/pkce.test.js`:

```javascript
import { generateCodeVerifier, generateCodeChallenge } from '../utils/pkce.js';

describe('generateCodeVerifier', () => {
  it('returns a non-empty string', () => {
    const verifier = generateCodeVerifier();
    expect(typeof verifier).toBe('string');
    expect(verifier.length).toBeGreaterThan(0);
  });

  it('returns URL-safe base64 (no +, /, =)', () => {
    const verifier = generateCodeVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it('generates different values each time', () => {
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier());
  });
});

describe('generateCodeChallenge', () => {
  it('returns a non-empty URL-safe base64 string', async () => {
    const verifier = generateCodeVerifier();
    const challenge = await generateCodeChallenge(verifier);
    expect(typeof challenge).toBe('string');
    expect(challenge).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it('is deterministic for the same verifier', async () => {
    const verifier = 'test_verifier_abc123';
    const c1 = await generateCodeChallenge(verifier);
    const c2 = await generateCodeChallenge(verifier);
    expect(c1).toBe(c2);
  });

  it('produces different challenges for different verifiers', async () => {
    const c1 = await generateCodeChallenge('verifier_one');
    const c2 = await generateCodeChallenge('verifier_two');
    expect(c1).not.toBe(c2);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=pkce
```

Expected: FAIL — "Cannot find module '../utils/pkce.js'"

- [ ] **Step 3: Implement `utils/pkce.js`**

```javascript
export function generateCodeVerifier() {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode(...array))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

export async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=pkce
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add utils/pkce.js tests/pkce.test.js
git commit -m "feat: OAuth PKCE code verifier and challenge helpers"
```

---

## Task 6: Spotify Provider

**Files:**
- Create: `providers/spotify.js`
- Create: `tests/spotify-search.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/spotify-search.test.js`:

```javascript
import fetchMock from 'jest-fetch-mock';
import {
  search,
  getStoredTokens,
  storeTokens,
  clearTokens,
} from '../providers/spotify.js';

const MOCK_ALBUM_ID = 'abc123';
const MOCK_ALBUM_URL = `https://open.spotify.com/album/${MOCK_ALBUM_ID}`;

function albumResponse(albumId) {
  return JSON.stringify({
    albums: { items: albumId ? [{ id: albumId }] : [] },
  });
}

beforeEach(() => {
  fetchMock.resetMocks();
  chrome.storage.local.clear();
});

describe('token storage', () => {
  it('stores and retrieves tokens', async () => {
    await storeTokens({ accessToken: 'token123', refreshToken: 'refresh456', expiresIn: 3600 });
    const tokens = await getStoredTokens();
    expect(tokens.accessToken).toBe('token123');
    expect(tokens.refreshToken).toBe('refresh456');
    expect(tokens.tokenExpiry).toBeGreaterThan(Date.now());
  });

  it('clearTokens removes all token keys', async () => {
    await storeTokens({ accessToken: 'a', refreshToken: 'b', expiresIn: 3600 });
    await clearTokens();
    const tokens = await getStoredTokens();
    expect(tokens.accessToken).toBeNull();
    expect(tokens.refreshToken).toBeNull();
  });
});

describe('search', () => {
  beforeEach(async () => {
    await chrome.storage.local.set({
      spotify_access_token: 'mock_token',
      spotify_refresh_token: 'refresh',
      spotify_token_expiry: Date.now() + 3600 * 1000,
    });
  });

  it('returns found=true and URL on exact match', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID));
    const result = await search('The Beatles', 'Abbey Road');
    expect(result.found).toBe(true);
    expect(result.url).toBe(MOCK_ALBUM_URL);
  });

  it('falls back to fuzzy search when exact returns no results', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID));
    const result = await search('The Beatles', 'Abbey Road');
    expect(result.found).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns found=false when both searches return nothing', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(null));
    const result = await search('Nonexistent', 'Nothing');
    expect(result.found).toBe(false);
    expect(result.url).toBeNull();
  });

  it('returns found=false when not authenticated', async () => {
    await clearTokens();
    const result = await search('Artist', 'Title');
    expect(result.found).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns found=false on 5xx errors without throwing', async () => {
    fetchMock.mockResponseOnce('', { status: 503 });
    const result = await search('Artist', 'Title');
    expect(result.found).toBe(false);
  });

  it('retries on 429 up to 3 times then returns false', async () => {
    const retryHeader = { 'Retry-After': '0' };
    fetchMock
      .mockResponseOnce('', { status: 429, headers: retryHeader })
      .mockResponseOnce('', { status: 429, headers: retryHeader })
      .mockResponseOnce('', { status: 429, headers: retryHeader });
    const result = await search('Artist', 'Title');
    expect(result.found).toBe(false);
  }, 10000);

  it('uses correct query format for exact search', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID));
    await search('Pink Floyd', 'The Wall');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('artist:Pink Floyd album:The Wall');
    expect(url.searchParams.get('type')).toBe('album');
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=spotify-search
```

Expected: FAIL — "Cannot find module '../providers/spotify.js'"

- [ ] **Step 3: Implement `providers/spotify.js`**

```javascript
import { generateCodeVerifier, generateCodeChallenge } from '../utils/pkce.js';

// Replace with your Spotify Developer App client_id (see Task 12)
export const CLIENT_ID = 'YOUR_SPOTIFY_CLIENT_ID';

const TOKEN_KEYS = {
  accessToken: 'spotify_access_token',
  refreshToken: 'spotify_refresh_token',
  tokenExpiry: 'spotify_token_expiry',
};

// ── Token storage ──────────────────────────────────────────────────────────

export async function getStoredTokens() {
  const result = await chrome.storage.local.get(Object.values(TOKEN_KEYS));
  return {
    accessToken: result[TOKEN_KEYS.accessToken] ?? null,
    refreshToken: result[TOKEN_KEYS.refreshToken] ?? null,
    tokenExpiry: result[TOKEN_KEYS.tokenExpiry] ?? 0,
  };
}

export async function storeTokens({ accessToken, refreshToken, expiresIn }) {
  await chrome.storage.local.set({
    [TOKEN_KEYS.accessToken]: accessToken,
    [TOKEN_KEYS.refreshToken]: refreshToken,
    [TOKEN_KEYS.tokenExpiry]: Date.now() + expiresIn * 1000,
  });
}

export async function clearTokens() {
  await chrome.storage.local.remove(Object.values(TOKEN_KEYS));
}

export async function isAuthenticated() {
  const { accessToken } = await getStoredTokens();
  return !!accessToken;
}

// ── Token refresh ──────────────────────────────────────────────────────────

async function getValidAccessToken() {
  const { accessToken, refreshToken, tokenExpiry } = await getStoredTokens();
  if (!accessToken) return null;
  if (Date.now() < tokenExpiry - 60_000) return accessToken; // 1 min buffer
  if (!refreshToken) { await clearTokens(); return null; }

  try {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
      }),
    });
    if (!res.ok) { await clearTokens(); return null; }
    const data = await res.json();
    await storeTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? refreshToken,
      expiresIn: data.expires_in,
    });
    return data.access_token;
  } catch {
    return null;
  }
}

// ── Spotify API search ─────────────────────────────────────────────────────

async function searchSpotify(query, accessToken) {
  const url = new URL('https://api.spotify.com/v1/search');
  url.searchParams.set('q', query);
  url.searchParams.set('type', 'album');
  url.searchParams.set('limit', '1');

  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      return null; // network error — fail silently
    }

    if (res.ok) {
      const data = await res.json();
      const album = data.albums?.items?.[0];
      return album ? `https://open.spotify.com/album/${album.id}` : null;
    }

    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') ?? '1', 10);
      await new Promise((r) => setTimeout(r, (retryAfter || 1) * 1000 * (attempt + 1)));
      continue;
    }

    return null; // 401, 5xx — fail silently
  }

  return null; // exhausted retries
}

export async function search(artist, title) {
  const accessToken = await getValidAccessToken();
  if (!accessToken) return { found: false, url: null };

  const exactUrl = await searchSpotify(`artist:${artist} album:${title}`, accessToken);
  if (exactUrl) return { found: true, url: exactUrl };

  const fuzzyUrl = await searchSpotify(`${artist} ${title}`, accessToken);
  if (fuzzyUrl) return { found: true, url: fuzzyUrl };

  return { found: false, url: null };
}

// ── OAuth helpers ──────────────────────────────────────────────────────────

async function exchangeCodeForTokens(code, redirectUri, verifier) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: CLIENT_ID,
      code_verifier: verifier,
    }),
  });
  if (!res.ok) throw new Error(`Token exchange failed: ${res.status}`);
  const data = await res.json();
  await storeTokens({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
  });
}

async function loginChrome() {
  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const redirectUri = chrome.identity.getRedirectURL();

  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.searchParams.set('client_id', CLIENT_ID);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('scope', '');

  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true,
  });

  const url = new URL(responseUrl);
  const code = url.searchParams.get('code');
  if (!code) throw new Error('No authorization code in OAuth response');
  await exchangeCodeForTokens(code, redirectUri, verifier);
}

async function loginFirefox() {
  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const extensionId = browser.runtime.id;
  const redirectUri = `moz-extension://${extensionId}/oauth-callback.html`;

  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.searchParams.set('client_id', CLIENT_ID);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('scope', '');

  await chrome.storage.local.set({ pkce_verifier: verifier, pkce_redirect_uri: redirectUri });
  await browser.tabs.create({ url: authUrl.toString() });

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      chrome.runtime.onMessage.removeListener(listener);
      reject(new Error('OAuth timeout after 2 minutes'));
    }, 120_000);

    function listener(message) {
      if (message.type !== 'oauth_callback') return false;
      clearTimeout(timeout);
      chrome.runtime.onMessage.removeListener(listener);
      if (message.error) { reject(new Error(message.error)); return; }
      exchangeCodeForTokens(message.code, redirectUri, verifier).then(resolve).catch(reject);
    }

    chrome.runtime.onMessage.addListener(listener);
  });
}

export async function login() {
  if (typeof chrome !== 'undefined' && chrome.identity?.launchWebAuthFlow) {
    return loginChrome();
  }
  return loginFirefox();
}

export async function logout() {
  await clearTokens();
}

// ── Provider interface ─────────────────────────────────────────────────────

export default { name: 'spotify', isAuthenticated, login, logout, search };
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=spotify-search
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add providers/spotify.js tests/spotify-search.test.js
git commit -m "feat: Spotify provider — search, token storage, OAuth PKCE"
```

---

## Task 7: Firefox OAuth Callback Page

**Files:**
- Create: `oauth-callback.html`

No automated tests — this page is tested manually in Firefox.

- [ ] **Step 1: Create `oauth-callback.html`**

The page reads the OAuth code from the URL query string and sends it to the service worker via `chrome.runtime.sendMessage`. It does NOT render untrusted content; only safe status text is written using `textContent`.

```html
<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="UTF-8">
  <title>Spotify verbinding...</title>
  <style>
    body { font-family: sans-serif; text-align: center; padding: 40px; color: #333; }
    .status { font-size: 18px; margin-top: 20px; }
  </style>
</head>
<body>
  <p class="status" id="msg">Spotify verbinding wordt voltooid...</p>
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search);
      var code = params.get('code');
      var error = params.get('error');
      var msgEl = document.getElementById('msg');

      if (code) {
        chrome.runtime.sendMessage({ type: 'oauth_callback', code: code }, function () {
          msgEl.textContent = 'Verbonden! Je kunt dit tabblad sluiten.';
        });
      } else {
        chrome.runtime.sendMessage({
          type: 'oauth_callback',
          error: error || 'unknown_error',
        });
        msgEl.textContent = 'Verbinding mislukt. Probeer opnieuw via de extension.';
      }
    })();
  </script>
</body>
</html>
```

- [ ] **Step 2: Commit**

```bash
git add oauth-callback.html
git commit -m "feat: Firefox OAuth callback page"
```

---

## Task 8: Service Worker

**Files:**
- Create: `background.js`
- Create: `tests/background.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/background.test.js`:

```javascript
import { jest } from '@jest/globals';

// Mock dependencies before importing the module under test
jest.mock('../utils/cache.js');
jest.mock('../providers/spotify.js');

const cacheModule = await import('../utils/cache.js');
const spotifyDefault = (await import('../providers/spotify.js')).default;
const { handleSearch } = await import('../background.js');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('handleSearch', () => {
  it('returns not_found for missing artist or title', async () => {
    const result = await handleSearch('', 'Title');
    expect(result.type).toBe('not_found');
    expect(cacheModule.getCached).not.toHaveBeenCalled();
  });

  it('returns cached URL on cache hit', async () => {
    cacheModule.getCached.mockResolvedValue('https://open.spotify.com/album/cached');
    const result = await handleSearch('Artist', 'Title');
    expect(result).toEqual({ type: 'found', url: 'https://open.spotify.com/album/cached' });
    expect(spotifyDefault.search).not.toHaveBeenCalled();
  });

  it('returns not_found on cached NOT_FOUND_SENTINEL', async () => {
    cacheModule.getCached.mockResolvedValue('NOT_FOUND');
    const result = await handleSearch('Artist', 'Title');
    expect(result.type).toBe('not_found');
  });

  it('returns not_authenticated when not logged in and no cache', async () => {
    cacheModule.getCached.mockResolvedValue(null);
    spotifyDefault.isAuthenticated.mockResolvedValue(false);
    const result = await handleSearch('Artist', 'Title');
    expect(result.type).toBe('not_authenticated');
  });

  it('searches Spotify and caches result on cache miss', async () => {
    cacheModule.getCached.mockResolvedValue(null);
    spotifyDefault.isAuthenticated.mockResolvedValue(true);
    spotifyDefault.search.mockResolvedValue({ found: true, url: 'https://open.spotify.com/album/new' });
    const result = await handleSearch('Artist', 'Title');
    expect(result).toEqual({ type: 'found', url: 'https://open.spotify.com/album/new' });
    expect(cacheModule.setCached).toHaveBeenCalledWith('Artist', 'Title', 'https://open.spotify.com/album/new');
  });

  it('caches null and returns not_found when search finds nothing', async () => {
    cacheModule.getCached.mockResolvedValue(null);
    spotifyDefault.isAuthenticated.mockResolvedValue(true);
    spotifyDefault.search.mockResolvedValue({ found: false, url: null });
    const result = await handleSearch('Artist', 'Title');
    expect(result.type).toBe('not_found');
    expect(cacheModule.setCached).toHaveBeenCalledWith('Artist', 'Title', null);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=background
```

Expected: FAIL — "Cannot find module '../background.js'"

- [ ] **Step 3: Implement `background.js`**

```javascript
import spotifyProvider from './providers/spotify.js';
import { getCached, setCached, clearCache, NOT_FOUND_SENTINEL } from './utils/cache.js';

const activeProvider = spotifyProvider;

// ── Message router ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handlers = {
    search: () => handleSearch(message.artist, message.title).then(sendResponse),
    login: () =>
      activeProvider
        .login()
        .then(() => sendResponse({ success: true }))
        .catch((err) => sendResponse({ success: false, error: err.message })),
    logout: () =>
      Promise.all([activeProvider.logout(), clearCache()])
        .then(() => sendResponse({ success: true })),
    get_auth_status: () =>
      activeProvider.isAuthenticated().then((authenticated) => sendResponse({ authenticated })),
  };

  const handler = handlers[message.type];
  if (handler) {
    handler();
    return true; // keep channel open for async response
  }
});

// ── Search handler (exported for unit testing) ─────────────────────────────

export async function handleSearch(artist, title) {
  if (!artist || !title) return { type: 'not_found' };

  const cached = await getCached(artist, title);
  if (cached === NOT_FOUND_SENTINEL) return { type: 'not_found' };
  if (cached !== null) return { type: 'found', url: cached };

  const authenticated = await activeProvider.isAuthenticated();
  if (!authenticated) return { type: 'not_authenticated' };

  const result = await activeProvider.search(artist, title);
  await setCached(artist, title, result.url);

  return result.found
    ? { type: 'found', url: result.url }
    : { type: 'not_found' };
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=background
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add background.js tests/background.test.js
git commit -m "feat: service worker message router with cache + provider wiring"
```

---

## Task 9: Content Script

**Files:**
- Create: `content/discogs-injector.js`
- Create: `tests/injector.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/injector.test.js`:

```javascript
/**
 * @jest-environment jsdom
 */
import { injectPillButton, processRow, DSF_ATTR } from '../content/discogs-injector.js';

describe('injectPillButton', () => {
  it('injects a pill button with the correct href', () => {
    const container = document.createElement('td');
    const url = 'https://open.spotify.com/album/abc';
    injectPillButton(container, url);
    const btn = container.querySelector('a.dsf-pill');
    expect(btn).not.toBeNull();
    expect(btn.href).toBe(url);
    expect(btn.target).toBe('_blank');
    expect(btn.rel).toContain('noopener');
  });

  it('does not inject a second pill if one already exists', () => {
    const container = document.createElement('td');
    injectPillButton(container, 'https://open.spotify.com/album/abc');
    injectPillButton(container, 'https://open.spotify.com/album/abc');
    expect(container.querySelectorAll('a.dsf-pill')).toHaveLength(1);
  });
});

describe('processRow', () => {
  function makeListingRow() {
    const row = document.createElement('tr');

    const titleDiv = document.createElement('div');
    titleDiv.className = 'item_description_title';
    const a = document.createElement('a');
    a.textContent = 'Artist';
    titleDiv.appendChild(a);
    titleDiv.appendChild(document.createTextNode(' - Title'));
    const td1 = document.createElement('td');
    td1.appendChild(titleDiv);

    const td2 = document.createElement('td');
    td2.className = 'item_price';
    td2.textContent = '$10';

    row.appendChild(td1);
    row.appendChild(td2);
    return row;
  }

  it('marks row as processed to avoid double-processing', async () => {
    const row = makeListingRow();
    chrome.runtime.sendMessage.mockImplementation((_msg, cb) => cb({ type: 'not_found' }));
    await processRow(row);
    expect(row.getAttribute(DSF_ATTR)).toBe('done');
  });

  it('skips rows already marked as processed', async () => {
    const row = document.createElement('tr');
    row.setAttribute(DSF_ATTR, 'done');
    await processRow(row);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('skips rows with no extractable artist or title', async () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'No useful info here';
    row.appendChild(td);
    await processRow(row);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('injects pill when service worker returns found', async () => {
    const row = makeListingRow();
    chrome.runtime.sendMessage.mockImplementation((_msg, cb) =>
      cb({ type: 'found', url: 'https://open.spotify.com/album/xyz' })
    );
    await processRow(row);
    expect(row.querySelector('a.dsf-pill')).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test -- --testPathPattern=injector
```

Expected: FAIL — "Cannot find module '../content/discogs-injector.js'"

- [ ] **Step 3: Implement `content/discogs-injector.js`**

```javascript
import { createQueue } from '../utils/throttle.js';
import { extractArtist, extractTitle, findListingRows, findPriceCell } from './selectors.js';

export const DSF_ATTR = 'data-dsf-processed';
const queue = createQueue(3);

// ── Pill button ────────────────────────────────────────────────────────────

function buildSpotifyIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'white');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    'M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2z' +
    'm4.586 14.424a.622.622 0 01-.857.207c-2.348-1.435-5.304-1.76-8.785-.964a' +
    '.622.622 0 11-.277-1.215c3.809-.87 7.076-.496 9.712 1.115a.622.622 0 01.207.857z' +
    'm1.223-2.722a.779.779 0 01-1.072.257C14.14 12.28 11.02 11.862 7.2 12.927a' +
    '.779.779 0 01-.356-1.517c4.244-1.147 7.692-.652 10.709 1.22a.779.779 0 01.256 1.072z' +
    'm.105-2.835C15.29 9.032 11.3 8.89 8.219 9.81a.935.935 0 11-.543-1.79' +
    'c3.532-1.072 9.404-.865 13.115 1.338a.935.935 0 01-.877 1.66z'
  );
  svg.appendChild(path);
  return svg;
}

export function injectPillButton(container, url) {
  if (container.querySelector('a.dsf-pill')) return; // already injected

  const btn = document.createElement('a');
  btn.className = 'dsf-pill';
  btn.href = url;
  btn.target = '_blank';
  btn.rel = 'noopener noreferrer';
  btn.title = 'Open op Spotify';
  btn.style.cssText = [
    'display:inline-flex', 'align-items:center', 'gap:4px',
    'background:#1DB954', 'color:white', 'border-radius:20px',
    'padding:3px 10px', 'font-size:11px', 'font-weight:bold',
    'text-decoration:none', 'margin-left:8px', 'vertical-align:middle',
  ].join(';');

  btn.appendChild(buildSpotifyIcon());
  const label = document.createElement('span');
  label.textContent = 'Play';
  btn.appendChild(label);

  container.appendChild(btn);
}

// ── Row processing ─────────────────────────────────────────────────────────

export async function processRow(row) {
  if (row.getAttribute(DSF_ATTR) === 'done') return;

  const artist = extractArtist(row);
  const title = extractTitle(row);
  if (!artist || !title) return;

  row.setAttribute(DSF_ATTR, 'done');

  await queue(
    () =>
      new Promise((resolve) => {
        chrome.runtime.sendMessage({ type: 'search', artist, title }, (response) => {
          if (response?.type === 'found') {
            injectPillButton(findPriceCell(row), response.url);
          }
          resolve();
        });
      })
  );
}

// ── Initialisation ─────────────────────────────────────────────────────────

function processAllRows() {
  findListingRows(document).forEach((row) => processRow(row));
}

const observer = new MutationObserver(() => processAllRows());
observer.observe(document.body, { childList: true, subtree: true });
processAllRows();
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test -- --testPathPattern=injector
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add content/discogs-injector.js tests/injector.test.js
git commit -m "feat: content script with MutationObserver, throttle queue, pill injection"
```

---

## Task 10: Popup

**Files:**
- Create: `popup/popup.html`
- Create: `popup/popup.js`

No automated tests — tested manually in browser.

- [ ] **Step 1: Create `popup/popup.html`**

```html
<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="UTF-8">
  <title>DiscogsStreamFinder</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      width: 240px; padding: 16px; background: #191414; color: #fff;
    }
    h1 { font-size: 14px; font-weight: 700; margin-bottom: 12px; color: #1DB954; }
    .status { font-size: 12px; color: #aaa; margin-bottom: 16px; min-height: 16px; }
    .status.connected { color: #1DB954; }
    button {
      width: 100%; padding: 10px; border: none; border-radius: 20px;
      font-size: 13px; font-weight: 700; cursor: pointer;
    }
    button:hover { opacity: 0.85; }
    #btn-login { background: #1DB954; color: #000; }
    #btn-logout { background: #333; color: #fff; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <h1>DiscogsStreamFinder</h1>
  <p class="status" id="status">Laden...</p>
  <button id="btn-login" class="hidden">Verbind met Spotify</button>
  <button id="btn-logout" class="hidden">Uitloggen</button>
  <script src="../dist/popup.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create `popup/popup.js`**

```javascript
const statusEl = document.getElementById('status');
const btnLogin = document.getElementById('btn-login');
const btnLogout = document.getElementById('btn-logout');

async function updateUI() {
  const response = await chrome.runtime.sendMessage({ type: 'get_auth_status' });
  if (response?.authenticated) {
    statusEl.textContent = 'Verbonden met Spotify';
    statusEl.className = 'status connected';
    btnLogin.classList.add('hidden');
    btnLogout.classList.remove('hidden');
  } else {
    statusEl.textContent = 'Niet verbonden';
    statusEl.className = 'status';
    btnLogin.classList.remove('hidden');
    btnLogout.classList.add('hidden');
  }
}

btnLogin.addEventListener('click', async () => {
  statusEl.textContent = 'Verbinding maken...';
  btnLogin.disabled = true;
  const response = await chrome.runtime.sendMessage({ type: 'login' });
  btnLogin.disabled = false;
  if (response?.success) {
    await updateUI();
  } else {
    statusEl.textContent = 'Verbinding mislukt. Probeer opnieuw.';
  }
});

btnLogout.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'logout' });
  await updateUI();
});

updateUI();
```

- [ ] **Step 3: Commit**

```bash
git add popup/popup.html popup/popup.js
git commit -m "feat: extension popup with login/logout UI"
```

---

## Task 11: Placeholder Icons

**Files:**
- Create: `icons/icon-16.png`, `icons/icon-48.png`, `icons/icon-128.png`
- Modify: `manifest.json`

- [ ] **Step 1: Generate placeholder icon files**

Run this in the terminal to create minimal PNG icons (1×1 green pixel):

```bash
node -e "
const fs = require('fs');
const buf = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
fs.writeFileSync('icons/icon-16.png', buf);
fs.writeFileSync('icons/icon-48.png', buf);
fs.writeFileSync('icons/icon-128.png', buf);
console.log('Icons created (replace with real icons before publishing)');
"
```

Note: Replace with real 16×16, 48×48, 128×128 icons before publishing to any store.

- [ ] **Step 2: Update `manifest.json` — replace the `"action"` block**

Find this block in `manifest.json`:
```json
"action": {
  "default_popup": "popup/popup.html"
},
```

Replace it with:
```json
"icons": {
  "16": "icons/icon-16.png",
  "48": "icons/icon-48.png",
  "128": "icons/icon-128.png"
},
"action": {
  "default_popup": "popup/popup.html",
  "default_icon": {
    "16": "icons/icon-16.png",
    "48": "icons/icon-48.png"
  }
},
```

- [ ] **Step 3: Commit**

```bash
git add icons/ manifest.json
git commit -m "chore: placeholder icons and manifest icon references"
```

---

## Task 12: Build, Configure Spotify Client ID, and Verify

**Files:**
- Modify: `providers/spotify.js` (replace placeholder CLIENT_ID)
- Create: `build.sh`
- Create: `build.ps1`

- [ ] **Step 1: Register Spotify Developer App**

1. Go to https://developer.spotify.com/dashboard and log in
2. Click "Create App"
3. Fill in: Name = "DiscogsStreamFinder"
4. Note: the Redirect URI for Chrome is added after loading the extension (step 5 below)
5. Copy the **Client ID** shown on the app page

- [ ] **Step 2: Replace the placeholder CLIENT_ID in `providers/spotify.js`**

Change line 4 from:
```javascript
export const CLIENT_ID = 'YOUR_SPOTIFY_CLIENT_ID';
```
to your actual client ID:
```javascript
export const CLIENT_ID = 'your_actual_client_id_here';
```

- [ ] **Step 3: Run all tests**

```bash
npm test
```

Expected: All test suites PASS with 0 failures.

- [ ] **Step 4: Build the extension**

```bash
npm run build
```

Expected: `dist/background.js`, `dist/content.js`, `dist/popup.js` created without errors.

- [ ] **Step 5: Load extension in Chrome and complete Spotify app setup**

1. Go to `chrome://extensions/` → enable "Developer mode"
2. Click "Load unpacked" → select the `DiscogsStreamFinder` directory
3. Note the extension ID shown (e.g. `abcdefghijklmnopqrstuvwxyz123456`)
4. Back in the Spotify Developer Dashboard, add this Redirect URI:
   `https://<extension-id>.chromiumapp.org/`
5. Save the Spotify app settings

- [ ] **Step 6: Load extension in Firefox**

1. Go to `about:debugging#/runtime/this-firefox`
2. Click "Load Temporary Add-on" → select `manifest.json`

- [ ] **Step 7: Create `build.sh` (Linux/Mac packaging)**

```bash
#!/usr/bin/env bash
set -e
node build.js
rm -f discogs-stream-finder.zip
zip -r discogs-stream-finder.zip \
  manifest.json dist/ popup/ icons/ oauth-callback.html \
  --exclude "*.test.js"
echo "Packaged -> discogs-stream-finder.zip"
```

- [ ] **Step 8: Create `build.ps1` (Windows packaging)**

```powershell
node build.js
Remove-Item -ErrorAction SilentlyContinue discogs-stream-finder.zip
$items = @('manifest.json','dist','popup','icons','oauth-callback.html')
Compress-Archive -Path $items -DestinationPath discogs-stream-finder.zip -Force
Write-Host "Packaged -> discogs-stream-finder.zip"
```

- [ ] **Step 9: Commit**

```bash
git add build.sh build.ps1 providers/spotify.js
git commit -m "chore: build scripts and Spotify client ID configured"
```

---

## Task 13: Manual Acceptance Testing

Work through this checklist in Chrome, Edge, and Firefox before marking the feature complete.

- [ ] **Login:** Open extension popup → click "Verbind met Spotify" → complete OAuth → popup shows "Verbonden met Spotify" in green
- [ ] **Seller profile:** Visit `https://www.discogs.com/seller/mvc.be/profile` → green "Play" pill buttons appear next to known album listings
- [ ] **Marketplace:** Visit `https://www.discogs.com/sell/list` → pill buttons appear
- [ ] **No result:** Find a very obscure listing → no button shown, no error, page unchanged
- [ ] **Pill click:** Click a pill button → Spotify web player opens in a new tab at the correct album
- [ ] **Cache:** Reload the same page → buttons appear immediately without delay
- [ ] **Infinite scroll:** Scroll down on a long seller profile → new rows also receive buttons
- [ ] **50+ listings page:** Buttons appear gradually (max 3 at a time) — no 429 rate limit errors in DevTools Network tab
- [ ] **Logout:** Open popup → click "Uitloggen" → reload Discogs → no buttons visible
- [ ] **Chrome:** All above pass
- [ ] **Edge:** All above pass
- [ ] **Firefox:** All above pass (using Firefox OAuth flow)

- [ ] **Final commit**

```bash
git add .
git commit -m "feat: DiscogsStreamFinder v1.0.0 complete"
```
