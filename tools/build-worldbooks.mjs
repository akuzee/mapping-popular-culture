// Builds data/worldbooks.json: bestselling fiction in five countries, 2013–2022.
//   node tools/fetch-books.mjs && node tools/fetch-bookgenres.mjs && node tools/build-worldbooks.mjs
//
// Nobody publishes a yearly worldwide book chart. This adds up five national ones: the monthly
// top 10 fiction lists of France, Germany, Italy, Spain and the United States, as gathered by the
// Post45 "International Bestsellers" dataset. Each month at rank r in one country is worth
// 100/√r, the site's usual points, and every country counts the same. Beside it, and never mixed
// into it, is Wikipedia's all-time list of books said to have sold ten million copies or more.
import { readFileSync, writeFileSync } from 'node:fs';
import * as S from './books/sources.mjs';
import { classify, FAMILIES, SRC_LABELS } from './books/classify.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const fixes = JSON.parse(readFileSync(here('./books/overrides.json'), 'utf8'));
const COUNTRIES = ['France', 'Germany', 'Italy', 'Spain', 'United States'];
const ROWS = 30;
const SMALL = new Set('a an and as at but by for from in into nor of on or the to with'.split(' '));
const tidy = (t) => t.replace(/[,;]$/, '').split(' ').map((w, i, a) => (i && SMALL.has(w.toLowerCase()) && !/[:!?.-]$/.test(a[i - 1]) ? w.toLowerCase() : w)).join(' ');

const books = [], index = new Map();
function book(title, names, kind) {
  names = names.map((n) => fixes.authors[n] || n);
  const k = S.titleKey(title), sur = names.map(S.surname);
  let b = (index.get(k) || []).find((x) => sur.some((s) => x.sur.includes(s)));
  if (!b) { b = { title, authors: names, sur, kind, months: new Map(), years: [], all: null }; books.push(b); index.set(k, [...(index.get(k) || []), b]); }
  return b;
}
const rows = S.international().filter((r) => COUNTRIES.includes(r.country));
const monthsOf = new Map(COUNTRIES.map((c) => [c, new Set()]));
for (const r of rows) {
  const b = book(tidy(r.title), S.people(r.credit), 'fiction');
  b.nat ||= r.nationality;
  const c = COUNTRIES.indexOf(r.country);
  monthsOf.get(r.country).add(r.month);
  const m = b.months.get(r.month) || new Map();
  m.set(c, Math.min(r.rank, m.get(c) || 99)); b.months.set(r.month, m);
}
const years = new Map();
for (const b of books) for (const [m, cs] of b.months) {
  const y = +m.slice(0, 4);
  if (!years.has(y)) years.set(y, new Map());
  const e = years.get(y).get(b) || { p: 0, c: new Set() };
  for (const [c, r] of cs) { e.p += 100 / Math.sqrt(r); e.c.add(c); }
  years.get(y).set(b, e);
}
const ranked = new Map([...years].sort((a, b) => a[0] - b[0]).map(([y, m]) => [y, [...m].sort((a, b) => b[1].p - a[1].p).slice(0, ROWS)]));
const keep = new Set();
for (const [y, list] of ranked) list.forEach(([b, e], k) => { keep.add(b); b.years.push([y, k + 1, Math.round(e.p), [...e.c].sort()]); });
for (const r of S.allTime()) {
  const b = book(r.title, S.people(r.credit), null);
  b.all = [r.year, r.sales, r.note.replace(/ million/g, 'M').trim(), r.lang]; b.wikiGenre = r.genre; keep.add(b);
}
const list = books.filter((b) => keep.has(b));
const authors = [...new Set(list.flatMap((b) => b.authors))];
const plain = list.map((b) => ({ kind: b.kind, title: b.title, authors: b.authors, page: null, year: b.all ? b.all[0] : b.years[0][0], wikiGenre: b.wikiGenre || '' }));
writeFileSync(here('./cache/books/list-world.json'), JSON.stringify({ books: plain, authors: authors.map((name) => ({ name, qid: null, page: null })) }));
const info = classify(plain);
const ax = new Map(authors.map((a, i) => [a, i]));
writeFileSync(here('../data/worldbooks.json'), JSON.stringify({
  v: 1, built: new Date().toISOString().slice(0, 10), fams: FAMILIES, srcLabels: SRC_LABELS, countries: COUNTRIES,
  months: Object.fromEntries([...ranked.keys()].map((y) => [y, COUNTRIES.map((c) => [...monthsOf.get(c)].filter((m) => +m.slice(0, 4) === y).length)])),
  authors,
  // title, authors, family, genre source, author's nationality, [year, rank, points, countries],
  // [country, best rank, months], [published, millions, as stated, language] on the all-time list, published, fame
  books: list.map((b, i) => {
    const per = COUNTRIES.map((_, c) => { const rs = [...b.months.values()].filter((m) => m.has(c)).map((m) => m.get(c)); return rs.length ? [c, Math.min(...rs), rs.length] : null; }).filter(Boolean);
    return [b.title, b.authors.map((a) => ax.get(a)), info[i].fam, info[i].src, b.nat || '', b.years, per, b.all || 0, info[i].published || 0, info[i].fame];
  }),
}));
console.log(`${list.length} books: ${list.filter((b) => b.years.length).length} in a yearly top ${ROWS}, ${list.filter((b) => b.all).length} all-time; ${authors.length} authors; no genre ${info.filter((x) => x.fam < 0).length}`);
for (const b of list) if (!b.authors.length || b.authors.some((a) => !/ /.test(a))) console.log('  check author:', b.title, b.authors.join(' + '));
