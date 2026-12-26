// The World music scoring: one score per song from the national charts that
// tsort.info and chart2000.com compile. Used by build-worldmusic.mjs.
import { readFileSync } from 'node:fs';

const DIR = new URL('../cache/worldmusic/', import.meta.url).pathname;

// Each country's weight is the square root of its recorded-music revenue in
// 2000 (IFPI, US$ millions, from the table at chart2000.com/about.htm): big
// markets count more, but no market drowns the rest. `weekly` sources give a
// peak and a run length; `yearly` ones a place on a year-end list; `ones` list
// number ones only. IE, ES and FI have only `ones`, so they are shown on a
// song's panel but not scored.
export const COUNTRIES = [
  { id: 'us', name: 'United States', rev: 14042, weekly: ['US Billboard', 'US Songs 2014-23'] },
  { id: 'jp', name: 'Japan', rev: 6497, weekly: ['Japan (Tokyo)'] },
  { id: 'uk', name: 'United Kingdom', rev: 2829, weekly: ['UK', 'UK Songs 2013-23'] },
  { id: 'de', name: 'Germany', rev: 2421, weekly: ['ODK Germany', 'Germany', 'Germany 2000s'], c2k: 'de' },
  { id: 'fr', name: 'France', rev: 1695, weekly: ['France', 'France (SNEP)'], c2k: 'fr' },
  { id: 'ca', name: 'Canada', rev: 819, weekly: ['Canada'], yearly: ['Canada'], ones: ['Canada RPM', 'Canada Billboard'], c2k: 'ca' },
  { id: 'br', name: 'Brazil', rev: 725, yearly: ['Brazil'] },
  { id: 'au', name: 'Australia', rev: 561, weekly: ['Australia Goset'], yearly: ['Australia', 'Australia (ARIA)'], ones: ['Australia'], c2k: 'au' },
  { id: 'it', name: 'Italy', rev: 532, yearly: ['Italy'], ones: ['Italy'] },
  { id: 'nl', name: 'Netherlands', rev: 455, weekly: ['Holland', 'Holland free40'] },
  { id: 'se', name: 'Sweden', rev: 323, weekly: ['Sweden', 'Sweden (alt)'] },
  { id: 'at', name: 'Austria', rev: 289, weekly: ['Austria'] },
  { id: 'be', name: 'Belgium', rev: 267, weekly: ['Belgium', 'Flanders'] },
  { id: 'ch', name: 'Switzerland', rev: 264, weekly: ['Switzerland'] },
  { id: 'no', name: 'Norway', rev: 232, weekly: ['Norway'] },
  { id: 'pl', name: 'Poland', rev: 157, weekly: ['Poland'] },
  { id: 'za', name: 'South Africa', rev: 150, weekly: ['Springbok'], yearly: ['South Africa'] },
  { id: 'nz', name: 'New Zealand', rev: 100, weekly: ['RIANZ', 'NZ Lever', 'NZ Listner'], ones: ['New Zealand'] },
  { id: 'ie', name: 'Ireland', ones: ['Eire'] },
  { id: 'es', name: 'Spain', ones: ['Spain'] },
  { id: 'fi', name: 'Finland', ones: ['Finland'] },
];
export const weight = (c) => (c.rev ? Math.sqrt(c.rev) : 0);

export function csv(file) {
  const text = readFileSync(DIR + file, 'utf8');
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

export const fold = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const normTitle = (s) => fold(s).replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
export const normName = (s) => fold(s).replace(/&/g, 'and').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');

const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
// "UK 1 - Jun 1991 (25 weeks)", "Austria 1 - Aug 1991 (8 months)", "Eire 1 for 11 weeks - Jul 1991",
// "US Songs 2014-23 peak 1 - Apr 2016 (36 weeks)".
const RUN = /(?:^|, )([A-Z][A-Za-z.()\- ]*?(?: 20\d\d(?:-\d\d|s))?) (?:peak )?(\d+)(?: for (\d+) weeks?)? - (?:([A-Z][a-z]{2}) )?(\d{4})(?: \((\d+) (week|month)s?\))?/g;
const YEARLIST = /(?:^|, )([A-Z][A-Za-z.()\- ]*?) (\d+) of ((?:19|20)\d\d)(?!s)/g;

const lookup = (kind) => new Map(COUNTRIES.flatMap((c) => (c[kind] || []).map((s) => [s, c.id])));
const WEEKLY = lookup('weekly'), YEARLY = lookup('yearly'), ONES = lookup('ones');

// → songs: {title, artist, tsort: {year, pos}, ev: [{c, kind, rank, t, weeks}]}
export function loadSongs() {
  const songs = [], byKey = new Map();
  for (const r of csv('tsort-chart-2-9-0001.csv')) {
    if (r.type !== 'song' || !/^\d{4}$/.test(r.year) || +r.year < 1950) continue;
    const ev = [];
    for (const m of r.notes.matchAll(RUN)) {
      const one = m[3] != null, c = (one ? ONES.get(m[1]) : null) || WEEKLY.get(m[1]) || ONES.get(m[1]);
      if (!c) continue;
      ev.push({ c, kind: one || !WEEKLY.has(m[1]) ? 'one' : 'week', src: m[1], rank: +m[2], t: +m[5] + (m[4] ? MON[m[4]] / 12 : 0.5), weeks: m[6] ? +m[6] * (m[7] === 'month' ? 4.35 : 1) : null });
    }
    for (const m of r.notes.matchAll(YEARLIST)) if (YEARLY.has(m[1])) ev.push({ c: YEARLY.get(m[1]), kind: 'year', src: m[1], rank: +m[2], t: +m[3] + 0.4 });
    const s = { title: r.name, artist: r.artist, tsort: { year: +r.year, pos: +r.songyear_pos || null }, ev };
    songs.push(s);
    byKey.set(normTitle(s.title) + '|' + normName(s.artist), s);
  }
  // chart2000: best position per country over the months a song was in its top 50, and its yearly top 100.
  const c2k = new Map();
  const MONTH = (v) => { const m = v.match(/^(?:([A-Z][a-z]{2}) )?(\d{4})$/); return +m[2] + (m[1] ? MON[m[1]] / 12 : 0.4); };
  for (const [file, col] of [['chart2000-songmonth-0-3-0074.csv', 'month'], ['chart2000-songyear-0-3-0074.csv', 'year']]) for (const r of csv(file)) {
    if (!r.artist) continue;
    const k = normTitle(r.song) + '|' + normName(r.artist);
    if (!c2k.has(k)) c2k.set(k, { title: r.song, artist: r.artist, best: {}, t: [] });
    const e = c2k.get(k), t = MONTH(r[col]);
    e.t.push(t);
    // Which calendar year the song earned most in, by chart2000's own monthly estimate.
    if (col === 'month') { e.years ||= {}; e.years[Math.floor(t)] = (e.years[Math.floor(t)] || 0) + +r.indicativerevenue; }
    for (const c of ['us', 'uk', 'de', 'fr', 'ca', 'au']) if (/^\d+$/.test(r[c])) { const n = +r[c]; if (!e.best[c] || n < e.best[c][0]) e.best[c] = [n, t]; }
  }
  let joined = 0;
  for (const [k, e] of c2k) {
    let s = byKey.get(k);
    if (s) joined++; else songs.push(s = { title: e.title, artist: e.artist, tsort: { year: Math.floor(e.t[0]), pos: null }, ev: [], c2kOnly: true });
    if (e.years) s.years = e.years;
    for (const [c, [rank, t]] of Object.entries(e.best)) {
      if ((c === 'us' || c === 'uk') && s.ev.some((x) => x.c === c && x.kind === 'week')) continue; // tsort has the full run
      s.ev.push({ c, kind: 'week', src: 'chart2000', rank, t, weeks: null });
    }
  }
  const merged = merge(songs.filter((s) => s.ev.length));
  return { songs: merged, joined, c2k: c2k.size, before: songs.length };
}

export const actsOf = (artist) => artist.split(/\s*,\s*|\s+(?:&|and|with|feat\.?|featuring)\s+/i).map(normName).filter(Boolean);
export const coreTitle = (t) => normTitle(t.replace(/\s*[([](?=[^)\]]*(?:remix|feat|live|version|edit|sessions?))[^)\]]*[)\]]/gi, ''));

// The sources sometimes list one song twice, by credit ("Sia" / "Sia & Sean
// Paul", "Despacito" and its remix). Same title, a shared act and overlapping
// dates make one song; the fuller entry gives the name.
function merge(songs) {
  const groups = new Map();
  for (const s of songs) { const k = coreTitle(s.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  const out = [];
  for (const g of groups.values()) {
    const kept = [];
    for (const s of g.sort((a, b) => b.ev.length - a.ev.length)) {
      const names = actsOf(s.artist), t = Math.min(...s.ev.map((e) => e.t));
      const host = kept.find((k) => k.names.some((n) => names.includes(n)) && k.ev.some((e) => Math.abs(e.t - t) <= 1.5));
      if (!host) { kept.push(Object.assign(s, { names })); continue; }
      host.ev.push(...s.ev);
      host.names = [...new Set([...host.names, ...names])];
      host.tsort.pos = Math.min(host.tsort.pos || 999, s.tsort.pos || 999) % 999 || null;
      if (s.years) { host.years ||= {}; for (const [y, v] of Object.entries(s.years)) host.years[y] = Math.max(host.years[y] || 0, v); }
    }
    out.push(...kept);
  }
  return out;
}

// Scores every song. A country's points are 100/√(best position), the curve the
// US side uses, scaled by how long the run was next to that chart's typical
// number one. The world score is the weighted average over the countries whose
// charts cover that year, so a year with fewer charts is still out of 100.
export function score(songs) {
  const yr = (t) => Math.floor(t);
  // Typical length of a #1's run, per source and five-year stretch.
  const runs = new Map();
  for (const s of songs) for (const e of s.ev) if (e.kind === 'week' && e.rank === 1 && e.weeks) { const k = e.src + Math.floor(e.t / 5); if (!runs.has(k)) runs.set(k, []); runs.get(k).push(e.weeks); }
  const typical = new Map([...runs].filter(([, v]) => v.length >= 3).map(([k, v]) => [k, v.sort((a, b) => a - b)[v.length >> 1]]));
  const stay = (e) => { const ref = e.weeks && typical.get(e.src + Math.floor(e.t / 5)); return ref ? Math.min(1.25, Math.max(0.5, Math.sqrt(e.weeks / ref))) : null; };
  // A country covers a year when its charts hold at least 20 songs there (number-one lists alone don't count).
  const n = new Map();
  for (const s of songs) for (const [c, y] of new Set(s.ev.filter((e) => e.kind !== 'one').map((e) => e.c + '|' + yr(e.t))).values().map((v) => v.split('|'))) n.set(c + y, (n.get(c + y) || 0) + 1);
  const covers = (y) => COUNTRIES.filter((c) => c.rev && (n.get(c.id + y) || 0) >= 20);
  const cover = new Map();
  const coverOf = (y) => { if (!cover.has(y)) cover.set(y, covers(y)); return cover.get(y); };

  for (const s of songs) {
    // Runs more than a year and a half apart are separate lives of a song (a
    // re-release); it is ranked in the one that was biggest.
    const ev = [...s.ev].sort((a, b) => a.t - b.t);
    const lives = [];
    for (const e of ev) { const l = lives[lives.length - 1]; if (l && e.t - l[l.length - 1].t <= 1.5 && e.t - l[0].t <= 3) l.push(e); else lives.push([e]); }
    let best = null;
    for (const life of lives) {
      const by = new Map();
      for (const e of life) { if (!by.has(e.c)) by.set(e.c, []); by.get(e.c).push(e); }
      const stays = life.map(stay).filter(Boolean), meanStay = stays.length ? stays.reduce((a, b) => a + b, 0) / stays.length : 0.85;
      const rows = [];
      for (const [c, es] of by) {
        const top = es.reduce((a, b) => (b.rank < a.rank ? b : a));
        const st = es.filter((e) => e.kind === 'week').map(stay).filter(Boolean);
        const wk = es.filter((e) => e.kind !== 'year');
        const peak = wk.length ? wk.reduce((a, b) => (b.rank < a.rank ? b : a)) : null;
        rows.push({ c, pts: (100 / Math.sqrt(top.rank)) * (st.length ? Math.max(...st) : top.kind === 'year' ? 1 : meanStay), peak: peak?.rank ?? null, ye: es.filter((e) => e.kind === 'year').reduce((a, b) => (a && a.rank <= b.rank ? a : b), null)?.rank ?? null,
          t: (peak || top).t, weeks: Math.round(Math.max(0, ...es.filter((e) => e.kind === 'week').map((e) => e.weeks || 0))) || null });
      }
      // The year: the middle of its runs, weighted by points. A run is dated by its first week, so
      // step a third of its length in: runs peak early.
      const W = (r) => r.pts * (weight(COUNTRIES.find((c) => c.id === r.c)) || 5);
      for (const r of rows) r.mid = r.t + (r.peak == null ? 0 : Math.min(r.weeks || 14, 26) / 150);
      const order = [...rows].sort((a, b) => a.mid - b.mid), half = order.reduce((t, r) => t + W(r), 0) / 2;
      let acc = 0, mid = order[0].mid;
      for (const r of order) { acc += W(r); if (acc >= half) { mid = r.mid; break; } }
      let t = mid, y = yr(t);
      const top = s.years && Object.entries(s.years).sort((a, b) => b[1] - a[1])[0];
      const share = top && top[1] / Object.values(s.years).reduce((a, b) => a + b, 0);
      // chart2000 starts in January 2000, so it can't date a hit already falling by then.
      if (top && t >= 2000 && share >= 0.6 && Math.abs(+top[0] + 0.5 - t) <= 1.5) { y = +top[0]; t = Math.min(y + 0.98, Math.max(y + 0.02, t)); }
      const cs = coverOf(y);
      const total = cs.reduce((a, c) => a + weight(c), 0) || 1, get = (skip) => cs.filter((c) => c.id !== skip).reduce((a, c) => a + weight(c) * (rows.find((r) => r.c === c.id)?.pts || 0), 0);
      const us = COUNTRIES[0], usCover = cs.includes(us) ? weight(us) : 0;
      const cand = { y, t, rows, score: get() / total, scoreX: get('us') / Math.max(1, total - usCover) };
      if (!best || cand.score > best.score) best = cand;
    }
    Object.assign(s, best);
  }
  return { cover: coverOf };
}
