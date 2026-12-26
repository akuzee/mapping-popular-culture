// Builds data/worldmovies.json: each year's biggest films by worldwide gross.
//   node tools/build-worldmovies.mjs [--audit]    (after tools/fetch-worldmovies.mjs)
// --audit prints how complete each year is and stops; that is how FIRST was chosen.
// Also writes tools/cache/worldmovies/review.tsv (every year's top 25).
//
// The gross is the one in the infobox of the film's Wikipedia article. Where only a
// foreign-currency figure is given it is converted at the release year's average rate.
// Films with only a US/Canada figure are left out: they can't be placed in a world ranking.
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { page as wikiPage, tables, col } from './lib/wiki.mjs';
import { clueMap } from './lib/clues.mjs';
import { gross, names, released } from './lib/worldmovies-parse.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const C = here('./cache/worldmovies/');
const json = (f, d = {}) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d);
const save = (f, v) => writeFileSync(C + f, JSON.stringify(v));
const fixes = Object.assign({ gross: {}, families: {}, year: {}, skip: {}, people: {}, languages: {} }, json(here('./worldmovies/overrides.json')));
const UA = 'Mozilla/5.0 (compatible; chart-data-fetch)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Wikipedia now writes its article links in full; the table parser expects /wiki/ ones.
const page = async (t) => (await wikiPage(t))?.replace(/href="(?:https?:)?\/\/en\.wikipedia\.org\/wiki\//g, 'href="/wiki/') ?? null;
const FIRST = 1988, DEPTH = 100, FLOOR = 1e7, LAST = new Date().getFullYear();
const norm = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]/gu, '');

// ── 1. films and grosses ─────────────────────────────────────────────────────
const box = json(C + 'infobox.json'), fx = json(C + 'fx.json');
const us = json(here('../data/movies.json'));
const usBy = new Map();
us.films.forEach((f) => { if (f[7] && (!usBy.has(f[7]) || f[2] < usBy.get(f[7])[2])) usBy.set(f[7], f); });

// Some US rows carry no IMDb id; those are matched on an exact title and year.
const usNamed = new Map();
for (const f of us.films) if (!f[7]) usNamed.set(norm(f[0]) + f[1], f);

const films = new Map();
for (const [title, imdb] of json(C + 'candidates.json', [])) {
  const b = box[title];
  if (!b || fixes.skip[b.t]) continue;
  if (films.has(b.t)) { films.get(b.t).imdb ||= imdb; continue; }
  const rel = released(b.released);
  const year = fixes.year[b.t] || rel?.y;
  if (!year) continue;
  const countries = names(b.country).map((c) => ({ USA: 'United States', US: 'United States', 'United States of America': 'United States', UK: 'United Kingdom', "People's Republic of China": 'China', 'Mainland China': 'China', 'Republic of Korea': 'South Korea', Korea: 'South Korea' }[c] || c)).slice(0, 4);
  const g = fixes.gross[b.t] ? { usd: fixes.gross[b.t], how: 'edited' } : gross(b.gross, year, countries.join(' '), fx);
  films.set(b.t, { page: b.t, title: b.t.replace(/ \([^)]*\bfilm\b[^)]*\)$/i, ''), year, rel, imdb, countries, langs: fixes.languages[b.t] || names(b.language).slice(0, 3), dirs: names(b.director).slice(0, 3), cast: names(b.starring || b.voices).slice(0, 4), dist: names(b.studio)[0] || '', g, raw: b.gross });
}
// Wikipedia's own yearly top tens: a check on the assembled ranking, and a
// fallback for a film whose infobox gives no usable figure.
const tens = new Map();
for (let y = 1970; y <= LAST; y++) {
  const t = tables(await page(`${y} in film`)).find((t) => col(t.rows[0], /rank/i) >= 0 && /worldwide gross/i.test(t.rows[0].join(' ')));
  if (!t) continue;
  const ct = col(t.rows[0], /title/i), cv = col(t.rows[0], /gross/i);
  const list = t.rows.slice(1).map((r, k) => {
    const link = t.links[k + 1][ct];
    const key = link && decodeURIComponent(link).replace(/&amp;/g, '&').replace(/_/g, ' ');
    return { page: box[key]?.t || key, title: r[ct].replace(/\s*[†‡]+$/, ''), v: +((r[cv].match(/\d[\d,]{5,}/g) || []).pop() || '').replace(/,/g, '') };
  });
  tens.set(y, list);
  for (const e of list) { const f = films.get(e.page); if (f && (!f.g || f.g.how === 'domestic') && e.v) f.g = { usd: e.v, how: 'table' }; if (f && Math.abs(f.year - y) === 1) f.year = y; } // a December gala before a January release
}
for (const f of films.values()) {
  f.us = (f.imdb && usBy.get(f.imdb)) || usNamed.get(norm(f.title) + f.year) || null;
  if (f.us && us.units[f.us[1]] !== 'gross') f.us = null;
  // An unmarked figure below the US gross is a US figure, not a worldwide one.
  if (f.us && f.g?.how === 'usd' && f.us[3] > f.g.usd * 1.02) f.g.how = 'domestic';
}

const byYear = new Map();
const world = (f) => f.g && f.g.how !== 'domestic';
for (const f of films.values()) if (world(f)) { if (!byYear.has(f.year)) byYear.set(f.year, []); byYear.get(f.year).push(f); }
for (const l of byYear.values()) l.sort((a, b) => b.g.usd - a.g.usd);

if (process.argv.includes('--audit')) {
  console.log('year  ww≥1M | #20 #50 #100 $M | US top 20/50 with a world figure, and with one clearly above domestic | fx/usd in top 50 | agreement with Wikipedia top 10');
  for (let y = 1970; y <= LAST; y++) {
    const l = byYear.get(y) || [], m = (k) => (l[k] ? Math.round(l[k].g.usd / 1e6) : '-');
    const usTop = (n) => us.films.filter((f) => f[1] === y && f[2] <= n && us.units[y] === 'gross');
    const byId = new Map([...films.values()].filter((f) => f.imdb).map((f) => [f.imdb, f]));
    const cov = (n) => { const u = usTop(n), w = u.filter((f) => world(byId.get(f[7]) || {})); return `${w.length}/${u.length}, ${w.filter((f) => byId.get(f[7]).g.usd > f[3] * 1.03).length}`; };
    const top = l.slice(0, 10).map((f) => f.page), t = tens.get(y);
    const miss = t ? t.filter((e) => !top.includes(e.page)).map((e) => `${e.title} ${Math.round(e.v / 1e6)} vs ${films.has(e.page) ? Math.round((films.get(e.page).g?.usd || 0) / 1e6) + ' in ' + films.get(e.page).year : 'none'}`) : [];
    console.log(y, String(l.filter((f) => f.g.usd > 1e6).length).padStart(4), '|', m(19), m(49), m(99), '|', cov(20), '|', cov(50), '|', l.slice(0, 50).filter((f) => f.g.how === 'fx').length, '|', t ? `${t.length - miss.length}/${t.length}` : '-', miss.join('; '));
  }
  process.exit(0);
}

const kept = [];
for (let y = FIRST; y <= LAST; y++) (byYear.get(y) || []).filter((f) => f.g.usd >= FLOOR).slice(0, DEPTH).forEach((f, k) => { f.rank = k + 1; kept.push(f); });

// ── 2. IMDb ratings and genres, Wikidata genres and the gender of people ─────
async function sparql(q) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(q) }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    if (j) { await sleep(1000); return j.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))); }
    await sleep(4000 * 2 ** attempt);
  }
  throw new Error('Wikidata did not answer');
}
const lit = (t) => JSON.stringify(t);
async function cached(file, keys, size, query, blank, take) {
  const c = json(C + file), todo = [...new Set(keys)].filter((k) => !(k in c));
  for (let i = 0; i < todo.length; i += size) {
    const batch = todo.slice(i, i + size);
    const rows = await sparql(query(batch));
    for (const k of batch) c[k] = blank();
    for (const r of rows) if (r.k in c) take(c, r);
    save(file, c);
  }
  return c;
}
const wdFilms = await cached('films-wd.json', kept.map((f) => f.page), 150, (b) => `SELECT ?k ?imdb ?g WHERE { VALUES ?t { ${b.map((t) => lit(t) + '@en').join(' ')} } ?a schema:name ?t ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?f . BIND(STR(?t) AS ?k) OPTIONAL { ?f wdt:P345 ?imdb } OPTIONAL { ?f wdt:P136 ?o . ?o rdfs:label ?g . FILTER(LANG(?g) = "en") } }`,
  () => ({ imdb: '', g: [] }), (c, r) => { if (r.imdb?.startsWith('tt')) c[r.k].imdb ||= r.imdb; if (r.g && !c[r.k].g.includes(r.g)) c[r.k].g.push(r.g); });
for (const f of kept) {
  f.imdb ||= wdFilms[f.page].imdb;
  f.us ||= f.imdb && us.units[usBy.get(f.imdb)?.[1]] === 'gross' ? usBy.get(f.imdb) : null;
}

async function imdb(ids) {
  const c = json(C + 'imdb-films.json'), want = new Set(ids.filter((i) => !(i in c)));
  if (!want.size) return c;
  const rows = async (file, fn) => { for await (const l of createInterface({ input: createReadStream(C + 'imdb/' + file).pipe(createGunzip()) })) { const x = l.split('\t'); if (want.has(x[0])) fn(x); } };
  for (const i of want) c[i] = { genres: [], runtime: null, rating: null, votes: 0 };
  await rows('title.basics.tsv.gz', (x) => { c[x[0]].genres = x[8] === '\\N' ? [] : x[8].split(','); c[x[0]].runtime = +x[7] || null; });
  await rows('title.ratings.tsv.gz', (x) => { c[x[0]].rating = +x[1]; c[x[0]].votes = +x[2]; });
  save('imdb-films.json', c);
  return c;
}
const facts = await imdb(kept.map((f) => f.imdb).filter(Boolean));

// ── 3. genre families, by the rules of tools/build-movies.mjs ────────────────
// A film in data/movies.json keeps the family it has there. For the rest this is
// the same vote (that file runs its build on import, so the rules are repeated).
const FAM = Object.fromEntries(us.fams.map((f, i) => [f.id, i]));
const SRC = { NONE: 0, WIKIDATA: 1, IMDB: 2, EDITED: 3 };
const IMDB_VOTE = { Action: ['action', 2], Adventure: ['action', 1], War: ['action', 2], Western: ['action', 2], 'Sci-Fi': ['scifi', 2], Fantasy: ['scifi', 2], Comedy: ['comedy', 2], Horror: ['horror', 2], Thriller: ['horror', 1], Mystery: ['horror', 1], Drama: ['drama', 2], Romance: ['drama', 2], Biography: ['drama', 2], History: ['drama', 1], Crime: ['drama', 1], Sport: ['drama', 1], Music: ['drama', 1], Documentary: ['other', 3] };
const LABEL_FAMILY = [
  ['other', /^documentary|concert film/], ['drama', /comedy[- ]drama|dramedy/], ['action', /action thriller|spy thriller/], ['comedy', /comedy|parody|spoof|satir/],
  ['horror', /horror|slasher|zombie/], ['thriller', /thriller|suspense|mystery|psychological|neo-noir/],
  ['scifi', /science fiction|fantasy|space opera|cyberpunk|dystopian|sword and sorcery|kaiju|fairy tale|supernatural/],
  ['action', /action|adventure|war film|western|spy|disaster|martial arts|wuxia|swashbuckler|heist|epic film|sword-and-sandal|military|pirate|submarine/],
  ['drama', /drama|romance|romantic|biographical|crime|historical|sports|coming-of-age|family|legal|teen|melodrama|period|political|christmas|lgbt|road|buddy|noir|social/],
];
const TIE = ['comedy', 'scifi', 'action', 'horror', 'drama', 'other'];
function family(ig, labels) {
  const has = (g) => ig.includes(g);
  if (has('Animation') || labels.some((l) => /animated|anime/i.test(l))) return ['animation', has('Animation') ? SRC.IMDB : SRC.WIKIDATA];
  if (has('Documentary') || labels.some((l) => /^documentary|concert film/i.test(l))) return ['other', has('Documentary') ? SRC.IMDB : SRC.WIKIDATA];
  if (labels.some((l) => /superhero/i.test(l))) return ['superhero', SRC.WIKIDATA];
  // Wikidata tags most Indian films "musical"; there songs are the norm, not the genre.
  const votes = {}, vote = (f, w) => { votes[f] = (votes[f] || 0) + w; }, best = {};
  for (const g of ig) if (IMDB_VOTE[g]) vote(...IMDB_VOTE[g]);
  for (const l of labels) {
    const f = LABEL_FAMILY.find(([, re]) => re.test(l.toLowerCase()))?.[0];
    const w = /^drama film$/i.test(l) ? 0.5 : f === 'scifi' ? 1.5 : 1;
    if (f === 'scifi' || f === 'horror') best[f] = (best[f] || 0) + w; else if (f) best[f] = Math.max(best[f] || 0, w);
    if (/\b(?!comedy\b)[a-z-]+ comedy|comedy (?:horror|thriller)|parody|spoof/i.test(l) && !/comedy[- ]drama/i.test(l)) best.compound = 2;
  }
  for (const [f, w] of Object.entries(best)) vote({ compound: 'comedy', thriller: 'horror' }[f] || f, w);
  const r = Object.entries(votes).sort((a, b) => b[1] - a[1] || TIE.indexOf(a[0]) - TIE.indexOf(b[0]));
  return r.length ? [r[0][0], labels.length ? SRC.WIKIDATA : SRC.IMDB] : [null, SRC.NONE];
}
for (const f of kept) {
  const m = facts[f.imdb] || { genres: [], runtime: null, rating: null, votes: 0 }, wd = wdFilms[f.page].g;
  f.m = m;
  f.genres = (wd.length ? wd : m.genres).slice(0, 6);
  const indian = f.countries.includes('India');
  if (fixes.families[f.page]) [f.fam, f.src] = [FAM[fixes.families[f.page]], SRC.EDITED];
  else if (f.us && f.us[5] >= 0) [f.fam, f.src] = [f.us[5], f.us[6]];
  else {
    const musical = !indian && (m.genres.includes('Musical') || (wd.some((l) => /musical/i.test(l)) && !m.genres.includes('Comedy')));
    const [fam, src] = musical && !m.genres.includes('Animation') ? ['musical', SRC.WIKIDATA] : family(m.genres, wd);
    [f.fam, f.src] = [fam == null ? -1 : FAM[fam], src];
  }
}

// ── 4. people: the names on the Wikipedia article ────────────────────────────
// One name can be two people (Tom Holland, actor and director) and one person can
// have two names (Jada Pinkett Smith). The article each name links to settles both.
const linksIn = (b) => { const l = {}; for (const src of [b?.director, b?.starring, b?.voices]) for (const m of (src || '').matchAll(/\[\[([^|\]#]+)(?:\|([^\]]*))?\]\]/g)) l[(m[2] || m[1]).trim()] ||= m[1].trim().replace(/_/g, ' '); return l; };
const called = new Map(), together = new Set(); // article → names used for it; articles that are two people
for (const f of kept) {
  f.links = linksIn(box[f.page]);
  const here = {};
  for (const n of new Set([...f.dirs, ...f.cast])) {
    const t = f.links[n];
    if (!t || fixes.people[t]) continue;
    if (here[t]) together.add(t);
    here[t] = n;
    if (!called.has(t)) called.set(t, new Map());
    called.get(t).set(n, (called.get(t).get(n) || 0) + 1);
  }
}
const alias = {};
for (const [t, m] of called) if (m.size > 1 && !together.has(t)) { const best = [...m].sort((a, b) => b[1] - a[1])[0][0]; for (const n of m.keys()) if (n !== best) alias[n] = [best, t]; }
save('aliases.json', alias);
for (const f of kept) for (const k of ['dirs', 'cast']) f[k] = [...new Set(f[k].map((n) => fixes.people[f.links[n]] || (alias[n] && (!f.links[n] || f.links[n] === alias[n][1]) ? alias[n][0] : n)))];
const people = [], at = new Map();
const person = (n) => { if (!at.has(n)) { at.set(n, people.length); people.push(n); } return at.get(n); };
for (const f of kept) { f.d = f.dirs.map(person); f.c = f.cast.map(person); }
const linked = {}; // name → article, from the infobox links
for (const f of kept) for (const src of [box[f.page]?.director, box[f.page]?.starring]) for (const m of (src || '').matchAll(/\[\[([^|\]#]+)(?:\|([^\]]*))?\]\]/g)) linked[(m[2] || m[1]).trim()] ||= m[1].trim();
for (const [t, n] of Object.entries(fixes.people)) linked[n] = t;
const inCast = new Set(kept.flatMap((f) => f.cast));
const gender = await cached('gender.json', [...inCast].map((n) => linked[n]).filter(Boolean).map((t) => t[0].toUpperCase() + t.slice(1)), 250, (b) => `SELECT ?k ?s WHERE { VALUES ?t { ${b.map((t) => lit(t) + '@en').join(' ')} } ?a schema:name ?t ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?p . ?p wdt:P21 ?s . BIND(STR(?t) AS ?k) }`,
  () => '', (c, r) => { c[r.k] = r.s.split('/').pop(); });
const usWomen = new Set(us.actresses.map((i) => us.people[i]));
const isWoman = (n) => { const t = linked[n]; return usWomen.has(n) || (t && ['Q6581072', 'Q1052281'].includes(gender[t[0].toUpperCase() + t.slice(1)])); };

const bp = new Set((us.awards?.bestPicture || []).map((i) => us.films[i][7]));
const HOW = { world: 0, usd: 0, fx: 1, table: 2, edited: 3 };
const out = {
  v: 1, built: new Date().toISOString().slice(0, 10), fams: us.fams, usBuilt: us.built,
  films: kept.map((f) => [
    f.title, f.year, f.rank, Math.round(f.g.usd / 1e4), f.dist, f.fam, f.src, f.imdb || '', f.m.rating, f.m.votes, f.m.runtime, f.d, f.c,
    f.rel ? [f.rel.m, f.rel.d] : [], f.genres, f.countries, f.langs,
    f.us ? [f.us[1], f.us[2], Math.round(f.us[3] / 1e4)] : 0, HOW[f.g.how], f.g.how === 'fx' ? [f.g.cur, Math.round(f.g.local / 1e6)] : 0,
    f.page === f.title ? 0 : f.page, bp.has(f.imdb) ? 1 : 0,
  ]),
  people, women: people.map((n, i) => (isWoman(n) ? i : -1)).filter((i) => i >= 0),
};
// Quiz-archive mentions, as already counted for the US map.
const pc = new Map(Object.entries(us.clues?.people || {}).map(([i, n]) => [us.people[i], n])), fc = new Map(Object.entries(us.clues?.films || {}).map(([i, n]) => [us.films[i][7], n]));
out.clues = { films: clueMap('films', kept.map((f) => f.imdb)), people: clueMap('people', people) };
kept.forEach((f, i) => { const n = fc.get(f.imdb); if (n) out.clues.films[i] = n; });
people.forEach((p, i) => { const n = pc.get(p); if (n) out.clues.people[i] = n; });
writeFileSync(here('../data/worldmovies.json'), JSON.stringify(out));
writeFileSync(C + 'review.tsv', kept.filter((f) => f.rank <= 25).map((f) => [f.year, f.rank, f.title, Math.round(f.g.usd / 1e6), f.g.how, f.us ? `us#${f.us[2]} ${Math.round(f.us[3] / 1e6)}` : '-', f.countries.join('/'), f.langs.join('/'), out.fams[f.fam]?.id, f.src, f.genres.join(','), f.dirs.join('/'), f.cast.join('/'), f.raw.replace(/\s+/g, ' ').slice(0, 80)].join('\t')).join('\n'));
const n = (fn) => kept.filter(fn).length;
console.log(`${kept.length} films ${FIRST}–${LAST}; ${n((f) => !f.imdb)} no IMDb id, ${n((f) => f.fam < 0)} no genre, ${n((f) => f.g.how === 'fx')} converted, ${n((f) => !f.us)} not in the US data, ${n((f) => f.langs.length && f.langs[0] !== 'English')} not in English, ${people.length} people, women ${out.women.length}`);
