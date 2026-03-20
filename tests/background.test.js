import { jest } from '@jest/globals';

// Mock dependencies before importing the module under test
// jest.unstable_mockModule is the correct ESM API for Jest
jest.unstable_mockModule('../utils/cache.js', () => ({
  getCached: jest.fn(),
  setCached: jest.fn(),
  clearCache: jest.fn(),
  NOT_FOUND_SENTINEL: 'NOT_FOUND',
}));

jest.unstable_mockModule('../providers/spotify.js', () => ({
  default: {
    name: 'spotify',
    isAuthenticated: jest.fn(),
    search: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
  }
}));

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
