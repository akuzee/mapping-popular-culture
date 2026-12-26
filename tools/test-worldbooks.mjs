// Checks data/worldbooks.json: coverage of the five countries, and facts anyone can look up.
//   node tools/test-worldbooks.mjs
import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync(new URL('../data/worldbooks.json', import.meta.url), 'utf8'));
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('  ✗', m); } };
const B = d.books.map(([title, authors, fam, src, nat, years, per, all]) => ({ title, by: authors.map((a) => d.authors[a]), fam, src, nat, years, per, all }));
const find = (t) => B.find((b) => b.title === t);
ok(d.countries.join() === 'France,Germany,Italy,Spain,United States', 'the five countries');
const ys = Object.keys(d.months).map(Number);
ok(ys.length === 10 && ys[0] === 2013 && ys[9] === 2022, 'ten years, 2013 to 2022');
for (const y of ys) {
  const l = B.flatMap((b) => b.years.filter((r) => r[0] === y).map((r) => ({ b, r }))).sort((a, b) => a.r[1] - b.r[1]);
  ok(l.length === 30 && l.every((e, i) => e.r[1] === i + 1), `${y} has ${l.length} rows`);
  ok(l.every((e, i) => !i || e.r[2] <= l[i - 1].r[2]), `${y} is not in points order`);
  for (let c = 0; c < 5; c++) {
    ok(d.months[y][c] >= (y === 2013 ? 6 : 10), `${y} ${d.countries[c]}: ${d.months[y][c]} months`);
    ok(l.some((e) => e.r[3].includes(c)), `${y}: nothing from ${d.countries[c]}`);
  }
  // Nothing can beat a No. 1 in every country every month.
  ok(l[0].r[2] <= 100 * d.months[y].reduce((a, b) => a + b, 0), `${y} points are impossible`);
}
for (const [t, y, max] of [['Inferno', 2013, 3], ['The Girl on the Train', 2015, 3], ['Origin', 2017, 5], ['Harry Potter and the Cursed Child', 2016, 3], ['Lessons in Chemistry', 2022, 5]]) { const r = find(t)?.years.find((x) => x[0] === y); ok(r && r[1] <= max, `${t} should be near the top of ${y}: ${r}`); }
ok(find('My Brilliant Friend')?.per.some((p) => d.countries[p[0]] === 'Italy'), 'My Brilliant Friend charted in Italy');
ok(find('Homeland')?.per.every((p) => p[1] >= 1 && p[1] <= 10), 'ranks stay within a top 10');
const all = B.filter((b) => b.all);
ok(all.length >= 150, `${all.length} all-time books`);
ok(all.every((b) => b.all[1] >= 10 && b.all[1] <= 250), 'claimed copies out of range');
for (const [t, y, lo] of [['The Little Prince', 1943, 100], ['A Tale of Two Cities', 1859, 100], ['And Then There Were None', 1939, 80], ['The Hobbit', 1937, 80], ['The Da Vinci Code', 2003, 60]]) ok(find(t)?.all?.[0] === y && find(t).all[1] >= lo, `${t}: ${find(t)?.all}`);
ok(B.every((b) => (b.fam < 0) === (b.src === 0)), 'a genre without a source, or a source without a genre');
for (const [t, f] of [['Dune', 'fantasy'], ['The Little Prince', 'young'], ['Sapiens: A Brief History of Humankind', 'true'], ['The Hobbit', 'fantasy'], ['The Godfather', 'crime']]) ok(d.fams[find(t)?.fam]?.id === f, `${t} is filed under ${d.fams[find(t)?.fam]?.id}`);
ok(B.every((b) => b.title && b.by.length && !/&\w+;|\[\d|,$|�/.test(b.title)), 'untidy title: ' + B.filter((b) => !b.title || !b.by.length || /&\w+;|\[\d|,$|�/.test(b.title)).map((b) => b.title));
console.log(`worldbooks: ${B.length} books, ${n - bad} of ${n} checks passed`);
process.exit(bad ? 1 : 0);
