// Raw sources for the World music side → tools/cache/worldmusic/.
//   node tools/fetch-worldmusic.mjs            charts
//   node tools/fetch-worldmusic.mjs wikidata   artist countries and genres (needs one build first; add `empty` to retry names not found)
// tsort.info and chart2000.com offer these CSVs for download and allow reuse
// with credit, a link and the version number. Both ask for 12 s between requests.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const DIR = new URL('./cache/worldmusic/', import.meta.url).pathname;
const UA = 'Mozilla/5.0 (compatible; chart-research/1.0)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(DIR, { recursive: true });

async function get(url, file, wait) {
  if (existsSync(DIR + file)) return;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(DIR + file, Buffer.from(await res.arrayBuffer()));
  console.log('fetched', file);
  await sleep(wait);
}

if (process.argv[2] !== 'wikidata') {
  await get('https://tsort.info/tsort-chart-2-9-0001.csv', 'tsort-chart-2-9-0001.csv', 12000);
  await get('https://chart2000.com/data/chart2000-songyear-0-3-0074.csv', 'chart2000-songyear-0-3-0074.csv', 12000);
  await get('https://chart2000.com/data/chart2000-songmonth-0-3-0074.csv', 'chart2000-songmonth-0-3-0074.csv', 12000);
  const wiki = (t, f) => get(`https://en.wikipedia.org/wiki/${t}`, f, 1000);
  for (let y = 2020; y <= 2026; y++) {
    await wiki(`List_of_Billboard_Global_200_number_ones_of_${y}`, `global-no1-${y}.html`);
    await wiki(`List_of_Billboard_Global_200_top-ten_singles_in_${y}`, `global-top10-${y}.html`);
  }
  // Wikipedia carries Billboard's year-end Global 200 for these two years only.
  for (const y of [2021, 2022]) await wiki(`Billboard_Year-End_Global_200_singles_of_${y}`, `global-yearend-${y}.html`);
} else {
  // Country and genres for each act the build could not place from music.json,
  // plus countries for all: Wikidata items with that English label that are a
  // band or a person who makes music. Several matches: the best known (most
  // Wikipedia editions) wins.
  const OUT = DIR + 'wikidata-acts.json';
  const cache = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
  const names = JSON.parse(readFileSync(DIR + 'acts.json', 'utf8')).filter((n) => !(n in cache) || (process.argv[3] === 'empty' && !cache[n].length));
  const lit = (t) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  console.log(names.length, 'acts to look up');
  for (let i = 0; i < names.length; i += 40) {
    const batch = names.slice(i, i + 40);
    const labels = batch.flatMap((n) => [n, 'The ' + n]).flatMap((n) => [`${lit(n)}@en`, `${lit(n)}@mul`]);
    const q = `SELECT ?t ?a ?links (GROUP_CONCAT(DISTINCT ?cl;separator="|") AS ?c) (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (MIN(?st) AS ?start) WHERE {
      VALUES ?t { ${labels.join(' ')} }
      { ?a rdfs:label ?t } UNION { ?a skos:altLabel ?t }
      { ?a wdt:P434 ?mb } UNION { ?a wdt:P106/wdt:P279* wd:Q639669 } UNION { ?a wdt:P31/wdt:P279* wd:Q215380 } UNION { ?a wdt:P31/wdt:P279* wd:Q2088357 }
      ?a wikibase:sitelinks ?links .
      OPTIONAL { { ?a wdt:P495 ?co } UNION { ?a wdt:P27 ?co } ?co rdfs:label ?cl . FILTER(LANG(?cl) = "en") }
      OPTIONAL { ?a wdt:P136 ?ge . ?ge rdfs:label ?gl . FILTER(LANG(?gl) = "en") }
      OPTIONAL { { ?a wdt:P571 ?st } UNION { ?a wdt:P569 ?st } }
    } GROUP BY ?t ?a ?links`;
    let json = null;
    for (let k = 0; k < 5 && !json; k++) {
      const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(q) }).catch(() => null);
      if (res?.ok) json = await res.json().catch(() => null); else { console.log('retry', i, res?.status); await sleep(4000 * 2 ** k); }
    }
    if (!json) { console.log('batch failed at', i); continue; }
    for (const n of batch) {
      cache[n] = json.results.bindings.filter((b) => b.t.value === n || b.t.value === 'The ' + n)
        .map((b) => ({ id: b.a.value.split('/').pop(), links: +b.links.value, c: b.c.value.split('|').filter(Boolean), g: b.g.value.split('|').filter(Boolean), start: +(b.start?.value || '').slice(0, 4) || null }))
        .sort((a, b) => b.links - a.links).slice(0, 5);
    }
    if ((i / 40) % 5 === 0) { writeFileSync(OUT, JSON.stringify(cache)); console.log(i, Object.values(cache).filter((x) => x.length).length, 'found'); }
    await sleep(1000);
  }
  writeFileSync(OUT, JSON.stringify(cache));
}
