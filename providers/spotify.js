import { generateCodeVerifier, generateCodeChallenge } from '../utils/pkce.js';

// Replace with your Spotify Developer App client_id (see Task 12)
export const CLIENT_ID = '8afea718331f41f88e0a11aa9ed16e3c';

const TOKEN_KEYS = {
  accessToken: 'spotify_access_token',
  refreshToken: 'spotify_refresh_token',
  tokenExpiry: 'spotify_token_expiry',
};

// ── Token storage ──────────────────────────────────────────────────────────

export async function getStoredTokens() {
  const result = await chrome.storage.local.get(null);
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

/**
 * Searches the Spotify catalog.
 * type: 'album' | 'track'
 * Returns { id, artists: [{name}] } on success, null when not found,
 * throws on 401 or transient errors (5xx, exhausted retries).
 */
async function searchSpotify(query, type, accessToken) {
  const url = new URL('https://api.spotify.com/v1/search');
  url.searchParams.set('q', query);
  url.searchParams.set('type', type);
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
      let data;
      try {
        data = await res.json();
      } catch {
        return null; // malformed response — fail silently
      }
      if (type === 'track') {
        const track = data.tracks?.items?.[0];
        return track ? { id: track.id, artists: track.artists ?? [] } : null;
      }
      const album = data.albums?.items?.[0];
      return album ? { id: album.id, artists: album.artists ?? [] } : null;
    }

    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') ?? '1', 10);
      // Only sleep when there is an explicit non-zero delay to keep tests fast
      if (retryAfter > 0) {
        await new Promise((r) => setTimeout(r, retryAfter * 1000 * (attempt + 1)));
      }
      continue;
    }

    if (res.status === 401) {
      throw Object.assign(new Error('Unauthorized'), { status: 401 });
    }

    // 5xx or other non-retriable error — transient failure, do not cache
    throw Object.assign(new Error(`HTTP ${res.status}`), { transient: true });
  }

  // exhausted retries (all 429s)
  throw Object.assign(new Error('Too Many Requests'), { transient: true });
}

/**
 * Returns true when the searched artist name matches one of the album's artists.
 * Normalises both strings (lowercase, strip non-alphanumeric) before comparing.
 */
function artistMatches(searched, albumArtists) {
  if (!albumArtists || albumArtists.length === 0) return false;
  const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const needle = normalize(searched);
  return albumArtists.some((a) => normalize(a.name) === needle);
}

function normalizeTitle(title) {
  // Strip trailing EP/LP suffixes common in vinyl listings but absent from Spotify titles.
  // Keep the original if stripping would leave an empty string (e.g. title is just "EP").
  const stripped = title.replace(/\s+\b(EP|LP)\b\s*$/i, '').trim();
  return stripped || title;
}

export async function search(artist, title) {
  let accessToken = await getValidAccessToken();
  if (!accessToken) return { found: false, url: null };

  const searchTitle = normalizeTitle(title);

  async function trySearch() {
    // 1. Exact album: both artist and album fields constrained
    const exactAlbum = await searchSpotify(`artist:${artist} album:${searchTitle}`, 'album', accessToken);
    if (exactAlbum && artistMatches(artist, exactAlbum.artists)) {
      return { found: true, url: `https://open.spotify.com/album/${exactAlbum.id}` };
    }
    // 2. Fuzzy album: artist field constrained, title is free text
    const fuzzyAlbum = await searchSpotify(`artist:${artist} ${searchTitle}`, 'album', accessToken);
    if (fuzzyAlbum && artistMatches(artist, fuzzyAlbum.artists)) {
      return { found: true, url: `https://open.spotify.com/album/${fuzzyAlbum.id}` };
    }
    // 3. Exact track: for singles and compilation tracks not available as album
    const exactTrack = await searchSpotify(`artist:${artist} track:${searchTitle}`, 'track', accessToken);
    if (exactTrack && artistMatches(artist, exactTrack.artists)) {
      return { found: true, url: `https://open.spotify.com/track/${exactTrack.id}` };
    }
    // 4. Fuzzy track
    const fuzzyTrack = await searchSpotify(`artist:${artist} ${searchTitle}`, 'track', accessToken);
    if (fuzzyTrack && artistMatches(artist, fuzzyTrack.artists)) {
      return { found: true, url: `https://open.spotify.com/track/${fuzzyTrack.id}` };
    }
    return { found: false, url: null };
  }

  try {
    return await trySearch();
  } catch (err) {
    if (err.status === 401) {
      // Refresh token and retry once
      await clearTokens();
      const newToken = await getValidAccessToken();
      if (!newToken) return { found: false, url: null };
      accessToken = newToken;
      try {
        return await trySearch();
      } catch {
        return { found: false, url: null };
      }
    }
    if (err.transient) {
      return { found: false, url: null, transient: true };
    }
    return { found: false, url: null };
  }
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
