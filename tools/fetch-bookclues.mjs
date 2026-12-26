// How often each book and author comes up in the J! Archive's 544k Jeopardy! clues, the same
// measure fetch-clues.mjs takes for the other media → tools/cache/books/clue-counts.json.
//   node tools/fetch-bookclues.mjs   (after a first build of either books domain)
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';
import { titleKey, surname, fold } from './books/sources.mjs';

const DIR = new URL('./cache/books/', import.meta.url).pathname;
const FILE = [new URL('./cache/jeopardy/clues.tsv', import.meta.url).pathname, DIR + 'clues.tsv'].find((f) => existsSync(f)) || DIR + 'clues.tsv';
if (!existsSync(FILE)) {
  const res = await fetch('https://raw.githubusercontent.com/jwolle1/jeopardy_clue_dataset/main/combined_season1-42.tsv');
  if (!res.ok) throw new Error('clues: ' + res.status);
  writeFileSync(FILE, Buffer.from(await res.arrayBuffer()));
}
const lists = ['list-us.json', 'list-world.json'].filter((f) => existsSync(DIR + f)).map((f) => JSON.parse(readFileSync(DIR + f, 'utf8')));
const plain = (s) => ` ${fold(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
const byTitle = new Map(), byName = new Map();
for (const b of lists.flatMap((l) => l.books)) {
  const k = titleKey(b.title);
  if (k.length < 2) continue;
  if (!byTitle.has(k)) byTitle.set(k, new Map());
  byTitle.get(k).set(b.authors.map(surname).join('+'), { id: `${k}|${surname(b.authors[0] || '')}`, sur: b.authors.map(surname).filter(Boolean) });
}
for (const a of lists.flatMap((l) => l.authors)) byName.set(plain(a.name.replace(/ \(novelist\)$/, '')).trim(), a.name);
const LIT = /\b(novels?|books?|authors?|writers?|wrote|written|best-?sellers?|fiction|literature|literary|poems?|poets?|memoirs?|autobiography|thriller|mystery|title character|pulitzer|page-turners?|trilogy|sequel)\b/i;
const books = {}, authors = {};
const rl = readline.createInterface({ input: createReadStream(FILE) });
for await (const line of rl) {
  const [, , , category, comments, clue, response] = line.split('\t');
  if (!clue || category === 'category') continue;
  const ctx = `${category} ${comments} ${clue}`, lit = LIT.test(ctx);
  const resp = (response || '').replace(/<[^>]+>|\\/g, '').replace(/^"|"$/g, '');
  const forms = new Set([resp, resp.replace(/\([^)]*\)/g, ' '), resp.replace(/[()]/g, ''), ...resp.split(/ or |\//)]);
  const words = plain(`${ctx} ${resp}`);
  const hit = new Set();
  for (const t of [...[...clue.matchAll(/"([^"]{2,80})"/g)].map((m) => m[1]), ...forms]) for (const b of (byTitle.get(titleKey(t)) || new Map()).values()) if (b.sur.some((s) => words.includes(` ${s} `)) && lit) hit.add(b.id);
  for (const id of hit) books[id] = (books[id] || 0) + 1;
  if (lit) for (const n of new Set([...forms].map((f) => byName.get(plain(f).trim())).filter(Boolean))) authors[n] = (authors[n] || 0) + 1;
}
writeFileSync(DIR + 'clue-counts.json', JSON.stringify({ books, authors }));
for (const [k, o] of Object.entries({ books, authors })) console.log(k, Object.keys(o).length, Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 15).map((x) => x.join(' ')).join('; '));
