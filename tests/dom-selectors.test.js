/**
 * @jest-environment jsdom
 */
import {
  extractArtist,
  extractTitle,
  findListingRows,
  findPriceCell,
} from '../content/selectors.js';

describe('extractArtist', () => {
  it('extracts artist from marketplace selector', () => {
    const a = document.createElement('a');
    a.textContent = 'The Beatles';
    const div = document.createElement('div');
    div.className = 'item_description_title';
    div.appendChild(a);
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.appendChild(div);
    row.appendChild(td);
    expect(extractArtist(row)).toBe('The Beatles');
  });

  it('extracts artist from seller profile selector', () => {
    const span = document.createElement('span');
    span.className = 'artist';
    span.textContent = 'Pink Floyd';
    const td = document.createElement('td');
    td.className = 'seller_info';
    td.appendChild(span);
    const row = document.createElement('tr');
    row.appendChild(td);
    expect(extractArtist(row)).toBe('Pink Floyd');
  });

  it('returns null when no artist found', () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Nothing here';
    row.appendChild(td);
    expect(extractArtist(row)).toBeNull();
  });
});

describe('extractTitle', () => {
  it('extracts title from item_description_title (strips artist link)', () => {
    const a = document.createElement('a');
    a.textContent = 'The Beatles';
    const div = document.createElement('div');
    div.className = 'item_description_title';
    div.appendChild(a);
    div.appendChild(document.createTextNode(' - Abbey Road'));
    const td = document.createElement('td');
    td.appendChild(div);
    const row = document.createElement('tr');
    row.appendChild(td);
    expect(extractTitle(row)).toBe('Abbey Road');
  });

  it('extracts title from seller_info', () => {
    const span = document.createElement('span');
    span.className = 'title';
    span.textContent = 'The Dark Side of the Moon';
    const td = document.createElement('td');
    td.className = 'seller_info';
    td.appendChild(span);
    const row = document.createElement('tr');
    row.appendChild(td);
    expect(extractTitle(row)).toBe('The Dark Side of the Moon');
  });

  it('returns null when no title found', () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Nothing';
    row.appendChild(td);
    expect(extractTitle(row)).toBeNull();
  });
});

describe('findListingRows', () => {
  it('finds rows by tr.shortcut_navigable', () => {
    document.body.textContent = '';
    const table = document.createElement('table');
    for (let i = 0; i < 2; i++) {
      const tr = document.createElement('tr');
      tr.className = 'shortcut_navigable';
      table.appendChild(tr);
    }
    document.body.appendChild(table);
    expect(findListingRows(document)).toHaveLength(2);
  });

  it('falls back to .item_description when no tr found', () => {
    document.body.textContent = '';
    for (let i = 0; i < 2; i++) {
      const div = document.createElement('div');
      div.className = 'item_description';
      document.body.appendChild(div);
    }
    expect(findListingRows(document)).toHaveLength(2);
  });

  it('returns empty array when no rows found', () => {
    document.body.textContent = '';
    const div = document.createElement('div');
    div.textContent = 'No listings';
    document.body.appendChild(div);
    expect(findListingRows(document)).toEqual([]);
  });
});

describe('findPriceCell', () => {
  it('finds td.item_price', () => {
    const row = document.createElement('tr');
    const td1 = document.createElement('td');
    td1.textContent = 'artist';
    const td2 = document.createElement('td');
    td2.className = 'item_price';
    td2.textContent = '$10';
    row.appendChild(td1);
    row.appendChild(td2);
    expect(findPriceCell(row).classList.contains('item_price')).toBe(true);
  });

  it('falls back to the row itself when no price cell found', () => {
    const row = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = 'Only one cell';
    row.appendChild(td);
    expect(findPriceCell(row)).toBe(row);
  });
});
