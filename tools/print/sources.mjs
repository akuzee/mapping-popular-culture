// Reads the machine-readable sources of the magazine lists: the issue-by-issue
// ABC records of Circulating American Magazines, the MPA's archived top 100
// pages and dated revisions of Wikipedia's list. Page scans were read by hand
// into transcribed.json. Files are fetched by tools/fetch-print.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const CACHE = new URL('../cache/print/', import.meta.url).pathname;

// ── Circulating American Magazines (one zip per title, holding a csv) ───────
function unzip(buf) {
  let e = buf.length - 22;
  while (buf.readUInt32LE(e) !== 0x06054b50) e--;
  const files = {};
  for (let p = buf.readUInt32LE(e + 16), n = buf.readUInt16LE(e + 10); n--;) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const raw = buf.subarray(start, start + size);
    files[name] = () => (method === 8 ? inflateRawSync(raw) : raw);
    p += 46 + nl + xl + cl;
  }
  return files;
}
function csv(text) {
  const rows = [[]];
  let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += c; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  return rows;
}
// → [{title, id, years: {year: [average, issues counted]}}]
export function archive() {
  const out = [];
  for (const f of readdirSync(CACHE + 'osf').filter((f) => f.endsWith('.zip')).sort()) {
    const buf = readFileSync(CACHE + 'osf/' + f);
    if (buf.toString('latin1', 0, 2) !== 'PK') { console.log(`  archive: ${f} is not a zip (the archive refused it)`); continue; }
    const files = unzip(buf), name = Object.keys(files).find((n) => n.endsWith('-circulation.csv'));
    if (!name) continue;
    const [head, ...rows] = csv(files[name]().toString('utf8').replace(/^﻿/, ''));
    const at = (k) => head.indexOf(k);
    const by = {};
    for (const r of rows) {
      const y = parseInt(r[at('year')], 10), v = Math.round(parseFloat((r[at('circulation')] || '').replace(/,/g, '')));
      if (y && v > 0) (by[y] ??= []).push(v);
    }
    const title = rows[0][at('canonical_title')] || rows[0][at('title')];
    out.push({ title, id: f.slice(0, -4), years: Object.fromEntries(Object.entries(by).map(([y, l]) => [y, [Math.round(l.reduce((a, b) => a + b, 0) / l.length), l.length]])) });
  }
  return out;
}

// ── MPA pages: rank, last year's rank, title, this year, last year, change ──
const plain = (x) => x.replace(/^[^>]*>/, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;|&#8217;|’/g, "'").replace(/\s+/g, ' ').trim();
export function mpa(file) {
  return readFileSync(CACHE + 'mpa/' + file, 'utf8').split(/<tr/i).slice(1)
    .map((tr) => tr.split(/<t[dh]/i).slice(1).map(plain))
    .filter((c) => c.filter((x) => /^[\d,]{6,}$/.test(x)).length)
    .map((c) => ({ c, title: c[c.findIndex((x) => /^[\d,]{6,}$/.test(x)) - 1] || '', n: c.filter((x) => /^[\d,]{6,}$/.test(x)).map((x) => +x.replace(/,/g, '')) }))
    .filter((r) => !/^(TOTAL|AVERAGE)/i.test(r.title));
}

// ── Wikipedia's list as it stood at a given revision, US section ────────────
export function wiki(rev) {
  const t = readFileSync(CACHE + `wp/${rev}.txt`, 'utf8');
  const s = t.slice(t.search(/=+ ?United States ?=+/)), table = s.slice(s.indexOf('{|'), s.indexOf('\n|}'));
  return table.split(/\n\|-/).slice(1).map((r) => {
    const cells = r.replace(/<ref[^>]*\/>|<ref.*?<\/ref>/gs, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\{\{nts\|([\d,]+)\}\}/g, '$1').replace(/'''?/g, '')
      .split(/\n\||\|\|/).map((x) => x.replace(/^\|/, '').trim()).filter(Boolean);
    return { title: cells[1], n: +(cells[2] || '').replace(/,/g, '') };
  }).filter((r) => r.title && r.n > 0);
}
