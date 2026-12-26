// Downloads everything the books domains (US and World) are built from, into
// tools/cache/books/ (gitignored). Every page is cached; delete one to refetch it.
//   node tools/fetch-books.mjs
//
//   Wikipedia         Publishers Weekly annual fiction lists, 1900 on (one page a decade);
//                     The New York Times weekly number ones, 1931 on (one page a year);
//                     Pulitzer Prize for Fiction; List of best-selling books. CC BY-SA 4.0.
//   Cader Books       Publishers Weekly annual fiction and nonfiction, 1900–1998. The site
//                     is gone, so this is the Internet Archive's copy.
//   Literary Hub      Publishers Weekly annual nonfiction, 1918–2017.
//   Post45            New York Times hardcover fiction list, every week 1931–2020 (Jordan
//                     Pruett), and International Bestsellers 2013–2022. Both CC BY 4.0.
// publishersweekly.com itself asks automated clients to stay out, so it is never fetched.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const DIR = new URL('./cache/books/', import.meta.url).pathname;
const UA = 'Mozilla/5.0 (compatible; chart-data-fetch)';
mkdirSync(DIR + 'wiki', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, file, delay) {
  if (existsSync(DIR + file)) return;
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(delay * 2 ** attempt);
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch { continue; } // archive.org drops connections now and then
    if (res.status === 404) { console.log('404', url); return; }
    if (!res.ok) continue;
    writeFileSync(DIR + file, Buffer.from(await res.arrayBuffer()));
    console.log('ok', file);
    return;
  }
  throw new Error(`gave up on ${url}`);
}
const wiki = (title, file) => get(`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, `wiki/${file}.html`, 1000);

const thisYear = new Date().getFullYear();
for (let d = 1900; d <= thisYear; d += 10) await wiki(`Publishers Weekly list of bestselling novels in the United States in the ${d}s`, `pw-${d}`);
for (let y = 1931; y <= thisYear; y++) await wiki(`List of The New York Times number-one books of ${y}`, `nyt-${y}`);
await wiki('Pulitzer Prize for Fiction', 'pulitzer');
await wiki('List of best-selling books', 'best-selling');

const POST45 = 'https://raw.githubusercontent.com/Post45-Data-Collective/data/refs/heads/main/';
await get(POST45 + 'nyt_hardcover_fiction_bestsellers/nyt_hardcover_fiction_bestsellers-lists.csv', 'nyt_lists.csv', 200);
await get(POST45 + 'international_bestsellers/international_bestsellers.csv', 'international_bestsellers.csv', 200);
await get('https://lithub.com/here-are-the-biggest-nonfiction-bestsellers-of-the-last-100-years/?single=true', 'lithub-nonfiction.html', 10000);
for (let d = 0; d <= 90; d += 10) await get(`https://web.archive.org/web/2010id_/http://www.caderbooks.com/best${String(d).padStart(2, '0')}.html`, `cader-${1900 + d}.html`, 4000);
console.log('done');
