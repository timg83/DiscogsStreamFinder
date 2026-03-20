import fetchMock from 'jest-fetch-mock';
import {
  search,
  getStoredTokens,
  storeTokens,
  clearTokens,
} from '../providers/spotify.js';

const MOCK_ALBUM_ID = 'abc123';
const MOCK_TRACK_ID = 'trk456';
const MOCK_ALBUM_URL = `https://open.spotify.com/album/${MOCK_ALBUM_ID}`;
const MOCK_TRACK_URL = `https://open.spotify.com/track/${MOCK_TRACK_ID}`;

function albumResponse(albumId, artistName = null) {
  if (!albumId) return JSON.stringify({ albums: { items: [] } });
  return JSON.stringify({
    albums: { items: [{ id: albumId, artists: artistName ? [{ name: artistName }] : [] }] },
  });
}

function trackResponse(trackId, artistName = null) {
  if (!trackId) return JSON.stringify({ tracks: { items: [] } });
  return JSON.stringify({
    tracks: { items: [{ id: trackId, artists: artistName ? [{ name: artistName }] : [] }] },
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

  it('returns album URL on exact album match', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'The Beatles'));
    const result = await search('The Beatles', 'Abbey Road');
    expect(result.found).toBe(true);
    expect(result.url).toBe(MOCK_ALBUM_URL);
  });

  it('falls back to fuzzy album when exact returns no results', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'The Beatles'));
    const result = await search('The Beatles', 'Abbey Road');
    expect(result.found).toBe(true);
    expect(result.url).toBe(MOCK_ALBUM_URL);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to track when no album found — returns track URL', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))           // exact album miss
      .mockResponseOnce(albumResponse(null))           // fuzzy album miss
      .mockResponseOnce(trackResponse(MOCK_TRACK_ID, 'Manola')); // exact track hit
    const result = await search('Manola', 'U R Automatic');
    expect(result.found).toBe(true);
    expect(result.url).toBe(MOCK_TRACK_URL);
  });

  it('falls back to fuzzy track when exact track also misses', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(trackResponse(null))
      .mockResponseOnce(trackResponse(MOCK_TRACK_ID, 'Manola'));
    const result = await search('Manola', 'U R Automatic');
    expect(result.found).toBe(true);
    expect(result.url).toBe(MOCK_TRACK_URL);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('returns found=false when artist name does not match', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Guture'))
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(trackResponse(null))
      .mockResponseOnce(trackResponse(null));
    const result = await search('Gutter Culture', 'Some Album');
    expect(result.found).toBe(false);
  });

  it('returns found=false when all four searches return nothing', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(trackResponse(null))
      .mockResponseOnce(trackResponse(null));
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

  it('uses correct query format for exact album search', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Pink Floyd'));
    await search('Pink Floyd', 'The Wall');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('artist:Pink Floyd album:The Wall');
    expect(url.searchParams.get('type')).toBe('album');
  });

  it('uses artist-constrained fuzzy query on album fallback', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Pink Floyd'));
    await search('Pink Floyd', 'The Wall');
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.searchParams.get('q')).toBe('artist:Pink Floyd The Wall');
    expect(url.searchParams.get('type')).toBe('album');
  });

  it('uses correct query format for exact track search', async () => {
    fetchMock
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(albumResponse(null))
      .mockResponseOnce(trackResponse(MOCK_TRACK_ID, 'Manola'));
    await search('Manola', 'U R Automatic');
    const url = new URL(fetchMock.mock.calls[2][0]);
    expect(url.searchParams.get('q')).toBe('artist:Manola track:U R Automatic');
    expect(url.searchParams.get('type')).toBe('track');
  });

  it('strips trailing EP suffix from title before searching', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Charlotte De Witte'));
    await search('Charlotte De Witte', 'Roar EP');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('artist:Charlotte De Witte album:Roar');
  });

  it('strips trailing LP suffix from title before searching', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Some Artist'));
    await search('Some Artist', 'Great Album LP');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('artist:Some Artist album:Great Album');
  });

  it('does not strip EP when it is part of the title', async () => {
    fetchMock.mockResponseOnce(albumResponse(MOCK_ALBUM_ID, 'Some Artist'));
    await search('Some Artist', 'EP');
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).toBe('artist:Some Artist album:EP');
  });
});
