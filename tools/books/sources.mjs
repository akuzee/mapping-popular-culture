// Parsers for the raw book lists in tools/cache/books/ (see tools/fetch-books.mjs).
// Each returns plain rows; matching and ranking happen in build-books.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { tables, text } from '../lib/wiki.mjs';

const DIR = new URL('../cache/books/', import.meta.url).pathname;
export const read = (f) => (existsSync(DIR + f) ? readFileSync(DIR + f, 'utf8') : null);

export const fold = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NAMED = { eacute: 'é', egrave: 'è', ouml: 'ö', uuml: 'ü', cent: '¢', Eacute: 'É', ccedil: 'ç', ntilde: 'ñ', aacute: 'á', iacute: 'í', oacute: 'ó' };
const clean = (t) => t.replace(/&(\w+);/g, (m, e) => NAMED[e] || m).replace(/ ⏎ /g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
export const titleKey = (t) => fold(clean(t)).replace(/&/g, 'and').replace(/\([^)]*\)/g, ' ').replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]/g, '');
// "Fire and Fury: Inside the Trump White House" and "Fire and Fury" are one book.
export const shortKey = (t) => titleKey(clean(t).split(/:| — | – /)[0]);
export const surname = (a) => {
  const w = fold(clean(a)).replace(/,?\s+(jr|sr|ii|iii|md|m\.d|ph\.?d|editors?|eds?)\.?$/g, '').replace(/[^a-z\s-]/g, '').trim().split(/[\s-]+/);
  return w[w.length - 1] || '';
};

// "A, B, and C", "A with B", "A & B" → people. "Jr." stays with its name; editors,
// illustrators and translators named after an author are dropped.
export function people(credit) {
  const list = clean(credit)
    .replace(/^[?!]\s*by\s+/, '')
    .replace(/\[.*?\]/g, '').replace(/\s*\((?:tie|ed|eds|editors?|comp)\.?\)/gi, '')
    .replace(/^(?:a gentleman with a duster|anonymous) \((?:pseudonym for )?([^)]*)\)$/i, '$1')
    .replace(/^created by .* and written by /i, '').replace(/^[^,]*, edited by /i, '')
    .replace(/^(?:edited|adapted|created|compiled|selected|translated|written|and|illustrated|by|\s)+ by /i, '').replace(/^(?:written and illustrated|edited|adapted|compiled|selected|translated) by /i, '')
    .replace(/[.,;]?\s+(as told to|writing as|in collaboration with|with the editors of|illustrated by|translated by|edited by|completed by|introduction by).*$/i, '')
    .replace(/;.*$/, (m) => (/editor|foreword|illustrated/i.test(m) ? '' : m))
    .replace(/,?\s+et al\.?$/i, '')
    .replace(/,\s*(Jr|Sr|M\.?D|Ph\.?D|D\.D|R\.N|ed|eds|editor|editors|comp|trans|foreword|III|II)\b\.?/gi, (m, s) => (/^(jr|sr|i+)$/i.test(s) ? ` ${s}${/^(jr|sr)$/i.test(s) ? '.' : ''}` : ''))
    .split(/\s*,\s+and\s+|\s*,\s+with\s+|\s+with\s+|\s+and\s+|\s*&\s*|\s*,\s*|\s*;\s*|\s*\/\s*/)
    .map((a) => a.replace(/^(Dr|Mrs|Mr|Rev|Gen|Sir|Major)\.?\s+(?=\S+\s)/, '').replace(/^(.*\S\s\S*[a-z]{3})\.$/, '$1').trim())
    .filter((a) => a && !/^\d+$/.test(a));
  // "George and Helen Papashvily" share a surname.
  const last = list[list.length - 1], sur = (last || '').split(' ').pop();
  return list.map((a, i) => (i < list.length - 1 && !/\s/.test(a) && /\s/.test(last) && list.slice(0, -1).every((x) => !/\s/.test(x)) ? `${a} ${sur}` : a));
}

const links = (html) => [...html.matchAll(/<a\b[^>]*href="(?:\.\/|\/wiki\/|https:\/\/en\.wikipedia\.org\/wiki\/)([^"#?]+)(\?[^"]*redlink[^"]*)?[^"]*"[^>]*>([\s\S]*?)<\/a>/g)]
  .filter((m) => !m[2]).map((m) => ({ page: decodeURIComponent(m[1]).replace(/_/g, ' '), label: text(m[3]) }));

// Publishers Weekly annual fiction (Wikipedia): {year, rank, title, note, authors, page}.
export function pwFiction() {
  const out = [];
  for (let d = 1900; d < 2100; d += 10) {
    const html = read(`wiki/pw-${d}.html`);
    if (!html) continue;
    for (const m of html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>([\s\S]*?)(?=<h[23]|$)/g)) {
      const year = +text(m[1]).slice(0, 4);
      if (!(year >= d && year < d + 10)) continue;
      const items = [...m[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => x[1]);
      items.forEach((li, k) => {
        const t = clean(text(li));
        const i = t.lastIndexOf(' by ');
        const note = (t.match(/\((trade paper(?:back)?|movie tie-in|hardcover)\)/i) || [])[1] || '';
        const title = t.slice(0, i).replace(/\s*\((trade paper(?:back)?|movie tie-in|hardcover)\)/i, '').replace(/\s+:/g, ':').trim();
        const credit = t.slice(i + 4).replace(/\s*\([^)]*\)\s*$/, '').trim();
        const cut = li.lastIndexOf(' by');
        const tl = links(li.slice(0, cut)).filter((l) => l.label);
        const al = links(li.slice(cut));
        out.push({ year, rank: k + 1, title, note, credit, authors: people(credit), page: tl[0]?.page || null, authorPages: al });
      });
    }
  }
  return out;
}

const decode = (h) => clean(text(h));
// Cader Books' transcription of Publishers Weekly (Internet Archive copy): {year, kind, rank, title, authors}.
export function cader() {
  const out = [];
  for (let d = 1900; d < 2000; d += 10) {
    const html = read(`cader-${d}.html`);
    if (!html) continue;
    let year = 0, kind = '';
    const s = html.replace(/\r?\n/g, ' ');
    for (const m of s.matchAll(/(1\s*9\s*\d\s*\d)(?=\s*(?:<|&nbsp;))|N\s?O\s?N\s?F\s?I\s?C\s?T\s?I\s?O\s?N|F\s?I\s?C\s?T\s?I\s?O\s?N|(?<=>|\s)(\d{1,2})\.\s*((?:<I>|<STRONG>)[\s\S]*?)(?=<\/FONT>|<P>|<BR>|<\/P>|<\/UL>|<LI>|<\/LI>|$)/gi)) {
      if (m[1]) { const y = +m[1].replace(/\s/g, ''); if (y >= d && y < d + 10) { year = y; kind = ''; } }
      else if (m[2]) {
        const p = m[3].match(/^<(?:i|strong)>([\s\S]*?)<\/(?:i|strong)>([\s\S]*)$/i);
        if (!p || !year || !kind) continue;
        out.push({ year, kind, rank: +m[2], title: decode(p[1]).replace(/,$/, ''), credit: decode(p[2]).replace(/^,\s*/, ''), authors: people(decode(p[2]).replace(/^,\s*/, '')) });
      } else kind = /^n/i.test(m[0]) ? 'nonfiction' : 'fiction';
    }
  }
  return out;
}

// Publishers Weekly annual nonfiction as listed by Literary Hub: {year, rank, title, authors}.
export function lithub() {
  const html = read('lithub-nonfiction.html');
  const out = [];
  const body = html.slice(html.indexOf('biggest nonfiction bestsellers of the last 100 years:'));
  for (const m of body.matchAll(/>\s*((?:19|20)\d\d)\s*<[\s\S]*?best-selling nonfiction of the year:?([\s\S]*?)Also published that year/g)) {
    const rows = m[2].replace(/<\/p>/g, '<br />').split(/<br\s*\/?>/);
    for (const r of rows) {
      const t = decode(r), n = t.match(/^(\d{1,2})\.\s*(.*)$/);
      if (!n) continue;
      const em = [...r.matchAll(/<em>([\s\S]*?)<\/em>/g)].map((x) => decode(x[1])).join(' ').replace(/\s+([:,!?])/g, '$1').trim();
      const i = em ? n[2].indexOf(em.slice(0, 12)) : -1;
      const credit = i > 0 ? n[2].slice(0, i).replace(/,\s*$/, '') : '';
      out.push({ year: +m[1], rank: +n[1], title: i >= 0 ? n[2].slice(i) : n[2], credit, authors: people(credit), raw: t });
    }
  }
  return out;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// The New York Times weekly number ones (Wikipedia): {date, kind, title, authors, page}.
export function nytNumberOnes() {
  const out = [];
  for (let y = 1931; y < 2100; y++) {
    const html = read(`wiki/nyt-${y}.html`);
    if (!html) continue;
    const ts = tables(html).filter((t) => t.rows.length > 5 && /date/i.test(t.rows[0][0]) && t.rows[0].some((c) => /book|title/i.test(c || '')));
    const pages = new Map(links(html).map((l) => [titleKey(l.label), l.page]));
    ts.slice(0, 2).forEach((t, k) => {
      const head = t.rows[0], ct = head.findIndex((c) => /book|title/i.test(c || '')), ca = head.findIndex((c) => /author/i.test(c || ''));
      for (const r of t.rows.slice(1)) {
        const m = (r[0] || '').toLowerCase().match(/([a-z]+)\s+(\d{1,2})/);
        const mon = m ? MONTHS.findIndex((x) => x.startsWith(m[1].slice(0, 3))) : -1;
        if (mon < 0 || !r[ct]) continue;
        const title = clean(r[ct]), credit = clean(r[ca] || '');
        out.push({ date: `${y}-${String(mon + 1).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`, kind: k ? 'nonfiction' : 'fiction', title, credit, authors: people(credit), page: pages.get(titleKey(title)) || null });
      }
    });
  }
  return out;
}

export function csv(s) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, k) => [h, r[k]])));
}

// Post45's weekly hardcover fiction list, 1931–2020: {week, rank, title, id, credit}.
export const nytWeekly = () => csv(read('nyt_lists.csv')).map((r) => ({ week: r.week, rank: +r.rank, title: r.title, id: r.title_id, credit: r.author, qid: r.author_wikidata }));
export const international = () => csv(read('international_bestsellers.csv')).map((r) => ({ month: r.date.slice(0, 7), country: r.country, rank: +r.rank, title: clean(r.title), credit: clean(r.author), nationality: r.nationality, origin: r.publication_country }));

export function pulitzer() {
  const t = tables(read('wiki/pulitzer.html'))[0], out = [];
  const seen = new Set();
  for (const r of t.rows.slice(1)) {
    const y = +(r[0].match(/\d{4}/) || [])[0];
    out.push({ year: y, first: !seen.has(y), author: clean(r[1] || ''), title: clean(r[2] || '') });
    seen.add(y);
  }
  return out;
}

export function allTime() {
  const html = read('wiki/best-selling.html');
  return tables(html).slice(0, 4).flatMap((t) => t.rows.slice(1).map(([title, author, lang, year, sales, genre]) => {
    const n = clean(sales).replace(/\[.*?\]/g, '').replace(/,/g, '');
    const nums = [...n.matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]);
    return { title: clean(title).replace(/\s*\(.*$/, ''), credit: clean(author), lang: clean(lang), year: +(year.match(/\d{4}/) || [])[0], sales: nums[0], note: n, genre: clean(genre || '') };
  }));
}
