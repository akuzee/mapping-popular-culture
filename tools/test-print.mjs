// Checks data/print.json: shape, sources, known gaps and well-known facts.
//   node tools/test-print.mjs
import { readFileSync } from 'node:fs';
const D = JSON.parse(readFileSync(new URL('../data/print.json', import.meta.url), 'utf8'));
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('  ✗ ' + m); } };
const list = new Map(D.years.map((y) => [y.y, []]));
for (const [name, kind, fam, , runs] of D.mags) {
  ok(kind && runs.length, `${name}: no description or no rows`);
  ok(fam >= -1 && fam < D.fams.length, `${name}: genre ${fam}`);
  for (const [yi, rank, n, src] of runs) {
    ok(/^https:\/\//.test(D.sources[src]?.[1] || ''), `${name} ${D.years[yi]?.y}: no source link`);
    ok(n > 3e5 && n < 3e7, `${name} ${D.years[yi]?.y}: ${n} copies`);
    list.get(D.years[yi].y).push({ name, rank, n });
  }
}
for (const [y, l] of list) {
  l.sort((a, b) => a.rank - b.rank);
  ok(l.every((r, i) => r.rank === i + 1 && (!i || r.n <= l[i - 1].n)), `${y}: ranks out of order`);
  ok(new Set(l.map((r) => r.name)).size === l.length, `${y}: a title twice`);
  const info = D.years.find((v) => v.y === y);
  ok(l.length === info.n && l.length === 30 - (info.missing?.length || 0), `${y}: ${l.length} titles`);
}
// Exactly the years sources cover; a gap must not be quietly filled.
const want = [];
for (let y = 1947; y <= 2013; y++) if (y < 1973 || y > 1978) want.push(y);
want.push(2016, 2023, 2025);
ok(JSON.stringify([...list.keys()]) === JSON.stringify(want), 'years are not the expected ones');

const at = (y, name) => list.get(y).find((r) => r.name === name);
const near = (y, name, m) => ok(Math.abs((at(y, name)?.n || 0) / 1e6 - m) < 0.35, `${name} ${y}: ${at(y, name)?.n}, expected about ${m}M`);
near(1969, 'Life', 8.5); near(1971, 'Reader\'s Digest', 18); near(1972, 'Playboy', 7); near(2009, 'Better Homes & Gardens', 7.6);
for (const y of [1950, 1960, 1970, 1984]) ok(at(y, 'Reader\'s Digest').rank === 1, `Reader's Digest not first in ${y}`);
ok(at(1980, 'TV Guide').rank === 1, 'TV Guide not first in 1980');
for (const y of [1990, 2007, 2013, 2025]) ok(/^AARP/.test(list.get(y)[0].name), `AARP not first in ${y}`);
ok(!at(1957, 'Collier\'s'), 'Collier\'s closed in January 1957');
ok(!at(1972, 'Look'), 'Look closed in October 1971');
ok(![...list].some(([y]) => y < 1953 && at(y, 'TV Guide')), 'TV Guide listed before it went national in 1953');
ok(![...list].some(([y]) => y < 1974 && at(y, 'People')), 'People listed before 1974');
console.log(bad ? `${bad} problems` : `print: ${list.size} years, ${D.mags.length} magazines, ${[...list.values()].reduce((t, l) => t + l.length, 0)} rows, all checks pass`);
process.exit(bad ? 1 : 0);
