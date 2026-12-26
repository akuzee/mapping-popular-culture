// Worldwide film grosses → tools/cache/worldmovies/.
//   node tools/fetch-worldmovies.mjs            (about an hour; everything is cached)
//   + title.basics.tsv.gz and title.ratings.tsv.gz from datasets.imdbws.com
//     in tools/cache/worldmovies/imdb/
//
// Nobody publishes a full worldwide ranking under an open licence, so the ranking
// is assembled: a wide net of candidate films, then each film's own worldwide gross
// from the infobox of its English Wikipedia article.
//   1. candidates.json  article titles, from Wikidata (every film since 1968 with a few
//                       language editions, every film with a box-office figure, a lower
//                       bar for big non-Hollywood industries), the films in
//                       data/movies.json, Wikipedia's national highest-grossing lists,
//                       and its "<year> in film" tables
//   2. infobox.json     {title: {final title, director, starring, country, language, gross, released}}
//   3. fx.json          yearly average exchange rates (World Bank), for grosses that
//                       Wikipedia gives only in local money
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { page as wikiPage, tables } from './lib/wiki.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const OUT = here('./cache/worldmovies/');
mkdirSync(OUT + 'sparql', { recursive: true });
const UA = 'Mozilla/5.0 (compatible; chart-data-fetch)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Wikipedia now writes its article links in full; the table parser expects /wiki/ ones.
const page = async (t) => (await wikiPage(t))?.replace(/href="(?:https?:)?\/\/en\.wikipedia\.org\/wiki\//g, 'href="/wiki/') ?? null;
export const FROM = 1968, TO = new Date().getFullYear();

async function sparql(key, q) {
  const file = `${OUT}sparql/${key}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'query=' + encodeURIComponent(q),
    }).catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    if (json) {
      const rows = json.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
      writeFileSync(file, JSON.stringify(rows));
      await sleep(800);
      return rows;
    }
    await sleep(4000 * 2 ** attempt);
  }
  console.log('gave up on', key);
  return [];
}
const EN = '?a schema:about ?f ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?t .';

const LISTS = ['List of highest-grossing films', 'List of highest-grossing Indian films', 'List of highest-grossing films in India', 'List of highest-grossing Hindi films',
  'List of highest-grossing Tamil films', 'List of highest-grossing Telugu films', 'List of highest-grossing South Indian films', 'List of highest-grossing Kannada films',
  'List of highest-grossing Malayalam films', 'List of highest-grossing Indian films in overseas markets', 'List of highest-grossing Japanese films', 'List of highest-grossing films in Japan',
  'List of highest-grossing films in China', 'List of highest-grossing films in South Korea', 'List of highest-grossing films in Hong Kong', 'List of highest-grossing films in Taiwan',
  'List of highest-grossing films in France', 'List of highest-grossing films in Italy', 'List of highest-grossing films in Germany', 'List of highest-grossing films in Russia', 'List of highest-grossing films in the Soviet Union',
  'List of highest-grossing films in Turkey', 'List of highest-grossing Mexican films', 'List of highest-grossing films in Mexico', 'List of highest-grossing films in the Philippines', 'List of highest-grossing Philippine films',
  'List of highest-grossing films in Australia', 'List of highest-grossing films in Brazil', 'List of highest-grossing non-English films', 'List of highest-grossing animated films',
  'List of highest-grossing anime films', 'List of highest-grossing openings for films', 'List of highest-grossing films in the United States and Canada',
  'List of highest-grossing Chinese films', 'List of highest-grossing Asian films', 'List of highest-grossing films in Spain', 'List of highest-grossing films in the United Kingdom'];

async function candidates() {
  // Wikidata's lists run to 50,000 films. Wikipedia limits how fast its articles can
  // be read, so a film found only there also needs an audience: some votes on IMDb.
  const votes = new Map(), year = new Map();
  const imdb = async (f, fn) => { for await (const l of createInterface({ input: createReadStream(OUT + 'imdb/' + f).pipe(createGunzip()) })) fn(l.split('\t')); };
  await imdb('title.ratings.tsv.gz', (c) => { if (+c[2] >= 500) votes.set(c[0], +c[2]); });
  await imdb('title.basics.tsv.gz', (c) => { if (votes.has(c[0])) year.set(c[0], +c[5]); });
  const titles = new Map(); // article title → imdb id where known
  const add = (t, imdb) => { if (t && !(titles.get(t))) titles.set(t, imdb || ''); };
  const seen = (min) => (r) => { if ((votes.get(r.imdb) || 0) >= min && year.get(r.imdb) >= 1980) add(r.t, r.imdb); };
  for (let y = FROM; y <= TO; y++) {
    const rows = await sparql(`year-${y}`, `SELECT DISTINCT ?imdb ?t WHERE { ?f wdt:P577 ?d . hint:Prior hint:rangeSafe true . FILTER(?d >= "${y}-01-01"^^xsd:dateTime && ?d < "${y + 1}-01-01"^^xsd:dateTime) ?f wdt:P345 ?imdb ; wdt:P31/wdt:P279* wd:Q11424 ; wikibase:sitelinks ?n . FILTER(?n >= 6) ${EN} }`);
    rows.forEach(seen(8000));
    if (y % 10 === 0) console.log('wikidata', y, rows.length, titles.size);
  }
  (await sparql('boxoffice', `SELECT DISTINCT ?imdb ?t WHERE { ?f wdt:P2142 ?g ; wdt:P345 ?imdb . FILTER(?g > 5000000) ${EN} }`)).forEach((r) => add(r.t, r.imdb));
  // China, Hong Kong, Taiwan, Japan, South Korea, India, Russia, Soviet Union, Turkey
  for (const c of ['Q148', 'Q8646', 'Q865', 'Q17', 'Q884', 'Q668', 'Q159', 'Q15180', 'Q43']) {
    const rows = await sparql(`country-${c}`, `SELECT DISTINCT ?imdb ?t WHERE { ?f wdt:P495 wd:${c} ; wdt:P31 wd:Q11424 ; wdt:P345 ?imdb ; wdt:P577 ?d ; wikibase:sitelinks ?n . FILTER(?n >= 3 && ?d >= "1980-01-01"^^xsd:dateTime) ${EN} }`);
    rows.forEach(seen(c === 'Q668' ? 3000 : 1500));
    console.log('country', c, rows.length, titles.size);
  }
  const us = JSON.parse(readFileSync(here('../data/movies.json'), 'utf8')).films.filter((f) => f[1] >= FROM && f[2] <= 80 && f[7]).map((f) => f[7]);
  const have = new Set(titles.values());
  const need = us.filter((t) => !have.has(t));
  for (let i = 0; i < need.length; i += 300) {
    (await sparql(`us-${i}-${need.length}`, `SELECT DISTINCT ?imdb ?t WHERE { VALUES ?imdb { ${need.slice(i, i + 300).map((t) => `"${t}"`).join(' ')} } ?f wdt:P345 ?imdb . ${EN} }`)).forEach((r) => add(r.t, r.imdb));
  }
  const pages = [...LISTS];
  for (let y = FROM; y <= TO; y++) pages.push(`${y} in film`);
  for (const p of pages) {
    const html = await page(p);
    if (!html) { console.log('no page', p); continue; }
    for (const t of tables(html)) {
      const head = (t.rows[0] || []).map((x) => x || ''), c = head.findIndex((x) => /^(film|title|movie)\b/i.test(x));
      if (c < 0 || (/in film$/.test(p) && !/gross|rental/i.test(head.join(' ')))) continue;
      for (const row of t.links.slice(1)) {
        const l = row[c];
        if (l && !/^(File|Category|Template|Help|Special|Wikipedia):/.test(l)) add(decodeURIComponent(l).replace(/&amp;/g, '&').replace(/_/g, ' '));
      }
    }
  }
  console.log('candidates', titles.size);
  writeFileSync(OUT + 'candidates.json', JSON.stringify([...titles]));
  return titles;
}

// One infobox parameter per top-level "|", respecting nested templates and links.
export function infobox(src) {
  const at = src.search(/\{\{\s*Infobox (?:Hindu mythological |Korean |Chinese )?film/i);
  if (at < 0) return null;
  const text = src.replace(/<!--[\s\S]*?-->/g, '');
  const start = text.search(/\{\{\s*Infobox /i);
  const params = {};
  let depth = 0, cur = '', i = start;
  const push = () => { const m = cur.match(/^\s*([\w ]+?)\s*=([\s\S]*)$/); if (m) params[m[1].toLowerCase()] = m[2].trim(); cur = ''; };
  for (; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; if (!depth) break; cur += two; i++; continue; }
    if (text[i] === '|' && depth === 1) { push(); continue; }
    cur += text[i];
  }
  push();
  return params;
}

async function infoboxes(titles) {
  const file = OUT + 'infobox.json';
  const cache = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const todo = titles.filter((t) => !(t in cache));
  console.log('infoboxes to fetch', todo.length);
  const strip = (v) => (v || '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').slice(0, 900);
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    let json = null;
    for (let attempt = 0; attempt < 10 && !json; attempt++) {
      const res = await fetch('https://en.wikipedia.org/w/api.php', {
        method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: '0', redirects: '1', maxlag: '5', titles: batch.join('|') }),
      }).catch(() => null);
      const j = res?.ok ? await res.json().catch(() => null) : null;
      if (j && !j.error) json = j;
      else await sleep(1000 * Math.max(5, +(res?.headers.get('retry-after') || 0) + 2)); // wait as long as it asks
    }
    if (!json) { console.log('gave up at', i); break; }
    const to = new Map([...(json.query.normalized || []), ...(json.query.redirects || [])].map((r) => [r.from, r.to]));
    const pages = new Map(json.query.pages.map((p) => [p.title, p]));
    for (const t of batch) {
      let final = t;
      for (let k = 0; k < 4 && to.has(final); k++) final = to.get(final);
      const src = pages.get(final)?.revisions?.[0]?.slots?.main?.content;
      const box = src && infobox(src);
      cache[t] = box ? { t: final, name: strip(box.name), director: strip(box.director), starring: strip(box.starring), voices: strip(box.voices), country: strip(box.country), language: strip(box.language), gross: strip(box.gross), released: strip(box.released), studio: strip(box.distributor) } : null;
    }
    writeFileSync(file, JSON.stringify(cache));
    if ((i / 50) % 20 === 0) console.log('infobox', i, '/', todo.length, new Date().toTimeString().slice(0, 8));
    await sleep(4000);
  }
  writeFileSync(file, JSON.stringify(cache));
}

async function rates() {
  const file = OUT + 'fx.json';
  if (existsSync(file)) return;
  const out = {};
  for (const [cur, iso] of Object.entries({ INR: 'IND', JPY: 'JPN', CNY: 'CHN', KRW: 'KOR', RUB: 'RUS', TRY: 'TUR', HKD: 'HKG', GBP: 'GBR', EUR: 'EMU', PHP: 'PHL', AUD: 'AUS', THB: 'THA', IDR: 'IDN', MXN: 'MEX', BRL: 'BRA' })) {
    const json = await (await fetch(`https://api.worldbank.org/v2/country/${iso}/indicator/PA.NUS.FCRF?format=json&per_page=200`, { headers: { 'User-Agent': UA } })).json();
    out[cur] = Object.fromEntries((json[1] || []).filter((r) => r.value).map((r) => [r.date, r.value]));
    await sleep(500);
  }
  writeFileSync(file, JSON.stringify(out));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  await rates();
  const titles = await candidates();
  await infoboxes([...titles.keys()]);
}
