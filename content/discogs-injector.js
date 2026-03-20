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

// Only auto-initialize in browser context (not during tests)
if (typeof document !== 'undefined' && document.body) {
  const observer = new MutationObserver(() => processAllRows());
  observer.observe(document.body, { childList: true, subtree: true });
  processAllRows();
}
