// Builds data/print.json: the best-selling US magazines of each year a source
// covers, 1947 to 2025. One basis per year where possible; every row keeps the
// source its figure came from. Years no source covers are left out.
//   node tools/fetch-print.mjs && node tools/build-print.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { archive, mpa, wiki } from './print/sources.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const N = 30;
const FAMS = [
  ['women', 'Women’s', 'Homemaking, fashion, fiction and confession magazines sold to women, from Ladies’ Home Journal to O.'],
  ['general', 'General interest', 'Something for everyone: Reader’s Digest, the picture magazines, the old story weeklies.'],
  ['home', 'Home, family & health', 'Houses, gardens, cooking, children, health and travel.'],
  ['news', 'News & money', 'News weeklies, personal finance and consumer advice.'],
  ['tv', 'TV & celebrity', 'Listings, film fan magazines, celebrity weeklies and supermarket tabloids.'],
  ['men', 'Men’s & sports', 'Playboy and its rivals, sports, hunting and fishing.'],
  ['science', 'Science & hobbies', 'Nature, science, how-to and video games.'],
  ['clubs', 'Membership', 'Magazines that come with a membership: retirees, veterans, motor clubs, Costco.'],
];
// Combined sales of a publisher's comics, pulps or film titles, not one magazine.
const GROUPS = /\b(Comics?|Group|Unit|Combination|Publications|Superman|Batman)\b/;

const norm = (t) => t.toUpperCase().replace(/<[^>]+>/g, '').replace(/ \(MAGAZINE\)\|.*/, '').replace(/[’‘]/g, "'").replace(/[*±#†]+|Â/g, '').replace(/\uFFFD|\x97/g, '—').replace(/\s+/g, ' ').trim();
const mags = [], byName = new Map();
for (const line of readFileSync(here('print/titles.txt'), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [name, fam, kind, wp, alts] = line.split('|').map((s) => s.trim());
  const m = { name, fam: FAMS.findIndex((f) => f[0] === fam), kind: kind || 'magazine', wp: wp || '', runs: [] };
  if (m.fam < 0 && fam !== '?') throw new Error('family? ' + line);
  mags.push(m);
  for (const k of [name, ...(alts || '').split(';')]) if (k.trim()) byName.set(norm(k), m);
}

const years = [], sources = [];
const source = (label, url) => { let i = sources.findIndex((s) => s[1] === url); if (i < 0) i = sources.push([label, url]) - 1; return i; };
// rows: [title, copies, source index, note]
function add(y, basis, rows, extra = {}) {
  const best = new Map();
  for (const [title, n, src, note] of rows) {
    if (GROUPS.test(title)) continue;
    const m = byName.get(norm(title));
    if (!m) { best.set(title, { title, n }); continue; }
    if (!best.has(m) || best.get(m).n < n) best.set(m, { m, n, src, note });
  }
  // Where big titles are known to be missing the list stops short by as many
  // places, so everything on it would still make the full top 30.
  const list = [...best.values()].sort((a, b) => b.n - a.n).slice(0, N - (extra.missing?.length || 0));
  const nameless = list.filter((r) => !r.m).map((r) => r.title);
  if (nameless.length) throw new Error(`${y}: no entry in titles.txt for ${nameless.join(', ')}`);
  years.push({ y, basis, src: [...new Set(list.map((r) => r.src))].length === 1 ? list[0].src : null, n: list.length, ...extra });
  list.forEach((r, k) => r.m.runs.push([years.length - 1, k + 1, r.n, r.src, ...(r.note ? [r.note] : [])]));
}

const hand = new Map(JSON.parse(readFileSync(here('print/transcribed.json'), 'utf8')).map((t) => [t.year, t]));
const osf = archive();
const issues = (y) => osf.filter((t) => t.years[y]?.[1] > 1).map((t) => [t.title, t.years[y][0], source(`Circulating American Magazines: ${t.title}`, `https://osf.io/${t.id}/`)]);

for (let y = 1947; y <= 1972; y++) {
  const have = issues(y), t = hand.get(y);
  const seen = new Set(have.map((r) => byName.get(norm(r[0]))));
  if (t) {
    const src = source(t.source, t.url);
    for (const [title, n, flag] of t.rows) if (!seen.has(byName.get(norm(title)))) have.push([title, n, src, flag === 'publisher' ? 'p' : 'a']);
    add(y, `Average for the year from the audit records; titles the archive lacks use ${t.source} (${t.basis.replace(/^./, (c) => c.toLowerCase())})`, have);
  } else {
    const gone = ['Woman’s Day', 'American Home', 'American Legion Magazine', 'True', 'Boys’ Life', 'Popular Mechanics', 'Workbasket', 'Elks', 'VFW Magazine'];
    if (y === 1961) gone.push('Coronet');
    if (y < 1963) gone.unshift('Family Circle');
    add(y, 'Average for the year from the audit records', have, { missing: gone });
  }
}
const fromHand = (y) => { const t = hand.get(y), src = source(`${t.source}${/Trend/.test(t.source) ? `, ${y}` : ''}`, t.url); add(y, t.basis, t.rows.map((r) => [r[0], r[1], src]), y >= 1995 && y <= 1997 ? { missing: ['AARP Bulletin'] } : {}); };
fromHand(1979);
for (let y = 1980; y <= 1997; y++) fromHand(y);

const WB = 'https://web.archive.org/web/';
const MPA = WB + '2012/http://www.magazine.org/insights-resources/research-publications/trends-data/magazine-industry-facts-data/';
const PAGES = { 1999: ['fs-cs2_9_00.html', WB + '20010108000900/http://www.magazine.org:80/resources/fact_sheets/cs2_9_00.html'], 2003: ['2003-average-circ.html', MPA + '2003-average-circ'] };
for (const y of [2000, 2001, 2004]) PAGES[y] = [`${y}-average.html`, MPA + `${y}-average`];
for (const y of [2006, 2007, 2008, 2009, 2010, 2011]) PAGES[y] = [`${y}-average-total.html`, MPA + `${y}-average-total`];
const mpaRows = (y, col) => { const [f, url] = PAGES[y], src = source(`Magazine Publishers of America, top 100 of ${y}`, url); return mpa(f).filter((r) => r.n[col] > 0).map((r) => [r.title, r.n[col], src]); };
const fas = 'Average of the year’s two six-month audit statements';
add(1998, fas + ', from the next year’s table', mpaRows(1999, 1));
for (const y of [1999, 2000, 2001]) add(y, fas, mpaRows(y, 0));
{
  const url = WB + '20040421045042/http://www.magazine.org/circulation/circulation_trends_and_magazine_handbook/1325.cfm';
  const src = source('Magazine Publishers of America, all audited magazines, 2002', url);
  add(2002, fas, mpa('20040421045042-1325.cfm.html').map((r) => [r.title, r.n.at(-2), src]));
}
for (const y of [2003, 2004]) add(y, fas, mpaRows(y, 0));
add(2005, fas + ', from the next year’s table', mpaRows(2006, 1));
for (let y = 2006; y <= 2011; y++) add(y, fas, mpaRows(y, 0));
for (const [y, rev, basis] of [[2012, 588114460, 'Six months to 31 December 2012'], [2013, 614108594, 'Six months to 31 December 2013'], [2016, 755769901, 'Six months to 30 June 2016, paid and unpaid copies'], [2023, 1226392103, 'As of 31 December 2023'], [2025, 1380366217, 'As of 1 September 2025']]) {
  const src = source(`Wikipedia’s copy of the Alliance for Audited Media list, ${y}`, `https://en.wikipedia.org/w/index.php?oldid=${rev}`);
  add(y, basis, wiki(rev).map((r) => [r.title, r.n, src]));
}

const kept = mags.filter((m) => m.runs.length);
const unused = mags.filter((m) => !m.runs.length).map((m) => m.name);
if (unused.length) console.log('never in a top 30:', unused.join(', '));
const D = {
  built: new Date().toISOString().slice(0, 10),
  fams: FAMS.map(([, label, blurb]) => ({ label, blurb })),
  sources, years,
  mags: kept.map((m) => [m.name, m.kind, m.fam, m.wp, m.runs]),
};
writeFileSync(here('../data/print.json'), JSON.stringify(D));
console.log(`${years.length} years, ${kept.length} magazines, ${kept.reduce((t, m) => t + m.runs.length, 0)} rows, ${(JSON.stringify(D).length / 1024).toFixed(0)} KB`);
