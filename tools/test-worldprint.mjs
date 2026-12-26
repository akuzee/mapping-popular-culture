// Checks data/worldprint.json: shape, sources and well-known facts.
//   node tools/test-worldprint.mjs
import { readFileSync } from 'node:fs';
const D = JSON.parse(readFileSync(new URL('../data/worldprint.json', import.meta.url), 'utf8'));
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('  ✗ ' + m); } };
const list = new Map(D.years.map((y) => [y.y, []]));
for (const [name, country, fam, , runs] of D.mags) {
  ok(country && D.fams[fam], `${name}: no country`);
  for (const [yi, rank, n, src] of runs) {
    ok(/^https?:\/\/\S+$/.test(D.sources[src]?.[1] || '') && !/REV/.test(D.sources[src][1]), `${name}: bad source link`);
    ok(n > 5e5 && n < 1.5e7, `${name} ${D.years[yi].y}: ${n} copies`);
    list.get(D.years[yi].y).push({ name, country, rank, n });
  }
}
for (const [y, l] of list) {
  l.sort((a, b) => a.rank - b.rank);
  ok(l.every((r, i) => r.rank === i + 1 && (!i || r.n <= l[i - 1].n)), `${y}: ranks out of order`);
}
const depth = Object.fromEntries([...list].map(([y, l]) => [y, l.length]));
ok(JSON.stringify(depth) === JSON.stringify({ 2003: 50, 2005: 50, 2008: 50, 2014: 50, 2016: 20, 2025: 13 }), `list depths ${JSON.stringify(depth)}`);
for (const [y, l] of list) ok(l[0].name === 'Yomiuri Shimbun' && l[1].name === 'Asahi Shimbun', `${y}: Yomiuri and Asahi should lead`);
const home = new Map(D.mags.map((m) => [m[0], m[1]]));
for (const [p, c] of [['Bild', 'Germany'], ['The Sun', 'United Kingdom'], ['USA Today', 'United States'], ['Dainik Jagran', 'India'], ['People\'s Daily', 'China'], ['Chosun Ilbo', 'South Korea']]) ok(home.get(p) === c, `${p}: ${home.get(p)}`);
const count = (y, c) => list.get(y).filter((r) => r.country === c).length;
ok(count(2014, 'India') > count(2003, 'India') && count(2014, 'Japan') < count(2003, 'Japan'), 'India should rise and Japan fall between 2003 and 2014');
console.log(bad ? `${bad} problems` : `worldprint: ${list.size} lists, ${D.mags.length} papers, all checks pass`);
process.exit(bad ? 1 : 0);
