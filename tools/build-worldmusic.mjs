// Builds data/worldmusic.json (run tools/fetch-worldmusic.mjs first).
//   node tools/build-worldmusic.mjs
//
// 1958–2020: our own tally of national charts (lib/worldcharts.mjs).
// 2021–2022: Billboard's official year-end Global 200 (Wikipedia).
// 2023 on:   songs that peaked in the Global 200's top ten that year (Wikipedia),
//            ranked by weeks in the top ten ÷ √peak.
// Songs and acts are matched to data/music.json for US peaks and genres.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { FAMILIES, FAM_INDEX, familyOf } from './genres.mjs';
import { tables } from './lib/wiki.mjs';
import { COUNTRIES, actsOf, coreTitle, fold, loadSongs, normName, normTitle, score } from './lib/worldcharts.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const DIR = here('./cache/worldmusic/');
const us = JSON.parse(readFileSync(here('../data/music.json'), 'utf8'));
const usFix = JSON.parse(readFileSync(here('./overrides.json'), 'utf8'));
const fixes = JSON.parse(readFileSync(here('./worldmusic/overrides.json'), 'utf8'));
const FIRST = 1958, TALLY_LAST = 2020, KEEP = 100, KEEP_ALT = 40;
// 0–5 mirror SRC in build.mjs.
const SRC = { NONE: 0, WD_ARTIST: 6, CLAUDE: 7 };

// ── the tally ────────────────────────────────────────────────────────────────
const { songs: all } = loadSongs();
score(all);
// ── matching to the US side ──────────────────────────────────────────────────
const usWeeks = us.weeks, usYear = (w) => +usWeeks[w].slice(0, 4);
const usSongs = us.songs.map(([title, credit, acts, nLead, fam, src, segs], i) => {
  let peak = 999, pw = 0;
  for (const seg of segs) for (let j = 1; j < seg.length; j++) if (seg[j] < peak) { peak = seg[j]; pw = seg[0] + j - 1; }
  const last = segs[segs.length - 1];
  return { i, title, credit, acts, nLead, fam, src, peak, pw, y0: usYear(segs[0][0]), y1: usYear(last[0] + last.length - 2), names: [...new Set([...acts.map((a) => normName(us.acts[a][0])), ...actsOf(credit), normName(credit)])] };
});
// Titles differ in brackets, slashes, "Pt. 1" and spelling, so each song is filed under several forms.
const forms = (t) => {
  const f = new Set();
  const add = (x) => { const k = normTitle(x.replace(/\b(\w+)in'/g, '$1ing').replace(/\s*[,(-]*\s*(?:pts?|parts?)\.?\s*(?:[0-9iv]+|one|two)\)?/i, '')); if (k.length) { f.add(k); f.add(k.replace(/^the/, '')); } };
  add(t); add(coreTitle(t));
  add(t.replace(/\s*\(.*?\)\s*/g, ' ')); add(t.replace(/[()]/g, ''));
  for (const p of t.split(/\s*\/\s*/)) { add(p); add(p.replace(/\s*\(.*?\)\s*/g, ' ')); }
  const inner = t.match(/\((.{8,})\)/); if (inner && !/version|remix/i.test(inner[1])) add(inner[1]);
  return [...f].filter(Boolean);
};
const usIdx = new Map();
for (const s of usSongs) for (const f of forms(s.title)) { if (!usIdx.has(f)) usIdx.set(f, []); usIdx.get(f).push(s); }
const alias = new Map([...Object.entries(usFix.aliases), ...Object.entries(fixes.aliases)].map(([a, b]) => [normName(a), normName(b)]));
const canon = (n) => alias.get(n) ?? n;
const sameAct = (a, b) => a.some((x) => b.some((y) => { const p = canon(x), q = canon(y); return p === q || (Math.min(p.length, q.length) >= 5 && (p.includes(q) || q.includes(p))); }));
// `peak` is the source's own US peak: with several Hot 100 entries of one title, the one that agrees wins.
function usMatch(title, names, y, peak) {
  const manual = fixes.us[`${title}|${y}`];
  if (manual === null) return null;
  const c = [...new Set(forms(manual ?? title).flatMap((f) => usIdx.get(f) || []))].filter((s) => y >= s.y0 - 2 && y <= s.y1 + 2 && (y - s.y0 <= 4 || s.y1 - s.y0 > 4));
  return c.filter((s) => sameAct(names, s.names)).sort((a, b) => (b.peak === peak) - (a.peak === peak) || Math.abs(a.y0 - y) - Math.abs(b.y0 - y) || a.peak - b.peak)[0] || null;
}

// Fallback for respelled titles ("Duelling Banjos", "Tik-Toc"): the source's own US
// peak must equal the song's Hot 100 peak in the same year, and then either the act
// matches and the titles are alike, or the titles are nearly identical.
const grams = (t) => { const k = normTitle(t), g = new Set(); for (let i = 0; i < k.length - 1; i++) g.add(k.slice(i, i + 2)); return g; };
const alike = (a, b) => { const x = grams(a), y = grams(b); let n = 0; for (const g of x) if (y.has(g)) n++; return (2 * n) / (x.size + y.size || 1); };
function usByPeak(s) {
  const r = s.rows?.find((x) => x.c === 'us' && x.peak);
  if (!r) return null;
  let best = null, bs = 0;
  for (const u of usSongs) {
    if (u.peak !== r.peak || s.y < u.y0 - 1 || s.y > u.y0 + 2) continue;
    const sim = alike(s.title, u.title), v = sameAct(s.names, u.names) && sim >= 0.35 ? sim + 0.5 : sim >= 0.8 ? sim : 0;
    if (v > bs) [best, bs] = [u, v];
  }
  return best;
}
const fuzzy = [];
const matchUS = (s, usePeak) => {
  s.names = [...new Set([...actsOf(s.artist), normName(s.artist)])];
  if (fixes.us[`${s.title}|${s.y}`] === null) { s.us = null; return; }
  s.us = usMatch(s.title, s.names, s.y, usePeak && s.rows.find((x) => x.c === 'us' && x.peak)?.peak);
  if (!s.us && (s.us = usByPeak(s))) fuzzy.push(`${s.y} ${s.title} / ${s.artist} → ${s.us.title} / ${s.us.credit}`);
  // A song can reach the Hot 100 years after the rest of the world ("Can the Can", 1973 and 1976).
  if (!s.us) { const fs = forms(s.title); s.us = [...new Set(fs.flatMap((f) => usIdx.get(f) || []))].filter((u) => actsOf(s.artist).every((n) => u.names.some((x) => canon(x) === canon(n)))).sort((a, b) => Math.abs(a.y0 - s.y) - Math.abs(b.y0 - s.y))[0] || null; if (s.us) fuzzy.push(`other year: ${s.y} ${s.title} / ${s.artist} → ${s.us.y0} ${s.us.title}`); }
};
// Two source entries that turn out to be one Hot 100 song ("P!nk" / "Pink") are joined, then everything is scored again.
{
  const byUS = new Map();
  for (const s of all.filter((x) => x.score >= 4 || x.scoreX >= 4)) { matchUS(s); if (s.us) { if (!byUS.has(s.us.i)) byUS.set(s.us.i, []); byUS.get(s.us.i).push(s); } }
  const gone = new Set();
  for (const g of byUS.values()) {
    g.sort((a, b) => b.score - a.score);
    for (const s of g.slice(1)) {
      const h = g[0], fs = forms(h.title);
      if (Math.abs(h.t - s.t) > 1.5 || !(forms(s.title).some((f) => fs.includes(f)) || alike(h.title, s.title) >= 0.5)) continue;
      h.ev.push(...s.ev); gone.add(s);
    }
  }
  console.log(`joined ${gone.size} duplicate entries`);
  for (let i = all.length - 1; i >= 0; i--) if (gone.has(all[i])) all.splice(i, 1);
}
const { cover } = score(all);

const items = [];                       // everything the app will hold
const main = {}, alt = {}, info = {};
for (let y = FIRST; y <= TALLY_LAST; y++) {
  const pool = all.filter((s) => s.y === y);
  const top = [...pool].sort((a, b) => b.score - a.score).slice(0, KEEP);
  const topX = pool.filter((s) => s.scoreX > 0).sort((a, b) => b.scoreX - a.scoreX).slice(0, KEEP_ALT);
  for (const s of [...top, ...topX]) if (!items.includes(s)) items.push(s);
  main[y] = top.map((s, i) => [i + 1, s, s.score]);
  alt[y] = topX.map((s, i) => [i + 1, s, s.scoreX]);
  info[y] = { src: 'tally', charts: cover(y).map((c) => c.id) };
}

for (const s of items) matchUS(s, true);
const unmatchedUS = [];
for (const s of items) {
  const r = s.rows.find((r) => r.c === 'us' && r.peak);
  if (!s.us && r && s.t >= 1958.6) unmatchedUS.push([s.y, r.peak, s.title, s.artist]);
}

// ── the Global 200 years ─────────────────────────────────────────────────────
const quoted = (c) => { const m = c.match(/"\s*(.*?)\s*(?:"|$)/); return m ? m[1] : null; };
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const dateOf = (c, y) => { const m = (c || '').match(/^([A-Z][a-z]+) (\d+)(?:, (\d{4}))?/); return m && MONTHS.includes(m[1]) ? `${m[3] || y}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const yearFrac = (d) => +d.slice(0, 4) + (+d.slice(5, 7) - 1) / 12 + +d.slice(8, 10) / 366;
const cleanArtist = (a) => a.replace(/\s*\[.*?\]/g, '').replace(/(\D)\s+\d$/, '$1').trim();
const read = (kind, y) => tables(readFileSync(`${DIR}global-${kind}-${y}.html`, 'utf8'));
// A Global 200 song: one already in the tally, or a new one.
function globalItem(title, artist, y) {
  artist = cleanArtist(artist);
  const names = [...new Set([...actsOf(artist), normName(artist)])], fs = forms(title);
  let s = items.filter((x) => (x.forms ||= forms(x.title)).some((f) => fs.includes(f)) && sameAct(names, x.names)).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  // The tally's own songs from 2021 on carry their national peaks.
  if (!s) {
    s = all.filter((x) => x.y > TALLY_LAST && (x.forms ||= forms(x.title)).some((f) => fs.includes(f)) && sameAct(names, x.names)).sort((a, b) => b.ev.length - a.ev.length)[0];
    if (s) { s.names = [...new Set([...names, ...s.names])]; Object.assign(s, { title, artist, y, wasTally: false }); } else s = { title, artist, y, t: y + 0.5, rows: [], names };
    s.us = usMatch(title, s.names, y);
    items.push(s);
  } else if (!s.artistW) s.artistW = artist;
  return s;
}
const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026].filter((y) => existsSync(`${DIR}global-no1-${y}.html`));
const usedIn = new Map();
const once = (s, y, title, artist) => { // two versions of a song on one list stay two songs
  const k = y + '|' + items.indexOf(s);
  if (!usedIn.has(k)) { usedIn.set(k, 1); return s; }
  const t = { title, artist: cleanArtist(artist), y, t: y + 0.5, rows: [], names: s.names };
  t.us = [...new Set(forms(title).flatMap((f) => usIdx.get(f) || []))].filter((u) => u !== s.us && sameAct(actsOf(artist), u.names)).sort((a, b) => b.y0 - a.y0)[0] || null;
  items.push(t);
  return t;
};
for (const y of [2021, 2022]) {
  const rows = read('yearend', y)[0].rows.filter((r) => /^\d+$/.test(r[0]));
  main[y] = rows.slice(0, KEEP).map((r) => [+r[0], once(globalItem(quoted(r[1]) ?? r[1], r[2], y), y, quoted(r[1]) ?? r[1], r[2]), 100 / Math.sqrt(+r[0])]);
  alt[y] = rows.slice(0, KEEP_ALT).map((r) => [+r[0], globalItem(quoted(r[3]) ?? r[3], r[4], y), 100 / Math.sqrt(+r[0])]);
  info[y] = { src: 'yearend' };
}
// Peak and weeks in the Global 200's top ten, from the yearly top-ten lists.
for (const y of years) for (const t of read('top10', y)) {
  const own = new RegExp(`that peaked in ${y}`).test(t.caption), holiday = /oliday/.test(t.caption);
  const rows = [];
  for (const r of t.rows) {
    const title = quoted(r[1] || ''), wk = parseInt(r[5], 10);
    if (!title || !wk || r[0] === r[1]) continue;
    if (!own && !holiday) continue; // each song is taken from the page for the year it peaked
    const s = globalItem(title, r[2], y), pd = dateOf(r[4], y);
    if (!s.g || wk > s.g.wk) s.g = { peak: +r[3], wk, date: pd };
    if (s.rows.length === 0 && pd) s.t = yearFrac(pd);
    if (own) rows.push([s, wk / Math.sqrt(+r[3])]);
  }
  if (own && y >= 2023) {
    main[y] = [...new Map(rows).entries()].sort((a, b) => b[1] - a[1]).map(([s, v], i) => [i + 1, s, v]);
    info[y] = { src: 'topten' };
  }
}
// Weekly number ones, Global 200 and Global Excl. US, and Billboard's song of the year (†).
const no1 = [], no1x = [], best = {};
for (const y of years) for (const t of read('no1', y)) {
  if (!/^Issue date/.test(t.rows[0][0])) continue;
  for (const r of t.rows) {
    const d = dateOf(r[0], y), a = quoted(r[1] || ''), b = quoted(r[3] || '');
    if (!d || !a) continue;
    const s = globalItem(a, r[2], y);
    no1.push([d, s]);
    if (/†/.test(r[1])) best[y] = s;
    if (b) no1x.push([d, globalItem(b, r[4], y)]);
  }
}
if (!best[2021]) best[2021] = main[2021][0][1]; // never No. 1 in a week, so it has no † in that table
for (const y of [2022]) if (best[y] && best[y] !== main[y][0][1]) throw new Error(`year-end #1 mismatch ${y}`);

// ── acts ─────────────────────────────────────────────────────────────────────
// A name on the US chart keeps that act's name and genre. Others are split from
// the credit when every piece is an act in its own right somewhere here.
const usActs = new Map(us.acts.map((a, i) => [normName(a[0]), i]));
const whole = new Map();
for (const s of all) whole.set(normName(s.artist), (whole.get(normName(s.artist)) || 0) + 1);
const known = (n) => usActs.has(canon(normName(n))) || whole.has(normName(n));
const GROUPS = new Set(fixes.whole.map(normName));
const NAMES = new Map(Object.entries(fixes.names).map(([k, v]) => [normName(k), v]));
const SPLITS = new Map(Object.entries(fixes.splits).map(([k, v]) => [normName(k), v]));
const placed = (n) => { const i = usActs.get(canon(normName(n))); return i != null && us.acts[i][1] >= 0; };
// A joint credit is taken apart when one of its names is a placed act in its own right.
const autoSplit = new Map();
function breakUp(name) {
  const k = normName(name);
  if (GROUPS.has(k)) return [name];
  if (SPLITS.has(k)) return SPLITS.get(k);
  if (/ (&|and|with|\+) (the|his|her) /i.test(name)) return [name];
  const parts = name.split(/\s*,\s+|\s+(?:&|and|featuring|feat\.|with|x|or|\+|vs\.?)\s+|\//i).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || !parts.some(placed)) return [name];
  autoSplit.set(name, parts);
  return parts;
}
function split(credit) {
  const k = normName(credit);
  if (GROUPS.has(k)) return [credit];
  if (SPLITS.has(k)) return SPLITS.get(k);
  if (usActs.has(canon(k))) return [credit];
  const parts = credit.split(/\s*,\s+|\s+(?:&|and|featuring|feat\.|with|x)\s+/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1 || (whole.get(k) || 0) >= 3) return [credit];
  if (parts.length > 2 || parts.every(known)) return parts;
  return / & (the|his|her) /i.test(credit) || !known(parts[0]) ? [credit] : parts;
}
const acts = new Map();
const act = (name) => {
  const k = canon(normName(name));
  if (!acts.has(k)) { const u = usActs.get(k); acts.set(k, { k, name: NAMES.get(normName(name)) ?? (u != null ? us.acts[u][0] : name), u, n: 0, w: 0 }); }
  return acts.get(k);
};
for (const s of items) {
  if (s.us) {
    // The US side already knows who is on it. Keep its credit unless the world hit was another line-up.
    const lead = s.us.acts.slice(0, s.us.nLead).flatMap((a) => breakUp(us.acts[a][0])).map(act), rest = s.us.acts.slice(s.us.nLead).flatMap((a) => breakUp(us.acts[a][0])).map(act);
    s.actList = [...new Set([...lead, ...rest])];
    s.nLead = new Set(lead).size;
    // Double A-sides are one Hot 100 entry; here each side is its own song.
    s.dTitle = s.us.title.includes('/') && !s.title.includes('/') ? fixes.titles[s.title] ?? s.title : s.us.title;
    s.dCredit = s.us.credit;
  } else {
    s.actList = [...new Set(split(s.artistW ?? s.artist).flatMap(breakUp).map(act))];
    s.nLead = s.actList.length;
    s.dTitle = fixes.titles[s.title] ?? s.title;
    s.dCredit = s.actList.length === 1 ? s.actList[0].name : (s.artistW ?? s.artist);
  }
  s.w = Math.max(0, ...Object.values(main).flat().filter((e) => e[1] === s).map((e) => 100 / Math.sqrt(e[0])));
  for (const a of s.actList) { a.n++; a.w += s.w; }
}
writeFileSync(DIR + 'acts.json', JSON.stringify([...acts.values()].sort((a, b) => b.w - a.w).map((a) => fixes.wikidata[a.name] ?? a.name)));

// ── genre and country ────────────────────────────────────────────────────────
const wdFile = DIR + 'wikidata-acts.json';
const wd = existsSync(wdFile) ? JSON.parse(readFileSync(wdFile, 'utf8')) : {};
for (const a of acts.values()) {
  const first = Math.min(...items.filter((s) => s.actList.includes(a)).map((s) => s.y));
  // Same-named people exist: a candidate must be old enough to have had the hit.
  a.wd = (wd[fixes.wikidata[a.name] ?? a.name] || []).filter((c) => !c.start || c.start <= first + 1).sort((x, y) => (y.g.length > 0) - (x.g.length > 0) || y.links - x.links)[0];
  const own = usActs.has(a.k) ? us.acts[usActs.get(a.k)] : null;
  if (fixes.families[a.name]) [a.fam, a.src] = [FAM_INDEX[fixes.families[a.name]], SRC.CLAUDE];
  else if (own && own[1] >= 0) [a.fam, a.src] = [own[1], own[2]];
  else { const f = a.wd?.g.length ? familyOf(a.wd.g.map((g) => g.toLowerCase())) : null; [a.fam, a.src] = f ? [FAM_INDEX[f], SRC.WD_ARTIST] : [-1, SRC.NONE]; }
  a.from = a.name in fixes.countries ? fixes.countries[a.name] : (a.wd?.c.length ? a.wd.c[0] : null);
  a.from = fixes.countryNames[a.from] ?? a.from;
}
for (const s of items) {
  if (s.us && s.us.fam >= 0) [s.fam, s.src] = [s.us.fam, s.us.src];
  else { const a = s.actList.find((x) => x.fam >= 0); [s.fam, s.src] = a ? [a.fam, a.src] : [-1, SRC.NONE]; }
}

// ── emit ─────────────────────────────────────────────────────────────────────
items.sort((a, b) => a.t - b.t);
items.forEach((s, i) => { s.i = i; });
const actArr = [...acts.values()];
actArr.forEach((a, i) => { a.i = i; });
const froms = [...new Set(actArr.map((a) => a.from).filter(Boolean))].sort();
const cIdx = new Map(COUNTRIES.map((c, i) => [c.id, i]));
const month = (t) => { const y = Math.floor(t + 1e-6); return y * 12 + Math.min(11, Math.round((t - y) * 12)); };
const lists = (o) => Object.fromEntries(Object.entries(o).map(([y, rows]) => [y, rows.map(([r, s, v]) => [r, s.i, +v.toFixed(1)])]));
const usLast = usWeeks[usWeeks.length - 1];
const songs = items.map((s) => {
  // US status: [peak, "YYYY-MM"] on the Hot 100; null when it never got there; 0 when the Hot 100 didn't exist yet or the sources disagree.
  const r = s.rows.find((x) => x.c === 'us' && x.peak);
  // A run mostly before August 1958 keeps the source's peak on Billboard's earlier charts.
  const early = s.us && s.t < 1958.75 && r && r.peak < s.us.peak;
  const usv = early ? [r.peak, null, s.us.i] : s.us ? [s.us.peak, usWeeks[s.us.pw].slice(0, 7), s.us.i] : r ? [r.peak, null] : s.t < 1958.6 ? 0 : null;
  const rows = s.rows.filter((x) => x.peak != null || x.ye != null).sort((a, b) => b.pts - a.pts).map((x) => [cIdx.get(x.c), x.peak ?? 0, x.ye ?? 0, x.weeks ?? 0, month(x.t)]);
  return [s.dTitle, s.dCredit, s.actList.map((a) => a.i), s.nLead, s.fam, s.src, +s.t.toFixed(2), usv, rows, s.g ? [s.g.peak, s.g.wk, s.g.date] : 0, s.tsort?.pos ? [s.tsort.year, s.tsort.pos] : 0];
});
const clues = { songs: {}, acts: {} };
for (const s of items) if (s.us && us.clues?.songs[s.us.i]) clues.songs[s.i] = us.clues.songs[s.us.i];
for (const a of actArr) if (usActs.has(a.k) && us.clues?.acts[usActs.get(a.k)]) clues.acts[a.i] = us.clues.acts[usActs.get(a.k)];
const out = {
  v: 1, built: new Date().toISOString().slice(0, 10), usLast, fams: FAMILIES,
  countries: COUNTRIES.map((c) => [c.name, c.rev ? +Math.sqrt(c.rev).toFixed(1) : 0]), countryIds: COUNTRIES.map((c) => c.id), froms,
  info, acts: actArr.map((a) => [a.name, a.fam, a.src, a.from ? froms.indexOf(a.from) : -1]), songs,
  main: lists(main), alt: lists(alt),
  no1: no1.sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, s]) => [d, s.i]), no1x: no1x.sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, s]) => [d, s.i]),
  best: Object.entries(best).map(([y, s]) => [+y, s.i]), clues,
};
writeFileSync(here('../data/worldmusic.json'), JSON.stringify(out));

const ranked = Object.values(main).flat();
console.log(`${items.length} songs, ${actArr.length} acts, ${ranked.length} ranked rows, ${(JSON.stringify(out).length / 1e6).toFixed(2)} MB`);
console.log(`on the Hot 100: ${items.filter((s) => s.us).length}; US entry in the source but no match: ${unmatchedUS.length}; no family: ${items.filter((s) => s.fam < 0).length}; acts with a country: ${actArr.filter((a) => a.from).length}`);
console.log(`no. 1 weeks: ${no1.length} global, ${no1x.length} excl. US`);
if (process.argv.includes('--unmatched')) for (const u of unmatchedUS.sort((a, b) => a[1] - b[1])) console.log('  ', u.join(' | '));
if (process.argv.includes('--fuzzy')) for (const f of fuzzy) console.log('  ', f);
if (process.argv.includes('--peaks')) for (const s of items) { const r = s.rows.find((x) => x.c === 'us' && x.peak); if (r && s.us && Math.abs(Math.sqrt(r.peak) - Math.sqrt(s.us.peak)) > 1) console.log(`  ${s.y} ${s.title} / ${s.artist}: source ${r.peak}, matched ${s.us.peak} (${s.us.y0} ${s.us.title} / ${s.us.credit})`); }
if (process.argv.includes('--splits')) for (const [n, p] of autoSplit) console.log('  ', n, '->', p.join(' | '));
if (process.argv.includes('--nofam')) for (const a of actArr.filter((a) => a.fam < 0).sort((a, b) => b.w - a.w).slice(0, 400)) console.log(`${a.name} [${a.from ?? ''}] ${items.filter((s) => s.actList.includes(a)).slice(0, 2).map((s) => `${s.title} ${s.y}`).join('; ')}`);
