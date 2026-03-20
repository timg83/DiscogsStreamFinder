import { jest } from '@jest/globals';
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
