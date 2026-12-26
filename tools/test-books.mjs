// Checks data/books.json against well-known facts, coverage, and a second transcription.
//   node tools/test-books.mjs
import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync(new URL('../data/books.json', import.meta.url), 'utf8'));
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('  ✗', m); } };
const B = d.books.map(([title, authors, nonfiction, fam, src, annual, segs, n1, pulitzer, published]) => ({ title, by: authors.map((a) => d.authors[a]).join(', '), nonfiction, fam, src, annual, segs, n1, pulitzer, published }));
const list = (y, nf) => B.flatMap((b) => (b.nonfiction === nf ? b.annual.filter((a) => a[0] === y).map((a) => ({ b, rank: a[1], weeks: a[2] })) : [])).sort((a, b) => a.rank - b.rank);
const at = (y, r, nf = 0) => list(y, nf).filter((e) => e.rank === r).map((e) => e.b);

// The year's bestselling novel, as anyone can look up.
for (const [y, t, by] of [
  [1900, 'To Have and to Hold', 'Mary Johnston'], [1902, 'The Virginian', 'Owen Wister'], [1919, 'The Four Horsemen of the Apocalypse', 'Vicente Blasco Ibáñez'], [1921, 'Main Street', 'Sinclair Lewis'],
  [1929, 'All Quiet on the Western Front', 'Erich Maria Remarque'], [1931, 'The Good Earth', 'Pearl S. Buck'], [1936, 'Gone with the Wind', 'Margaret Mitchell'], [1937, 'Gone with the Wind', 'Margaret Mitchell'],
  [1938, 'The Yearling', 'Marjorie Kinnan Rawlings'], [1939, 'The Grapes of Wrath', 'John Steinbeck'], [1951, 'From Here to Eternity', 'James Jones'], [1956, "Don't Go Near the Water", 'William Brinkley'], [1958, 'Doctor Zhivago', 'Boris Pasternak'],
  [1970, 'Love Story', 'Erich Segal'], [1972, 'Jonathan Livingston Seagull', 'Richard Bach'], [1977, 'The Silmarillion', 'J. R. R. Tolkien'], [1993, 'The Bridges of Madison County', 'Robert James Waller'],
  [2003, 'The Da Vinci Code', 'Dan Brown'], [2015, 'Go Set a Watchman', 'Harper Lee'],
]) ok(at(y, 1)[0]?.title === t && at(y, 1)[0]?.by.includes(by), `fiction #1 of ${y}: expected ${t}, got ${at(y, 1)[0]?.title} (${at(y, 1)[0]?.by})`);
for (const [y, t] of [[1955, 'Gift from the Sea'], [1968, 'Better Homes and Gardens New Cook Book'], [1995, 'Men Are from Mars, Women Are from Venus'], [1998, 'The 9 Steps to Financial Freedom']])
  ok(at(y, 1, 1)[0]?.title === t, `nonfiction #1 of ${y}: expected ${t}, got ${at(y, 1, 1)[0]?.title}`);
ok(list(1937, 1).some((e) => e.b.title === 'How to Win Friends and Influence People'), 'How to Win Friends and Influence People is on the 1937 list');
ok(list(1922, 0).some((e) => e.b.title === 'Babbitt' && e.rank === 10), 'Babbitt shares tenth place in 1922');

// Coverage.
for (let y = 1900; y <= 2025; y++) {
  const l = list(y, 0);
  ok(y < 2004 || (y > 2004 && y < 2012) ? l.length === (y === 1922 ? 11 : 10) : l.length >= 5, `fiction ${y} has ${l.length} rows`);
  ok(new Set(l.map((e) => e.b)).size === l.length, `fiction ${y} lists a book twice`);
  const f = list(y, 1);
  ok(y < 1912 || (y > 1913 && y < 1917) ? f.length === 0 : f.length >= (y > 1916 && y < 1922 ? 5 : 8), `nonfiction ${y} has ${f.length} rows`);
  for (const e of f) ok((y >= d.nonfictionByWeeksFrom) === (e.weeks > 0), `nonfiction ${y} "${e.b.title}" uses the wrong measure`);
}
// Weekly record.
const ones = new Map();
for (const b of B) for (const [w0, ...r] of b.segs) r.forEach((x, k) => { if (x === 1) (ones.get(w0 + k) || ones.set(w0 + k, []).get(w0 + k)).push(b); });
ok([...ones.values()].every((l) => l.length === 1), 'two books share a No. 1 week');
ok(ones.size / d.weeks.length > 0.99, `No. 1 known in ${ones.size} of ${d.weeks.length} weeks`);
ok(d.weeks.every((w, i) => !i || w > d.weeks[i - 1]), 'weeks out of order');
ok(d.weeks[0].startsWith('1931-10') && d.weeks.at(-1) >= '2026-06', `weeks run ${d.weeks[0]} to ${d.weeks.at(-1)}`);
const top = (t) => [...ones].filter(([w, [b]]) => b.title === t && d.weeks[w] <= d.lastHardcoverWeek).length;
ok(top('The Da Vinci Code') === 59, `The Da Vinci Code led for ${top('The Da Vinci Code')} weeks`);
ok(top('Hawaii') === 49, `Hawaii led for ${top('Hawaii')} weeks`);
// Prizes, genres, tidy text.
for (const [t, y] of [['Gone with the Wind', 1937], ['The Grapes of Wrath', 1940], ['To Kill a Mockingbird', 1961], ['The Goldfinch', 2014], ['All the Light We Cannot See', 2015]]) ok(B.find((b) => b.title === t)?.pulitzer === y, `${t} won the Pulitzer in ${y}`);
ok(B.every((b) => !b.pulitzer || !b.nonfiction), 'a nonfiction book holds the fiction prize');
ok(B.every((b) => b.fam >= -1 && b.fam < d.fams.length && (b.fam < 0) === (b.src === 0)), 'a genre without a source, or a source without a genre');
const annual = B.filter((b) => b.annual.length), named = annual.filter((b) => b.fam >= 0).length;
ok(named / annual.length > 0.97, `only ${named} of ${annual.length} annual books have a genre`);
for (const [t, f] of [['Carrie', 'fantasy'], ['The Firm', 'crime'], ['It', 'fantasy'], ['The Da Vinci Code', 'crime'], ['Hawaii', 'historical'], ['Fifty Shades of Grey', 'romance']]) { const b = B.find((x) => x.title === t); if (b) ok(d.fams[b.fam]?.id === f, `${t} is filed under ${d.fams[b.fam]?.id}`); }
const NF = new Set(['true', 'useful', 'other', 'young']);
for (const b of B) if (b.fam >= 0) ok(b.nonfiction ? NF.has(d.fams[b.fam].id) : !['true', 'useful'].includes(d.fams[b.fam].id), `${b.title}: ${b.nonfiction ? 'nonfiction' : 'fiction'} filed under ${d.fams[b.fam].id}`);
ok(B.every((b) => b.title && !/&\w+;|\[\d|\s{2}|�/.test(b.title + b.by)), 'markup left in a title or name: ' + B.filter((b) => !b.title || /&\w+;|\[\d|\s{2}|�/.test(b.title + b.by)).map((b) => b.title + '/' + b.by).slice(0, 5));
console.log(`books: ${B.length} books, ${n - bad} of ${n} checks passed`);
process.exit(bad ? 1 : 0);
