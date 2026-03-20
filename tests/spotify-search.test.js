import fetchMock from 'jest-fetch-mock';
import {
  search,
  getStoredTokens,
  storeTokens,
  clearTokens,
} from '../providers/spotify.js';

const MOCK_ALBUM_ID = 'abc123';
const MOCK_ALBUM_URL = `https://open.spotify.com/album/${MOCK_ALBUM_ID}`;

// Build a mock Spotify search response with artist names included.
function albumResponse(albumId, artistName = null) {
  if (!albumId) return JSON.stringify({ albums: { items: [] } });
  return JSON.stringify({
    albums: {
      items: [{
        id: albumId,
        artists: artistName ? [{ name: artistName }] : [],
      }],
    },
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

  it('returns found=true and URL on exact match with matching artist', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'The Beatles'));
    const result = await search('The Beatles', 'Abbey Road');
    expect(result.found).toBe(true);
    expect(result.url).toBe(MOCK_ALBUM_URL);
  });

  it('returns found=false when exact match returns wrong artist', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Guture'))  // wrong artist
      .mockResponseOnce(albumResponse(null));                     // fuzzy also fails
    const result = await search('Gutter Culture', 'Some Album');
    expect(result.found).toBe(false);
  });

  it('falls back to fuzzy search when exact returns no results', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'The Beatles'));
    const result = await search('The Beatles', 'Abbey Road');
    expect(result.found).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns found=false when both searches return wrong artist', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Wrong Artist'))
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Wrong Artist'));
    const result = await search('Gutter Culture', 'Some Album');
    expect(result.found).toBe(false);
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
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Pink Floyd'));
    await search('Pink Floyd', 'The Wall');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('artist:Pink Floyd album:The Wall');
    expect(url.searchParams.get('type')).toBe('album');
  });

  it('uses artist-constrained fuzzy query on fallback', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Pink Floyd'));
    await search('Pink Floyd', 'The Wall');
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.searchParams.get('q')).toBe('artist:Pink Floyd The Wall');
  });
});
