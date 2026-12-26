// Downloads what tools/build-print.mjs reads, into tools/cache/print. Files
// already there are kept. The page scans behind tools/print/transcribed.json
// were read by hand; that file links to each one.
//   node tools/fetch-print.mjs
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const here = (p) => new URL(p, import.meta.url).pathname;
const CACHE = here('cache/print/');
for (const d of ['osf', 'mpa', 'wp']) mkdirSync(CACHE + d, { recursive: true });
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; chart-data-fetch)' };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, file) {
  if (existsSync(CACHE + file) && statSync(CACHE + file).size > 500) return;
  const r = await fetch(url, { headers: UA });
  // Two titles in the magazine archive are not public; the build skips them.
  if (!r.ok) { console.log(`  ${r.status} ${url}`); return; }
  writeFileSync(CACHE + file, Buffer.from(await r.arrayBuffer()));
  console.log('  ' + file);
  await nap(1200);
}

for (const id of readFileSync(here('print/archive-ids.txt'), 'utf8').trim().split('\n')) await get(`https://files.osf.io/v1/resources/${id}/providers/osfstorage/?zip=`, `osf/${id}.zip`);

const WB = 'https://web.archive.org/web/';
const MPA = WB + '2012id_/http://www.magazine.org/insights-resources/research-publications/trends-data/magazine-industry-facts-data/';
for (const p of ['2000-average', '2001-average', '2003-average-circ', '2004-average', ...[2006, 2007, 2008, 2009, 2010, 2011].map((y) => `${y}-average-total`)]) await get(MPA + p, `mpa/${p}.html`);
await get(WB + '20010108000900id_/http://www.magazine.org:80/resources/fact_sheets/cs2_9_00.html', 'mpa/fs-cs2_9_00.html');
await get(WB + '20040421045042id_/http://www.magazine.org/circulation/circulation_trends_and_magazine_handbook/1325.cfm', 'mpa/20040421045042-1325.cfm.html');

for (const rev of [588114460, 614108594, 755769901, 1226392103, 1380366217]) await get(`https://en.wikipedia.org/w/index.php?title=List_of_magazines_by_circulation&oldid=${rev}&action=raw`, `wp/${rev}.txt`);
