export const SELECTORS = {
  listingRows: ['tr.shortcut_navigable', '.item_description'],
  // In marketplace/seller pages, artist + title are combined in one <a>:
  // <a class="item_description_title">Artist - Title (Format, Info)</a>
  descriptionTitle: ['a.item_description_title', '.item_description_title'],
  // Fallback selectors for other page layouts
  artist: ['.seller_info .artist', '[data-artist]'],
  title: ['.seller_info .title', '[data-title]'],
  priceCell: ['td.item_price', '.item_price', 'td:last-child'],
};

/**
 * Parses "Artist - Title (Format, Info)" into { artist, title }.
 * Strips trailing format groups like "(CD, Album)" or "(2xLP, Album, Gat)".
 */
function parseDescriptionTitle(text) {
  const idx = text.indexOf(' - ');
  if (idx === -1) return null;
  const artist = text.substring(0, idx).trim();
  let title = text.substring(idx + 3).trim();
  // Strip one or more trailing format groups: "(CD, Album, RE)"
  title = title.replace(/(\s*\([^)]*\))+\s*$/, '').trim();
  return { artist: artist || null, title: title || null };
}

export function extractArtist(row) {
  // Try combined artist-title link (marketplace / seller profile format)
  for (const sel of SELECTORS.descriptionTitle) {
    const el = row.querySelector(sel);
    if (el) {
      const parsed = parseDescriptionTitle(el.textContent.trim());
      if (parsed?.artist) return parsed.artist;
    }
  }
  // Fallback selectors
  for (const sel of SELECTORS.artist) {
    const el = row.querySelector(sel);
    if (el) return el.textContent.trim();
  }
  return null;
}

export function extractTitle(row) {
  // Try combined artist-title link (marketplace / seller profile format)
  for (const sel of SELECTORS.descriptionTitle) {
    const el = row.querySelector(sel);
    if (el) {
      const parsed = parseDescriptionTitle(el.textContent.trim());
      if (parsed?.title) return parsed.title;
    }
  }
  // Fallback selectors
  for (const sel of SELECTORS.title) {
    const el = row.querySelector(sel);
    if (!el) continue;
    const clone = el.cloneNode(true);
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
