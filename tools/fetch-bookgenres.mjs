// Genres, first-publication years and how widely known each book and author is, for the
// books in tools/cache/books/list-us.json and list-world.json (written by the builds).
//   node tools/fetch-bookgenres.mjs   → tools/cache/books/wikidata.json, openlibrary.json
// Wikidata (CC0): every work by each listed author, plus the Wikipedia articles the lists
// link to. Open Library: subjects, for books Wikidata has no genre for.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { titleKey, shortKey, surname, fold } from './books/sources.mjs';

const DIR = new URL('./cache/books/', import.meta.url).pathname;
const UA = 'Mozilla/5.0 (compatible; chart-data-fetch)';
const load = (f, d) => (existsSync(DIR + f) ? JSON.parse(readFileSync(DIR + f, 'utf8')) : d);
const save = (f, o) => writeFileSync(DIR + f, JSON.stringify(o));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lists = ['list-us.json', 'list-world.json'].map((f) => load(f, { books: [], authors: [] }));
const books = lists.flatMap((l) => l.books), authors = lists.flatMap((l) => l.authors);
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function sparql(query) {
  for (let k = 0; k < 6; k++) {
    await sleep(1000 * 2 ** k);
    let res;
    try { res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(query) }); } catch { continue; }
    if (!res.ok) continue;
    return (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '')])));
  }
  throw new Error('Wikidata gave up');
}
const esc = (t) => t.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const wd = load('wikidata.json', { pages: {}, authors: {}, works: {}, askedAuthors: [] });

// 1. Wikipedia articles → items (books and authors).
const pages = [...new Set([...books, ...authors].map((x) => x.page).filter(Boolean))].filter((p) => !(p in wd.pages));
for (const c of chunk(pages, 100)) {
  for (const p of c) wd.pages[p] = null;
  for (const r of await sparql(`SELECT ?t ?q WHERE { VALUES ?t { ${c.map((p) => `"${esc(p)}"@en`).join(' ')} } ?a schema:name ?t; schema:isPartOf <https://en.wikipedia.org/>; schema:about ?q. }`)) wd.pages[r.t] = r.q;
  save('wikidata.json', wd);
}
// 2. Authors with no id yet: a person of that exact name whose occupation is a writing one.
const known = new Set(authors.filter((a) => a.qid || wd.pages[a.page]).map((a) => a.name));
wd.byName ||= {};
const names = [...new Set(authors.map((a) => a.name))].filter((n) => !known.has(n) && !(n in wd.byName) && / /.test(n));
for (const c of chunk(names, 60)) {
  for (const n of c) wd.byName[n] = null;
  for (const r of await sparql(`SELECT ?n ?q ?l WHERE { VALUES ?n { ${c.map((p) => `"${esc(p)}"@en`).join(' ')} } ?q rdfs:label|skos:altLabel ?n; wdt:P31 wd:Q5; wdt:P106/wdt:P279* wd:Q482980; wikibase:sitelinks ?l. }`)) {
    const e = wd.byName[r.n]; if (!e || +r.l > e.l) wd.byName[r.n] = { q: r.q, l: +r.l };
  }
  save('wikidata.json', wd);
}
// 3. Every work by those authors, and the works linked directly.
const qids = [...new Set(authors.map((a) => a.qid || wd.pages[a.page] || wd.byName[a.name]?.q).filter(Boolean))].filter((q) => !wd.askedAuthors.includes(q));
const take = (rows) => { for (const r of rows) {
  const w = (wd.works[r.w] ||= { t: [], a: [], g: [], k: [], y: 0, l: 0 });
  const add = (k, v) => { if (v && !w[k].includes(v)) w[k].push(v); };
  add('t', r.t); add('a', r.a); add('g', r.g); add('k', r.k); w.l = Math.max(w.l, +r.l || 0);
  const y = +(r.y || '').slice(0, 4); if (y && (!w.y || y < w.y)) w.y = y;
} };
const BODY = `?w wikibase:sitelinks ?l; rdfs:label ?t. FILTER(LANG(?t)="en")
  OPTIONAL { ?w wdt:P577 ?y } OPTIONAL { ?w wdt:P136 ?gg. ?gg rdfs:label ?g. FILTER(LANG(?g)="en") } OPTIONAL { ?w wdt:P31 ?kk. ?kk rdfs:label ?k. FILTER(LANG(?k)="en") }`;
let n = 0;
for (const c of chunk(qids, 12)) {
  take(await sparql(`SELECT ?w ?t ?a ?y ?g ?k ?l WHERE { VALUES ?a { ${c.map((q) => 'wd:' + q).join(' ')} } ?w wdt:P50 ?a. ?w wikibase:sitelinks ?l. FILTER(?l > 0) ${BODY} }`));
  for (const r of await sparql(`SELECT ?a ?l WHERE { VALUES ?a { ${c.map((q) => 'wd:' + q).join(' ')} } ?a wikibase:sitelinks ?l }`)) wd.authors[r.a] = +r.l;
  wd.askedAuthors.push(...c);
  if (++n % 10 === 0) { save('wikidata.json', wd); console.log(`authors ${n * 12}/${qids.length}`); }
}
const direct = [...new Set(books.map((b) => wd.pages[b.page]).filter((q) => q && !wd.works[q]))];
for (const c of chunk(direct, 40)) take(await sparql(`SELECT ?w ?t ?y ?g ?k ?l WHERE { VALUES ?w { ${c.map((q) => 'wd:' + q).join(' ')} } ${BODY} }`));
save('wikidata.json', wd);
console.log(`Wikidata: ${Object.keys(wd.works).length} works, ${Object.keys(wd.authors).length} authors`);

// 4. Open Library subjects, for books that nothing above gives a genre. Three requests at a time.
const { classify } = await import('./books/classify.mjs');
const ol = load('openlibrary.json', {});
const key = (b) => `${titleKey(b.title)}|${surname(b.authors[0] || '')}`;
const blank = classify(books.map((b) => ({ year: 9999, ...b })));
const todo = [...new Map(books.filter((b, i) => blank[i].fam < 0 && !(key(b) in ol)).map((b) => [key(b), b])).values()];
n = 0;
const total = todo.length;
async function ask(b) {
  const q = new URLSearchParams({ title: b.title.replace(/[:(].*$/, '').trim(), fields: 'title,author_name,subject,first_publish_year,edition_count', limit: '5' });
  if (b.authors[0]) q.set('author', b.authors[0].replace(/ \(novelist\)$/, ''));
  try {
    const res = await fetch('https://openlibrary.org/search.json?' + q, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(40000) });
    if (!res.ok) return sleep(10000); // left for the next run
    const docs = (await res.json()).docs.filter((d) => shortKey(d.title) === shortKey(b.title) || titleKey(d.title).startsWith(shortKey(b.title)));
    ol[key(b)] = docs.length ? { s: [...new Set(docs.flatMap((d) => d.subject || []))].slice(0, 60), y: Math.min(...docs.map((d) => d.first_publish_year || 9999)), e: Math.max(...docs.map((d) => d.edition_count || 0)) } : null;
  } catch { return; }
  if (++n % 50 === 0) { save('openlibrary.json', ol); console.log(`Open Library ${n}/${total}`); }
}
await Promise.all([0, 1, 2].map(async () => { for (let b; (b = todo.shift()); ) { await ask(b); await sleep(700); } }));
save('openlibrary.json', ol);
console.log('done');
