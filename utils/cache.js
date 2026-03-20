const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const CACHE_MAX_BYTES = 8 * 1024 * 1024; // 8 MB (80% of 10 MB limit)
export const NOT_FOUND_SENTINEL = 'NOT_FOUND';

export function cacheKey(artist, title) {
  return 'cache:' + artist.toLowerCase().trim() + '|||' + title.toLowerCase().trim();
}

/**
 * Returns:
 *  - null               : not in cache (or expired)
 *  - NOT_FOUND_SENTINEL : cached as "not found on Spotify"
 *  - string URL         : cached album URL
 */
export async function getCached(artist, title) {
  const key = cacheKey(artist, title);
  const all = await chrome.storage.local.get(null);
  const entry = all[key];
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
