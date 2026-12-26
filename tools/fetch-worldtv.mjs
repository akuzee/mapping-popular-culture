// Netflix's weekly global Top 10 and facts about each series → tools/cache/worldtv/.
//   node tools/fetch-worldtv.mjs [--refresh]     (about 20 minutes the first time)
//   all-weeks-global.tsv   weekly top 10s worldwide since the week to July 4, 2021, with hours viewed
//   all-weeks-countries.tsv  the same for 94 countries, ranks only
//   tvmaze.json            {title: [up to ten TVmaze search hits, cut down]}: language, genres, dates, IMDb id
//   wikidata.json          {imdb: {country: [...], genre: [...]}}
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('./cache/worldtv/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const UA = 'Mozilla/5.0 (compatible; chart-data-fetch)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load = (f) => (existsSync(OUT + f) ? JSON.parse(readFileSync(OUT + f, 'utf8')) : {});
const save = (f, v) => writeFileSync(OUT + f, JSON.stringify(v));

for (const f of ['all-weeks-global.tsv', 'all-weeks-countries.tsv']) if (!existsSync(OUT + f) || process.argv.includes('--refresh')) {
  const res = await fetch('https://www.netflix.com/tudum/top10/data/' + f, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('Netflix: HTTP ' + res.status);
  writeFileSync(OUT + f, await res.text());
}
const titles = [...new Set(readFileSync(OUT + 'all-weeks-global.tsv', 'utf8').split('\n').slice(1).map((l) => l.split('\t')).filter((c) => /^TV/.test(c[1])).map((c) => c[3]))];

const mazes = load('tvmaze.json');
const todo = titles.filter((t) => !(t in mazes));
console.log(titles.length, 'series,', todo.length, 'to look up');
for (const [k, t] of todo.entries()) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(t)}`, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res?.ok) {
      mazes[t] = (await res.json()).map(({ show: s }) => ({
        id: s.id, name: s.name, type: s.type, language: s.language, genres: s.genres, premiered: s.premiered, ended: s.ended,
        net: s.network?.name || null, country: s.network?.country?.name || s.webChannel?.country?.name || null, web: s.webChannel?.name || null,
        netflix: s.webChannel?.name === 'Netflix' || /netflix\.com/.test(s.officialSite || ''), imdb: s.externals?.imdb || null,
      }));
      break;
    }
    await sleep(3000 * 2 ** attempt);
  }
  if (k % 100 === 0) { save('tvmaze.json', mazes); console.log('tvmaze', k); }
  await sleep(600); // TVmaze allows 20 calls per 10 seconds
}
save('tvmaze.json', mazes);

const wd = load('wikidata.json');
const ids = [...new Set(Object.values(mazes).flat().filter((s) => s.netflix || s.net).map((s) => s.imdb).filter(Boolean))].filter((i) => !(i in wd));
for (let i = 0; i < ids.length; i += 200) {
  const batch = ids.slice(i, i + 200);
  const q = `SELECT ?imdb ?p ?l WHERE { VALUES ?imdb { ${batch.map((t) => `"${t}"`).join(' ')} } VALUES (?pr ?p) { (wdt:P495 "country") (wdt:P136 "genre") } ?f wdt:P345 ?imdb ; ?pr ?o . ?o rdfs:label ?l . FILTER(LANG(?l) = "en") }`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(q) }).catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    if (!json) { await sleep(4000 * 2 ** attempt); continue; }
    for (const t of batch) wd[t] = { country: [], genre: [] };
    for (const b of json.results.bindings) wd[b.imdb.value][b.p.value].push(b.l.value);
    save('wikidata.json', wd);
    break;
  }
  await sleep(1500);
}
console.log('wikidata', Object.keys(wd).length);
