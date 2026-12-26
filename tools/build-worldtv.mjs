// Builds data/worldtv.json: the series on Netflix's weekly global Top 10s.
//   node tools/build-worldtv.mjs        (after tools/fetch-worldtv.mjs)
// Also writes tools/cache/worldtv/review.tsv: every series with its match and genre.
//
// Two lists are published each week, ten series in English and ten in other
// languages, each with hours viewed worldwide. Hours are the one measure given for
// every week since the start, so everything here is summed in hours.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const here = (p) => new URL(p, import.meta.url).pathname;
const C = here('./cache/worldtv/');
const json = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});
const fixes = json(here('./worldtv/overrides.json'));
const tsv = (f) => readFileSync(C + f, 'utf8').trim().split('\n').slice(1).map((l) => l.replace(/\r$/, '').split('\t'));

// Drama, Crime, Docs, Comedy and Reality keep the slots they have in the US TV map.
export const FAMILIES = [
  { id: 'drama', label: 'Drama', blurb: 'Family, historical, medical and coming-of-age drama' },
  { id: 'crime', label: 'Crime & Action', blurb: 'Crime, mystery, thrillers, action and legal drama' },
  { id: 'scifi', label: 'Sci-Fi, Fantasy & Horror', blurb: 'Science fiction, fantasy, the supernatural and horror' },
  { id: 'romance', label: 'Romance', blurb: 'Romantic drama, from period romance to telenovelas and K-dramas' },
  { id: 'docs', label: 'Documentary', blurb: 'Documentary series, true crime and sport documentaries' },
  { id: 'comedy', label: 'Comedy', blurb: 'Sitcoms and other comedies' },
  { id: 'reality', label: 'Reality & Games', blurb: 'Dating shows, competitions and other unscripted series' },
  { id: 'animation', label: 'Kids & Animation', blurb: 'Animated series, anime and children’s television' },
  { id: 'other', label: 'Other', blurb: 'Talk, stand-up, variety and live events' },
];
const FAM = Object.fromEntries(FAMILIES.map((f, i) => [f.id, i]));
const SRC = { NONE: 0, TVMAZE: 1, WIKIDATA: 2, CLAUDE: 3 };

function family(maze, wdGenres) {
  if (maze) {
    const byType = { Reality: 'reality', 'Game Show': 'reality', Documentary: 'docs', Animation: 'animation', Sports: 'other', 'Talk Show': 'other', Variety: 'other', News: 'docs', 'Panel Show': 'other', 'Award Show': 'other' }[maze.type];
    if (byType) return [byType, SRC.TVMAZE];
    const g = (x) => maze.genres.includes(x);
    if (g('Children')) return ['animation', SRC.TVMAZE];
    if (g('Science-Fiction') || g('Fantasy') || g('Supernatural') || (g('Horror') && !g('Crime'))) return ['scifi', SRC.TVMAZE];
    // Ginny & Georgia is tagged drama, comedy and crime; the crime is a subplot.
    if (g('Thriller') || g('Mystery') || g('Espionage') || g('Legal') || g('Action') || (g('Crime') && !(g('Drama') && g('Comedy')))) return ['crime', SRC.TVMAZE];
    if (g('Comedy') && !g('Drama')) return ['comedy', SRC.TVMAZE];
    if (g('Romance')) return ['romance', SRC.TVMAZE];
    if (g('Drama') || g('Medical') || g('History') || g('Family') || g('War') || g('Western')) return ['drama', SRC.TVMAZE];
    if (g('Comedy')) return ['comedy', SRC.TVMAZE];
  }
  const w = wdGenres.join(' | ').toLowerCase();
  for (const [f, re] of [['docs', /document/], ['reality', /reality|game show|dating/], ['animation', /anime|animat|children/], ['scifi', /science fiction|fantasy|horror|supernatural|dystop/], ['crime', /crime|thriller|mystery|action|police/], ['romance', /roman|telenovela/], ['comedy', /comedy|sitcom/], ['drama', /drama/]]) if (re.test(w)) return [f, SRC.WIKIDATA];
  return [null, SRC.NONE];
}

const norm = (s) => (s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/^the /, '').replace(/[^\p{L}\p{N}]/gu, '');
// TVmaze files a series under its original title but searches every title it is known
// by, so "Money Heist" finds La Casa de Papel. The series must have started before it
// charted, and its language must agree with the list Netflix put it on. Best to worst:
// the same name on Netflix, a Netflix series found by another name, then a namesake
// from elsewhere (most often a licensed series).
function pick(title, hits, english, first) {
  const base = title.replace(/\s*\((?:.*?)\)\s*$/, '');
  const age = (s) => (s.premiered ? (Date.parse(first) - Date.parse(s.premiered)) / 864e5 : 0);
  let best = null;
  for (const [k, s] of (hits || []).entries()) {
    if (s.premiered && s.premiered > first) continue;
    if (!s.premiered && !s.netflix) continue;
    if (s.language && (s.language === 'English') !== english) continue;
    const a = norm(s.name), same = a === norm(title) || a === norm(base);
    const part = a.length > 4 && (a.includes(norm(base)) || norm(base).includes(a));
    const alias = !english && !!s.language && (s.netflix || (k === 0 && age(s) < 400));
    if (!same && !(part && s.netflix) && !alias) continue;
    const score = (same ? 10 : 0) + (s.netflix ? (same ? 5 : part ? 12.5 : 12) : same && age(s) < 400 ? 4 : 0) - k * 0.1 - (same && !s.netflix ? 0 : Math.min(1, age(s) / 3650));
    if (!best || score > best[1]) best = [s, score];
  }
  return best && best[0];
}

const rows = tsv('all-weeks-global.tsv').filter((c) => c[1].startsWith('TV'));
const weeks = [...new Set(rows.map((c) => c[0]))].sort();
const wi = new Map(weeks.map((w, i) => [w, i]));
const shows = new Map();
for (const [week, cat, , title, , hours, , views, ] of rows) {
  const english = cat === 'TV (English)';
  const key = title + (english ? '|en' : '|xx'); // the two lists never share a series, but two can share a name
  if (!shows.has(key)) shows.set(key, { title, english, wk: new Map() });
  const m = shows.get(key).wk, w = wi.get(week), e = m.get(w) || [0, 0];
  m.set(w, [e[0] + +hours, e[1] + (+views || 0)]); // two seasons charting at once add up
}

// Reach: countries where the series made the national Top 10, from the same source.
const reach = new Map();
if (existsSync(C + 'all-weeks-countries.tsv')) for (const [country, , week, cat, rank, title] of tsv('all-weeks-countries.tsv')) {
  if (cat !== 'TV') continue;
  if (!reach.has(title)) reach.set(title, { c: new Map(), us: 0, usBest: 99 });
  const r = reach.get(title);
  r.c.set(country, (r.c.get(country) || 0) + 1);
  if (country === 'United States') { r.us++; r.usBest = Math.min(r.usBest, +rank); }
}

const mazes = json(C + 'tvmaze.json'), wd = json(C + 'wikidata.json');
const COUNTRY = { 'Republic of Ireland': 'Ireland', Korean: 'South Korea', 'Korea, Republic of': 'South Korea', 'United States of America': 'United States', 'Russian Federation': 'Russia', 'Türkiye': 'Turkey', "People's Republic of China": 'China', 'Taiwan, Province of China': 'Taiwan', 'Kingdom of Denmark': 'Denmark' };
// TVmaze's country is where a show aired first, so for a Netflix series Wikidata's country of origin comes first.
const LANG_COUNTRY = { Korean: 'South Korea', Japanese: 'Japan', Turkish: 'Turkey', Polish: 'Poland', Italian: 'Italy', Swedish: 'Sweden', Danish: 'Denmark', Norwegian: 'Norway', Thai: 'Thailand', Icelandic: 'Iceland', Hindi: 'India', Tamil: 'India', Telugu: 'India', Tagalog: 'Philippines', Finnish: 'Finland', Hebrew: 'Israel' };
const out = [], review = [];
for (const s of shows.values()) {
  const wk = [...s.wk].sort((a, b) => a[0] - b[0]);
  const maze = s.title in (fixes.tvmaze || {}) ? (mazes[s.title] || []).find((x) => x.id === fixes.tvmaze[s.title]) || null : pick(s.title, mazes[s.title], s.english, weeks[wk[0][0]]);
  const w = (maze?.imdb && wd[maze.imdb]) || { country: [], genre: [] };
  let [fam, src] = family(maze, w.genre);
  const given = fixes.families?.[s.title];
  if (given && (fam == null || !maze || fixes.tvmaze?.[s.title])) [fam, src] = [given, SRC.CLAUDE];
  const lang = fixes.languages?.[s.title] || maze?.language || (s.english ? 'English' : '');
  let countries = [...new Set((w.country.length ? w.country : maze?.country ? [maze.country] : []).map((c) => COUNTRY[c] || c))];
  if (fixes.countries?.[s.title]) countries = fixes.countries[s.title];
  let guess = 0;
  if (!countries.length && LANG_COUNTRY[lang]) { countries = [LANG_COUNTRY[lang]]; guess = 1; }
  const r = reach.get(s.title);
  const top = r ? [...r.c].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 5) : [];
  out.push([s.title, s.english ? 1 : 0, lang, countries.slice(0, 3), guess, fam == null ? -1 : FAM[fam], src, maze?.premiered || '', maze?.ended || '', maze?.imdb || '', maze?.id || 0,
    wk.map(([i, [h, v]]) => (v ? [i, Math.round(h / 1e5), Math.round(v / 1e5)] : [i, Math.round(h / 1e5)])),
    r ? [r.c.size, r.us, r.us ? r.usBest : 0, top] : null]);
  review.push([Math.round(wk.reduce((t, x) => t + x[1][0], 0) / 1e6), s.title, s.english ? 'en' : 'xx', maze ? maze.name : '-', maze?.premiered || '', lang, countries.join('/'), fam || '-', src, (maze?.type || '') + ':' + (maze?.genres || []).join(',')]);
}
const by = (a, b) => b[11].reduce((t, x) => t + x[1], 0) - a[11].reduce((t, x) => t + x[1], 0);
out.sort(by);
review.sort((a, b) => b[0] - a[0]);
writeFileSync(C + 'review.tsv', review.map((r) => r.join('\t')).join('\n'));
writeFileSync(here('../data/worldtv.json'), JSON.stringify({ v: 1, built: new Date().toISOString().slice(0, 10), fams: FAMILIES, weeks, countriesTotal: new Set([...reach.values()].flatMap((r) => [...r.c.keys()])).size, shows: out }));
const n = (f) => out.filter(f).length;
console.log(`${weeks.length} weeks ${weeks[0]} – ${weeks.at(-1)}; ${out.length} series, ${n((s) => !s[1])} not in English; no TVmaze match ${n((s) => !s[10])}, no genre ${n((s) => s[5] < 0)}, no country ${n((s) => !s[3].length)}, country from language ${n((s) => s[4])}`);
