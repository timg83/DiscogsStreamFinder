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
  // Only check specific price cell selectors, not generic fallback
  const specificSelectors = ['td.item_price', '.item_price'];
  for (const sel of specificSelectors) {
    const el = row.querySelector(sel);
    if (el) return el;
  }
  return row;
}
