// Checks data/worldtv.json: every week present since the first, totals that agree
// with Netflix's own file, and well-known hits where they should be.
//   node tools/test-worldtv.mjs
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const here = (p) => new URL(p, import.meta.url).pathname;
const raw = JSON.parse(readFileSync(here('../data/worldtv.json'), 'utf8'));
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL', msg); } };

const W = raw.weeks;
check(W[0] === '2021-07-04', `first week is ${W[0]}`);
for (let i = 1; i < W.length; i++) check(Date.parse(W[i]) - Date.parse(W[i - 1]) === 7 * 864e5, `gap between ${W[i - 1]} and ${W[i]}`);
const perWeek = W.map(() => [0, 0]);
for (const s of raw.shows) for (const [w] of s[11]) perWeek[w][s[1]]++;
perWeek.forEach(([xx, en], i) => check(xx >= 5 && xx <= 10 && en >= 5 && en <= 10, `${W[i]}: ${en} English, ${xx} other series`));

globalThis.document = { addEventListener() {}, querySelectorAll: () => [] };
for (const f of ['core', 'questions', 'worldtv']) vm.runInThisContext(readFileSync(here(`../js/${f}.js`), 'utf8'));
const D = globalThis.HA.domains.worldtv.build(raw);
const rank = (t, y) => D.byPeriod.get(y).find((e) => e.it.title === t)?.rank;
const by = (t) => D.items.find((x) => x.title === t);
check(rank('Squid Game', 2021) === 1, `Squid Game is #${rank('Squid Game', 2021)} of 2021`);
check(rank('Stranger Things', 2022) === 1, `Stranger Things is #${rank('Stranger Things', 2022)} of 2022`);
check(rank('Wednesday', 2022) <= 5, `Wednesday is #${rank('Wednesday', 2022)} of 2022`);
check(rank('Bridgerton', 2024) <= 3, `Bridgerton is #${rank('Bridgerton', 2024)} of 2024`);
for (const [t, c, lang] of [['Squid Game', 'South Korea', 'Korean'], ['Money Heist', 'Spain', 'Spanish'], ['Lupin', 'France', 'French'], ['Café con aroma de mujer', 'Colombia', 'Spanish'], ['Bridgerton', 'United States', 'English']]) {
  const x = by(t);
  check(x?.countries.includes(c) && x.lang === lang, `${t}: ${x?.countries} / ${x?.lang}`);
}
check(D.items.every((x) => x.english || x.lang !== 'English'), 'a non-English series is marked English');
const top = D.periods.flatMap((y) => D.byPeriod.get(y).slice(0, 40)), bare = [...new Set(top.filter((e) => e.it.fam < 0).map((e) => e.it.title))];
check(bare.length === 0, `no genre in a yearly top 40: ${bare.join(', ')}`);
if (existsSync(here('./cache/worldtv/all-weeks-global.tsv'))) {
  let t = 0;
  for (const l of readFileSync(here('./cache/worldtv/all-weeks-global.tsv'), 'utf8').split('\n').slice(1)) { const c = l.split('\t'); if (c[1]?.startsWith('TV')) t += +c[5]; }
  const got = D.items.reduce((a, x) => a + x.total, 0);
  check(Math.abs(got / t - 1) < 0.001, `hours add up to ${got}, source has ${t}`);
}
console.log(`${W.length} weeks, ${D.items.length} series, ${D.items.filter((x) => x.fam < 0).length} without a genre, ${D.items.filter((x) => !x.countries.length).length} without a country`);
process.exit(fail ? 1 : 0);
