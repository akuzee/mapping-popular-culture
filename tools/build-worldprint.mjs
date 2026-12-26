// Builds data/worldprint.json: the world's best-selling paid daily newspapers in
// the six years a worldwide list was published. The lists were copied from the
// pages linked in tools/worldprint/lists.json, with spellings made consistent.
//   node tools/build-worldprint.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const here = (p) => new URL(p, import.meta.url).pathname;
const FAMS = [
  ['Japan', ['Japan'], 'Yomiuri and Asahi hold the top two places on every list.'],
  ['India', ['India'], 'Hindi, Malayalam, Tamil, Telugu and English dailies.'],
  ['China', ['China'], 'State papers and city evening papers.'],
  ['Rest of Asia', ['South Korea', 'Taiwan', 'Thailand'], 'South Korea, Taiwan and Thailand.'],
  ['Europe', ['United Kingdom', 'Germany', 'Austria'], 'The United Kingdom, Germany and Austria.'],
  ['United States', ['United States'], 'USA Today, The Wall Street Journal and the big city papers.'],
];
const lists = JSON.parse(readFileSync(here('worldprint/lists.json'), 'utf8'));
const papers = new Map();
lists.forEach((l, yi) => l.rows.forEach(([name, country, n, note], k) => {
  const fam = FAMS.findIndex((f) => f[1].includes(country));
  if (fam < 0) throw new Error('country? ' + country);
  if (!papers.has(name)) papers.set(name, [name, country, fam, '', []]);
  const p = papers.get(name);
  if (p[1] !== country) throw new Error(`${name}: ${p[1]} or ${country}?`);
  p[4].push([yi, k + 1, n, yi, ...(note ? [note] : [])]);
}));
const D = {
  built: new Date().toISOString().slice(0, 10),
  fams: FAMS.map(([label, , blurb]) => ({ label, blurb })),
  sources: lists.map((l) => [l.source, l.url]),
  years: lists.map((l, i) => ({ y: l.year, basis: l.basis, src: i, n: l.rows.length, ...(l.year === 2025 ? { partial: true } : {}) })),
  mags: [...papers.values()],
};
writeFileSync(here('../data/worldprint.json'), JSON.stringify(D));
console.log(`${lists.length} lists, ${papers.size} papers, ${lists.reduce((t, l) => t + l.rows.length, 0)} rows`);
