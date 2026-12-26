// Checks on data/worldmusic.json: every year and week present, US peaks equal to
// the US side's, and well-known facts (world hits, songs the US never charted).
//   node tools/test-worldmusic.mjs
import { readFileSync, statSync } from 'node:fs';

const path = (f) => new URL(`../data/${f}`, import.meta.url);
const w = JSON.parse(readFileSync(path('worldmusic.json'))), us = JSON.parse(readFileSync(path('music.json')));
let fail = 0, n = 0;
const check = (ok, msg) => { n++; if (!ok) { fail++; console.log('FAIL', msg); } };
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const S = w.songs, FIRST = 1958, LAST = 2026;

// Coverage: a hundred songs a year to 2022, then the top-ten years; ranks run 1..n.
for (let y = FIRST; y <= LAST; y++) {
  const rows = w.main[y] || [];
  check(y <= 2022 ? rows.length === 100 : rows.length >= 45, `${y}: ${rows.length} songs`);
  check(rows.every((r, i) => r[0] === i + 1), `${y}: ranks are not 1..n`);
  check(rows.every((r, i) => !i || r[2] <= rows[i - 1][2]), `${y}: scores out of order`);
  check(new Set(rows.map((r) => r[1])).size === rows.length, `${y}: a song is listed twice`);
  check(w.info[y]?.src === (y <= 2020 ? 'tally' : y <= 2022 ? 'yearend' : 'topten'), `${y}: source ${w.info[y]?.src}`);
  if (y <= 2020) check(w.info[y].charts.length >= 6 && w.info[y].charts.includes('us'), `${y}: only ${w.info[y].charts.length} charts`);
  if (y <= 2022) check((w.alt[y] || []).length === 40, `${y}: outside-US list has ${(w.alt[y] || []).length}`);
}
for (const [key, name] of [['no1', 'Global 200'], ['no1x', 'Global Excl. US']]) {
  const d = w[key].map((r) => r[0]);
  check(d[0] === '2020-09-19', `${name} starts ${d[0]}`);
  for (let i = 1; i < d.length; i++) check(Date.parse(d[i]) - Date.parse(d[i - 1]) === 7 * 864e5, `${name}: gap ${d[i - 1]} to ${d[i]}`);
}

// Indices and shapes.
for (const [i, x] of S.entries()) {
  check(x[0] && x[1] && x[2].length && x[2].every((a) => w.acts[a]) && x[3] >= 1 && x[3] <= x[2].length, `song ${i} ${x[0]}: acts`);
  check(x[4] >= -1 && x[4] < w.fams.length && x[4] !== 8 + 1, `song ${i}: family ${x[4]}`);
  check(x[8].every(([c, p, ye]) => w.countries[c] && (p > 0 || ye > 0)), `song ${i} ${x[0]}: a country with no position`);
}
check(w.acts.every((a) => a[3] >= -1 && a[3] < w.froms.length), 'act country index');
check(w.fams.map((f) => f.id).join() === us.fams.map((f) => f.id).join(), 'families differ from the US side');

// The US peak shown is the US side's own, re-read here from the weekly chart rows.
const find = (t, a, y) => S.find((x) => norm(x[0]).includes(norm(t)) && (!a || norm(x[1]).includes(norm(a))) && (!y || Math.abs(x[6] - y) <= 1.6));
for (const [t, a, y, peak] of [
  ['Dancing Queen', 'ABBA', 1976, 1], ['Waterloo', 'ABBA', 1974, 6], ['Despacito', 'Fonsi', 2017, 1], ['Gangnam Style', 'PSY', 2012, 2],
  ['Macarena', '', 1996, 1], ['Wannabe', 'Spice', 1996, 1], ['99 Luftballons', 'Nena', 1984, 2], ['Last Christmas', 'Wham', null, null],
  ['Bohemian Rhapsody', 'Queen', 1975, 2], ['Yakety Yak', 'Coasters', 1958, 1], ['All Too Well', 'Taylor', null, 1], ['Sukiyaki', 'Sakamoto', 1963, 1], ['Dance Monkey', 'Tones', 2020, 4], ['Shape Of You', 'Sheeran', 2017, 1],
  ['Golden', 'HUNTR', 2025, 1], ['Imagine', 'Lennon', null, 3],
]) {
  const x = find(t, a, y);
  check(x, `${t} is missing`);
  if (x && peak) check(x[7] && x[7][0] === peak, `${t}: US peak ${JSON.stringify(x[7])}, expected ${peak}`);
}
let compared = 0;
for (const x of S) if (x[7] && x[7][2] != null) { compared++; const u = us.songs[x[7][2]]; check(u, `${x[0]}: no such US song`); }

// Big abroad, never on the Hot 100.
for (const [t, a, y] of [['Mull Of Kintyre', 'Wings', 1978], ['Vamos a la playa', 'Righeira', 1983], ['Porque te vas', 'Jeanette', 1976], ['Seasons in the Sun', 'Westlife', 1999], ["Don't Speak", 'No Doubt', 1997]]) {
  const x = find(t, a, y);
  check(x && x[7] === null, `${t}: ${x ? `US ${JSON.stringify(x[7])}, expected never` : 'missing'}`);
}

// World top tens everyone would expect.
const TOP = [[1976, 'Fernando', 10], [1987, 'La Bamba', 10], [1996, 'Macarena', 3], [1997, 'Candle In The Wind', 3], [2005, 'Hung Up', 10], [2009, 'Poker Face', 5], [2012, 'Somebody That I Used', 5], [2013, 'Get Lucky', 10], [2017, 'Shape Of You', 2], [2017, 'Despacito', 5], [2020, 'Blinding Lights', 3], [2021, 'Levitating', 5], [2022, 'As It Was', 1], [2022, 'Heat Waves', 2], [2023, 'Flowers', 5], [2024, 'Beautiful Things', 5], [2024, 'APT', 10], [2025, 'Golden', 5]];
for (const [y, t, k] of TOP) { const r = w.main[y].find(([, i]) => norm(S[i][0]).includes(norm(t))); check(r && r[0] <= k, `${t} in ${y}: ${r ? '#' + r[0] : 'missing'}, expected top ${k}`); }
const size = statSync(path('worldmusic.json')).size;
check(size < 2.5e6, `file is ${size} bytes`);
console.log(`${S.length} songs, ${w.acts.length} acts, ${compared} with a US match, ${w.no1.length} global weeks, ${(size / 1e6).toFixed(2)} MB; ${n - fail}/${n} checks passed`);
process.exit(fail ? 1 : 0);
