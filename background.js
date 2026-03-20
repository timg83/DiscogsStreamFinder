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
  if (!result.transient) {
    await setCached(artist, title, result.url);
  }

  return result.found
    ? { type: 'found', url: result.url }
    : { type: 'not_found' };
}
