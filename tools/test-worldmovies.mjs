// Checks data/worldmovies.json: how grosses and dates are read, every year present,
// known hits where they belong, and agreement with Wikipedia's own yearly top tens.
//   node tools/test-worldmovies.mjs
import { existsSync, readFileSync } from 'node:fs';
import { amounts, gross, names, released } from './lib/worldmovies-parse.mjs';
import { tables } from './lib/wiki.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL', msg); } };

// ── reading Wikipedia's infoboxes ────────────────────────────────────────────
const fx = { INR: { 2010: 45 }, JPY: { 2010: 90 }, CNY: { 2010: 6.75 } };
for (const [src, usd, how, country] of [
  ['$473.3 million', 473.3e6, 'usd'], ['$1.058&nbsp;billion', 1.058e9, 'usd'], ['{{USD|396 million}}{{Efn|name=x}}', 396e6, 'usd'], ['[[USD|US$]]2.270 billion<ref>$5 million</ref>', 2.27e9, 'usd'],
  ['{{ubl|$100 million (US)|$300 million (worldwide)}}', 300e6, 'world'], ['{{plainlist|\n* $50 million (US/Canada)\n* $80 million (international)}}', 130e6, 'world'],
  ['$141.6 million (North America)', 141.6e6, 'domestic'], ['{{INR|450 crore}}', 100e6, 'fx'], ['{{INR}}45 crore', 10e6, 'fx'], ['3.6 crore ({{US$|44 million|long=no}})', 44e6, 'usd'],
  ['¥9 billion', 100e6, 'fx', 'Japan'], ['¥675 million', 100e6, 'fx', 'China'], ['US$1,234,567', 1234567, 'usd'],
]) { const g = gross(src, 2010, country || 'India', fx); check(g && Math.abs(g.usd / usd - 1) < 0.001 && g.how === how, `gross ${src} → ${JSON.stringify(g)}`); }
check(gross('12 million tickets', 2010, '', fx) === null, 'tickets are not money');
check(released('{{Film date|1997|11|01|[[Tokyo International Film Festival|Tokyo]]|1997|12|19|United States}}').m === 12, 'festival dates are skipped');
check(names('{{Plainlist|\n* [[Roy Scheider]]\n* [[Robert Shaw (actor)|Robert Shaw]]\n}}').join() === 'Roy Scheider,Robert Shaw', 'names from a list');

// ── the data ─────────────────────────────────────────────────────────────────
const D = JSON.parse(readFileSync(here('../data/worldmovies.json'), 'utf8'));
const F = D.films.map((f) => ({ title: f[0], year: f[1], rank: f[2], v: f[3] * 1e4, fam: f[5], imdb: f[7], countries: f[15], langs: f[16], us: f[17] && { rank: f[17][1], v: f[17][2] * 1e4 }, page: f[20] || f[0], people: [...f[11], ...f[12]].map((i) => D.people[i]) }));
const years = [...new Set(F.map((f) => f.year))].sort((a, b) => a - b);
const last = years[years.length - 1];
for (let y = 1988; y <= last; y++) {
  const l = F.filter((f) => f.year === y);
  check(l.length >= (y === last ? 40 : y < 1995 ? 50 : 80), `${y} has only ${l.length} films`);
  check(l.every((f, i) => f.rank === i + 1 && (!i || f.v <= l[i - 1].v)), `${y} is out of order`);
}
const at = (t, y) => F.find((f) => f.title === t && f.year === y);
for (const [y, t] of [[1988, 'Rain Man'], [1990, 'Ghost'], [1993, 'Jurassic Park'], [1997, 'Titanic'], [2003, 'The Lord of the Rings: The Return of the King'], [2009, 'Avatar'], [2012, 'The Avengers'], [2015, 'Star Wars: The Force Awakens'], [2019, 'Avengers: Endgame'], [2023, 'Barbie'], [2025, 'Ne Zha 2']]) check(at(t, y)?.rank === 1, `${t} is #${at(t, y)?.rank} of ${y}`);
for (const [y, t, max, country] of [[1997, 'Princess Mononoke', 30, 'Japan'], [2001, 'Spirited Away', 15, 'Japan'], [2016, 'The Mermaid', 15, 'China'], [2017, 'Wolf Warrior 2', 10, 'China'], [2016, 'Dangal', 40, 'India'], [2019, 'Parasite', 50, 'South Korea'], [2021, 'The Battle at Lake Changjin', 5, 'China'], [2023, 'Jawan', 50, 'India']]) {
  const f = at(t, y);
  check(f && f.rank <= max && f.countries.includes(country), `${t}: #${f?.rank} of ${y}, ${f?.countries}`);
}
check(amounts('€19,5 million')[0].v === 19.5e6, 'decimal comma');
check(F.every((f) => new Set(F.filter((g) => g.imdb && g.imdb === f.imdb)).size <= 1), 'a film is listed twice');
check(!F.some((f) => f.year < 2010 && f.people.includes('Tom Holland')), 'the actor Tom Holland is credited before his first film');
const above = F.filter((f) => f.us && f.us.v > f.v * 1.05);
check(above.length < F.length * 0.02, `${above.length} films earned more in the US than worldwide: ${above.slice(0, 8).map((f) => f.title).join(', ')}`);
const bare = F.filter((f) => f.fam < 0 && f.rank <= 40);
check(!bare.length, `no genre in a top 40: ${bare.map((f) => f.title).join(', ')}`);

let agree = 0, of = 0;
for (let y = 1988; y < last; y++) {
  const file = here(`./cache/wiki/${y}_in_film.html`);
  if (!existsSync(file)) continue;
  const t = tables(readFileSync(file, 'utf8').replace(/href="(?:https?:)?\/\/en\.wikipedia\.org\/wiki\//g, 'href="/wiki/')).find((t) => /worldwide gross/i.test(t.rows[0].join(' ')));
  if (!t) continue;
  const c = t.rows[0].findIndex((x) => /title/i.test(x)), top = F.filter((f) => f.year === y && f.rank <= 12).map((f) => f.page.toLowerCase());
  const names = F.filter((f) => f.year === y && f.rank <= 12).map((f) => f.title.toLowerCase());
  t.rows.slice(1).forEach((r, i) => { of++; const l = decodeURIComponent(t.links[i + 1][c] || '').replace(/&amp;/g, '&').replace(/_/g, ' ').toLowerCase(); if (top.includes(l) || names.includes(r[c].toLowerCase())) agree++; else console.log(`  ${y}: ${r[c]} is not in our top 12`); });
}
if (of) check(agree / of >= 0.96, `only ${agree} of ${of} films in Wikipedia's yearly top tens are in ours`);
console.log(`${F.length} films, ${years[0]}–${last}; ${agree}/${of} of Wikipedia's yearly top tens in our top 12; ${F.filter((f) => !f.us).length} not in the US data; ${F.filter((f) => f.langs.length && f.langs[0] !== 'English').length} not in English`);
process.exit(fail ? 1 : 0);
