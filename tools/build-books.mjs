// Builds data/books.json: US bestsellers by year.
//   node tools/fetch-books.mjs && node tools/fetch-bookgenres.mjs && node tools/build-books.mjs
//
// Three lists, never added together:
//   fiction     Publishers Weekly's annual top 10 novels, 1900 on (Wikipedia; Cader Books agrees
//               on 98% of its 1900–1998 rows)
//   nonfiction  Publishers Weekly's annual top 10, 1912–1998 (Cader Books) and 1999–2017
//               (Literary Hub); from 2018, books ranked by weeks at No. 1 on the New York Times list
//   weekly      the New York Times hardcover fiction list, 1931–2020 (Post45), rolled up into each
//               year's top 20 with the site's usual 100/√rank points a week; weekly No. 1s
//               continue from the Times' combined print and e-book list (Wikipedia)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as S from './books/sources.mjs';
import { classify, FAMILIES, SRC_LABELS } from './books/classify.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const fixes = JSON.parse(readFileSync(here('./books/overrides.json'), 'utf8'));
const WEEKLY_ROWS = 20, YEAR_ROWS = 10, FIRST = 1900;

// ── the registry: one book per (title, author) ──────────────────────────────
const authors = [], authorIx = new Map();
const authorKey = (a) => S.fold(a).replace(/[^a-z]/g, '');
function author(name, fiction, year) {
  // The American novelist, not the prime minister (whose war memoirs also sold).
  if (/^winston (s\. )?churchill$/i.test(name)) name = fiction && year < 1930 ? 'Winston Churchill (novelist)' : 'Winston Churchill';
  const k = authorKey(name);
  if (!authorIx.has(k)) { authorIx.set(k, authors.length); authors.push({ name, qid: null, page: null }); }
  return authorIx.get(k);
}
const books = [], index = new Map();
const HOUSE = [[/^better homes/i, 'Better Homes and Gardens'], [/^betty crocker/i, 'Betty Crocker'], [/^weight watchers/i, 'Weight Watchers']];
function book(kind, title, names, year, { create = true } = {}) {
  if (/^(the )?guinness/i.test(title)) title = 'Guinness World Records';
  if (/^information please almanac/i.test(title)) title = 'Information Please Almanac';
  if (/^world almanac/i.test(title)) title = 'The World Almanac';
  title = title.replace(/,?\s*(rev\. ed\.|2nd\.? ed\.)$/i, '').replace(/\s*\((trade paper(back)?|mass market)?\s*(movie tie-in)?\)$/i, '').replace(/ \((tie)\)$/i, '').trim();
  title = title.replace(/(?<=[a-z,] )(To|And|In|Of|By)(?= [A-Za-z])/g, (w) => w.toLowerCase()).replace(/--/g, ': ');
  title = fixes.sameBook[S.titleKey(title)] || title;
  if (!names.length) names = HOUSE.filter(([re]) => re.test(title)).map(([, n]) => n);
  names = names.map((n) => fixes.authors[n] || n);
  const sur = names.map(S.surname);
  const same = (b) => (!sur.length || !b.sur.length || sur.some((s) => b.sur.includes(s)));
  // Volumes of a numbered or named series share their short title.
  const series = /^(dog man|star wars|diary of|phyllis diller)/i.test(title);
  const keys = [S.titleKey(title), series ? S.titleKey(title) : S.shortKey(title)];
  let b = null;
  for (const [n, k] of keys.entries()) {
    b = (index.get(kind + k) || []).find((x) => same(x) && (n === 0 || x.keys[0] === k || x.keys[1] === k && x.keys[0] === keys[0]));
    if (b) break;
  }
  if (!b) b = (index.get(kind + '~' + keys[0]) || []).find(same);
  if (!b && create) {
    b = { kind, title, authors: names.map((n) => author(n, kind === 'fiction', year)), sur, keys, pw: [], page: null, weeks: new Map(), n1: [] };
    books.push(b);
    for (const k of new Set(keys)) { const t = kind + k; if (!index.has(t)) index.set(t, []); index.get(t).push(b); }
    const alt = kind + '~' + keys[1]; if (!index.has(alt)) index.set(alt, []); index.get(alt).push(b);
  }
  return b;
}

// ── fiction: Publishers Weekly ──────────────────────────────────────────────
const nonfic = new Set(fixes.allAgesNonfiction.map(S.titleKey));
const lists = { fiction: new Map(), nonfiction: new Map() };
const put = (list, year, b, title) => {
  if (!lists[list].has(year)) lists[list].set(year, []);
  const rows = lists[list].get(year);
  if (rows.some((r) => r.b === b)) return; // a second edition of a book already on the list
  rows.push({ b, title });
};
for (const r of S.pwFiction()) {
  if (r.year === 1922 && r.rank === 10) {
    // The one tie Wikipedia writes into a single entry.
    put('fiction', 1922, book('fiction', 'Babbitt', ['Sinclair Lewis'], 1922)); put('fiction', 1922, book('fiction', 'Helen of the Old House', ['Harold Bell Wright'], 1922)); continue;
  }
  const fix = fixes.titles[`${r.year}|${r.rank}`];
  if (fix) { r.title = fix[0]; r.authors = [fix[1]]; }
  if (r.year >= 2012 && nonfic.has(S.titleKey(r.title))) continue;
  const b = book('fiction', r.title, r.authors, r.year);
  b.page = b.page || r.page;
  for (const l of r.authorPages) { const i = authorIx.get(authorKey(l.label)); if (i != null) authors[i].page = authors[i].page || l.page; }
  put('fiction', r.year, b, r.title);
}

// ── nonfiction: Publishers Weekly, then weeks at No. 1 ──────────────────────
const lithub = S.lithub();
const spelled = (r) => { const fix = fixes.nonfictionTitles[`${r.year}|${r.rank}`]; if (fix) { r.title = fix[0]; if (fix[1]) r.authors = [fix[1]]; } return r; };
{
  const cader = new Map();
  for (const r of S.cader()) if (r.kind === 'nonfiction') { if (!cader.has(r.year)) cader.set(r.year, []); cader.get(r.year).push(r); }
  for (const [y, rows] of cader) {
    // In 1917 and 1918 war books had a list of their own, printed after the general one.
    const war = y === 1917 || y === 1918 ? rows.findIndex((r, k) => k && r.rank === 1) : -1;
    let use = war > 0 ? rows.slice(0, war) : rows;
    // A few archived pages lost rows; Literary Hub has those years whole.
    const other = lithub.filter((r) => r.year === y);
    if (other.length > use.length) use = other;
    for (const r of use.map(spelled)) put('nonfiction', y, book('nonfiction', r.title, r.authors, y), r.title);
  }
}
for (const r of lithub) {
  if (r.year < 1999) continue;
  if (!r.credit && !/^guinness/i.test(r.title)) { const i = r.title.indexOf(', '); r.authors = S.people(r.title.slice(0, i).replace(/^The Editors of Life$/, 'Life')); r.title = r.title.slice(i + 2); }
  put('nonfiction', r.year, book('nonfiction', r.title, r.authors, r.year), r.title);
}

// ── weekly lists ────────────────────────────────────────────────────────────
const weekly = S.nytWeekly();
const SMALL = new Set('a an and as at but by for from in into nor of on or the to with'.split(' '));
const titleCase = (t) => t.toLowerCase().replace(/[^\s-]+/g, (w, i, s) => (i > 0 && SMALL.has(w) && !/[:!?.]\s$/.test(s.slice(0, i)) ? w : w.replace(/[a-zà-ÿ]/, (c) => c.toUpperCase()))).replace(/\b(Ii|Iii|Iv)\b/g, (m) => m.toUpperCase()).replace(/(\d)(St|Nd|Rd|Th)\b/g, (m, d, t) => d + t.toLowerCase()).replace(/\bNypd\b/g, 'NYPD').replace(/\bMc([a-z])/g, (m, c) => 'Mc' + c.toUpperCase());
const weekSet = [...new Set(weekly.map((r) => r.week))].sort();
const lastPost45 = weekSet[weekSet.length - 1];
const n1 = S.nytNumberOnes().filter((r) => !/not published|no list/i.test(r.title)); // newspaper strikes
for (const r of n1) if (r.kind === 'fiction' && r.date > lastPost45 && !weekSet.includes(r.date)) weekSet.push(r.date);
const weekIx = new Map(weekSet.map((w, i) => [w, i]));
const points = new Map(); // year → book → points
for (const r of weekly) {
  const names = /^no author$/i.test(r.credit.trim()) ? (/^disney/i.test(r.title) ? ['Disney'] : []) : S.people(r.credit);
  const mark = r.credit.match(/^([?!]) by /); // the title's last character, on the wrong side of the split
  if (mark) r.title += mark[1];
  const b = book('fiction', titleCase(r.title), names, +r.week.slice(0, 4));
  const w = weekIx.get(r.week);
  if (!b.weeks.has(w) || b.weeks.get(w) > r.rank) b.weeks.set(w, r.rank);
  if (r.qid && names.length === 1 && b.authors.length === 1) authors[b.authors[0]].qid ||= r.qid;
}
for (const b of books) for (const [w, r] of b.weeks) {
  const y = +weekSet[w].slice(0, 4);
  if (!points.has(y)) points.set(y, new Map());
  points.get(y).set(b, (points.get(y).get(b) || 0) + 100 / Math.sqrt(r));
}
const weeklyYears = new Map([...points].sort((a, b) => a[0] - b[0]).map(([y, m]) => [y, [...m].sort((a, b) => b[1] - a[1]).slice(0, WEEKLY_ROWS).map(([b, p]) => ({ b, p, n: [...b.weeks.keys()].filter((w) => +weekSet[w].slice(0, 4) === y).length }))]));

// Number ones: the Post45 weeks above, then Wikipedia's. Nonfiction only from Wikipedia.
const nfWeeks = new Map();
let agree = 0, compared = 0;
const rank1 = new Map();
for (const b of books) for (const [w, r] of b.weeks) if (r === 1) rank1.set(w, b);
for (const r of n1) {
  const y = +r.date.slice(0, 4);
  if (r.kind === 'fiction') {
    const b = book('fiction', r.title, r.authors, y, { create: r.date > lastPost45 });
    if (b && r.page) b.page ||= r.page;
    if (b && r.date <= lastPost45 && b.weeks.size && !b.pw.length) b.named = r.title;
    if (r.date > lastPost45) b.weeks.set(weekIx.get(r.date), 1);
    else if (rank1.has(weekIx.get(r.date)) && y < 2011) { compared++; if (rank1.get(weekIx.get(r.date)) === b) agree++; }
  } else {
    const b = book('nonfiction', r.title, r.authors, y);
    if (r.page) b.page ||= r.page;
    b.n1.push(r.date);
    if (!nfWeeks.has(y)) nfWeeks.set(y, new Map());
    nfWeeks.get(y).set(b, (nfWeeks.get(y).get(b) || 0) + 1);
  }
}
const lastYear = Math.max(...lists.fiction.keys());
const byWeeksFrom = 2018;
for (let y = byWeeksFrom; y <= lastYear; y++) for (const [b, n] of [...(nfWeeks.get(y) || [])].sort((a, b) => b[1] - a[1]).slice(0, YEAR_ROWS)) { put('nonfiction', y, b); lists.nonfiction.get(y).at(-1).weeks = n; }

for (const [kind, years] of Object.entries(lists)) for (const [y, rows] of years) rows.forEach((r, k) => { r.b.pw.push([y, k + 1, r.weeks || 0]); r.rank = k + 1; });
// 1922's tenth place was shared.
for (const r of lists.fiction.get(1922).slice(10)) r.b.pw.find((p) => p[0] === 1922)[1] = 10;

// ── keep what a view shows ──────────────────────────────────────────────────
const keep = new Set(books.filter((b) => b.pw.length));
for (const rows of weeklyYears.values()) for (const r of rows) keep.add(r.b);
for (const b of books) if (b.kind === 'fiction' && [...b.weeks.values()].includes(1)) keep.add(b);
// Pulitzer Prize for Fiction (the Novel until 1947): the first row of each year is the winner.
const pulitzer = S.pulitzer().filter((r) => r.first && r.title && !/^(not awarded|no award)/i.test(r.title + r.author));
const missed = [];
for (const r of pulitzer) {
  const b = book('fiction', r.title, S.people(r.author), r.year, { create: false });
  if (b) { b.pulitzer = r.year; keep.add(b); } else missed.push(`${r.title} (${r.year})`);
}

const list = books.filter((b) => keep.has(b));
list.forEach((b) => { if (b.named) b.title = b.named; });

const used = [...new Set(list.flatMap((b) => b.authors))].sort((a, b) => a - b);
const newIx = new Map(used.map((a, i) => [a, i]));
const plain = list.map((b) => ({ kind: b.kind, title: b.title, authors: b.authors.map((a) => authors[a].name), page: b.page, year: Math.min(...b.pw.map((p) => p[0]), ...(b.weeks.size ? [+weekSet[Math.min(...b.weeks.keys())].slice(0, 4)] : [])) }));
writeFileSync(here('./cache/books/list-us.json'), JSON.stringify({ books: plain, authors: used.map((a) => authors[a]) }));

const info = classify(plain);
const segs = (weeks) => {
  // [first week, rank, rank, …] for each unbroken stretch.
  const out = [];
  for (const [w, r] of [...weeks].sort((a, b) => a[0] - b[0])) {
    const s = out[out.length - 1];
    if (s && s[0] + s.length - 1 === w) s.push(r); else out.push([w, r]);
  }
  return out;
};
const ix = new Map(list.map((b, i) => [b, i]));
const out = {
  v: 1, built: new Date().toISOString().slice(0, 10),
  fams: FAMILIES, srcLabels: SRC_LABELS, weeks: weekSet, lastHardcoverWeek: lastPost45,
  years: [FIRST, lastYear], nonfictionByWeeksFrom: byWeeksFrom,
  authors: used.map((a) => authors[a].name),
  // title, authors, 0 fiction | 1 nonfiction, family, genre source, annual [year, rank, weeks at No. 1 when that is the measure],
  // weekly runs, weeks at No. 1 (nonfiction), Pulitzer year, first published, fame
  books: list.map((b, i) => [b.title, b.authors.map((a) => newIx.get(a)), b.kind === 'fiction' ? 0 : 1, info[i].fam, info[i].src, b.pw.map((p) => (p[2] ? p : p.slice(0, 2))), segs(b.weeks), b.n1.length, b.pulitzer || 0, info[i].published || 0, info[i].fame]),
  weekly: [...weeklyYears].map(([y, rows]) => [y, rows.map((r) => [ix.get(r.b), Math.round(r.p), r.n])]),
};
writeFileSync(here('../data/books.json'), JSON.stringify(out));
const unk = info.filter((x) => x.fam < 0);
console.log(`${list.length} books (${list.filter((b) => b.kind === 'fiction').length} fiction), ${used.length} authors, ${out.weeks.length} weeks to ${weekSet.at(-1)}`);
console.log(`annual lists: fiction ${lists.fiction.size} years, nonfiction ${lists.nonfiction.size}; No. 1s agree with Wikipedia in ${agree}/${compared} weeks before 2011`);
console.log(`Pulitzer winners matched: ${list.filter((b) => b.pulitzer).length} of ${pulitzer.length}, the rest never charted; no genre: ${unk.length} (${info.filter((x, i) => x.fam < 0 && list[i].pw.length).length} on an annual list)`);
if (process.argv.includes('--verbose')) console.log(missed.join('; '));
