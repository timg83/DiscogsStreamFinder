/**
 * @jest-environment jsdom
 */
import { injectPillButton, processRow, DSF_ATTR } from '../content/discogs-injector.js';

describe('injectPillButton', () => {
  it('injects a pill button with the correct href', () => {
    const container = document.createElement('td');
    const url = 'https://open.spotify.com/album/abc';
    injectPillButton(container, url);
    const btn = container.querySelector('a.dsf-pill');
    expect(btn).not.toBeNull();
    expect(btn.href).toBe(url);
    expect(btn.target).toBe('_blank');
    expect(btn.rel).toContain('noopener');
  });

  it('does not inject a second pill if one already exists', () => {
    const container = document.createElement('td');
    injectPillButton(container, 'https://open.spotify.com/album/abc');
    injectPillButton(container, 'https://open.spotify.com/album/abc');
    expect(container.querySelectorAll('a.dsf-pill')).toHaveLength(1);
  });
});

describe('processRow', () => {
  beforeEach(() => {
    chrome.runtime.sendMessage.mockClear();
  });

  function makeListingRow() {
    const row = document.createElement('tr');

    const titleDiv = document.createElement('div');
    titleDiv.className = 'item_description_title';
    const a = document.createElement('a');
    a.textContent = 'Artist';
    titleDiv.appendChild(a);
    titleDiv.appendChild(document.createTextNode(' - Title'));
    const td1 = document.createElement('td');
    td1.appendChild(titleDiv);

    const td2 = document.createElement('td');
    td2.className = 'item_price';
    td2.textContent = '$10';

    row.appendChild(td1);
    row.appendChild(td2);
    return row;
  }

  it('marks row as processed to avoid double-processing', async () => {
    const row = makeListingRow();
    chrome.runtime.sendMessage.mockImplementation((_msg, cb) => cb({ type: 'not_found' }));
    await processRow(row);
    expect(row.getAttribute(DSF_ATTR)).toBe('done');
  });

  it('skips rows already marked as processed', async () => {
    const row = document.createElement('tr');
    row.setAttribute(DSF_ATTR, 'done');
    await processRow(row);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('skips rows with no extractable artist or title', async () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'No useful info here';
    row.appendChild(td);
    await processRow(row);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('injects pill when service worker returns found', async () => {
    const row = makeListingRow();
    chrome.runtime.sendMessage.mockImplementation((_msg, cb) =>
      cb({ type: 'found', url: 'https://open.spotify.com/album/xyz' })
    );
    await processRow(row);
    expect(row.querySelector('a.dsf-pill')).not.toBeNull();
  });
});
