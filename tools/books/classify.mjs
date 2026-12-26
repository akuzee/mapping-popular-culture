// One genre family per book, shared by the US and World lists.
//   1. tools/books/genres.json: calls made by Claude after reading each annual list
//   2. Wikidata genres, voted into families
//   3. the all-time list's own genre column (World)
//   4. Open Library subject headings, voted, when they point clearly one way
// Also returns each book's first-publication year and its fame, for the quiz.
import { existsSync, readFileSync } from 'node:fs';
import { titleKey, shortKey, surname } from './sources.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const load = (p, d) => (existsSync(here(p)) ? JSON.parse(readFileSync(here(p), 'utf8')) : d);
const wd = load('../cache/books/wikidata.json', { pages: {}, authors: {}, works: {}, byName: {} });
const ol = load('../cache/books/openlibrary.json', {});
const clues = load('../cache/books/clue-counts.json', { books: {}, authors: {} });
const hand = load('./genres.json', {});

export const FAMILIES = [
  { id: 'general', label: 'General Fiction', blurb: 'Families, marriages, society and everything a plain “novel” covers' },
  { id: 'crime', label: 'Crime & Thrillers', blurb: 'Detectives, spies, lawyers, serial killers, techno-thrillers' },
  { id: 'fantasy', label: 'Fantasy, Sci-Fi & Horror', blurb: 'Other worlds, other futures, things in the dark' },
  { id: 'historical', label: 'Historical & Adventure', blurb: 'Novels set in an earlier age, biblical epics, westerns, war at sea' },
  { id: 'young', label: 'Children’s & Teen', blurb: 'Picture books, middle-grade series and young adult novels' },
  { id: 'romance', label: 'Romance', blurb: 'The love story is the plot' },
  { id: 'true', label: 'True Stories & Ideas', blurb: 'Nonfiction you read to know: lives, history, politics, science, belief' },
  { id: 'useful', label: 'Advice & How-To', blurb: 'Nonfiction you use: diets, cookbooks, money, self-help, reference' },
  { id: 'other', label: 'Humor, Poetry & Other', blurb: 'Jokes, verse, essays for fun, novelty books' },
];
const FAM = Object.fromEntries(FAMILIES.map((f, i) => [f.id, i]));
export const SRC_LABELS = ['No genre data', 'Genre classified by Claude', 'Genre classified by Claude; Wikidata agrees', 'Genre from Wikidata', 'Genre from Wikipedia’s all-time list', 'Genre from Open Library subjects'];

const RULES = {
  fiction: [
    [/children|picture book|juvenile|young adult|teen fiction|school stor/i, 'young', 3],
    [/science fiction|fantasy|horror|dystopi|supernatural|ghost|vampire|apocalyp|utopia|alternate history|time.travel|gothic|occult|weird|magic(al)? realis/i, 'fantasy', 2.5],
    [/detective|crime|mystery|thriller|spy|espionage|suspense|legal stor|whodunit|police|murder|assassin|terroris|intelligence officer|private investigator/i, 'crime', 2.5],
    [/historical (fiction|novel|romance)|western|adventure|sea stor|war (fiction|novel|stor)|military|biographical (fiction|novel)|nautical|bible.*fiction|frontier|\bhistory\b.*fiction/i, 'historical', 1.5],
    [/romance|romantic|love stor|erotic|chick lit/i, 'romance', 1.5],
    [/literary fiction|domestic|family saga|psychological (fiction|novel)|bildungsroman|coming.of.age|social (novel|fiction)|political (fiction|novel)|realis|roman . clef|satir|novel of manners|autobiographical|modernis|families|marriage|philosophical/i, 'general', 1.5],
    [/humou?r|comic novel|poetry|poems|comedy|parod/i, 'other', 0.7],
  ],
  nonfiction: [
    [/cook|diet|recipe|self-help|health|exercise|weight|etiquette|finance|business|investment|success|handbook|manual|gardening|child rearing|almanac|dictionar|parapsycho|astrolog|conduct of life|games|crossword|sex instruction|baby|reducing|interpersonal/i, 'useful', 1.4],
    [/biograph|memoir|history|politic|science|war|travel|religio|christian|bible|philosoph|psycholog|essay|econom|president|sociolog|diar|non-fiction|spiritual|journal/i, 'true', 1],
    [/poetry|poems|humou?r|wit and|cartoon|comic|joke|parod/i, 'other', 1.6],
  ],
};
function vote(tags, kind, cap = 4) {
  const t = {};
  for (const [re, fam, w] of RULES[kind]) { const n = tags.filter((g) => re.test(g)).length; if (n) t[fam] = w * Math.min(cap, n); }
  const s = Object.entries(t).sort((a, b) => b[1] - a[1]);
  return s.length ? { fam: s[0][0], score: s[0][1], lead: s[0][1] - (s[1]?.[1] || 0) } : null;
}

// Works by surname+title, so a book finds its Wikidata item without a link.
const nameOf = (n) => n.replace(/ \(novelist\)$/, '');
const qidOf = new Map();
for (const f of ['list-us.json', 'list-world.json']) for (const a of load('../cache/books/' + f, { authors: [] }).authors) { const q = a.qid || wd.pages[a.page] || wd.byName?.[a.name]?.q; if (q) qidOf.set(a.name, q); }
const byAuthor = new Map();
for (const [q, w] of Object.entries(wd.works)) for (const a of w.a) for (const t of w.t) {
  if (/film|song|album|television|episode|video game|film adaptation/i.test(w.k.join(' ')) && !/novel|book|literary|written/i.test(w.k.join(' '))) continue;
  for (const k of new Set([titleKey(t), shortKey(t)])) { const id = a + '|' + k; const e = byAuthor.get(id); if (!e || w.l > wd.works[e].l) byAuthor.set(id, q); }
}
function work(b) {
  const direct = b.page && wd.works[wd.pages[b.page]];
  // Some list links lead to the film of the book.
  if (direct && !/\bfilm\b/i.test(direct.k.join(' '))) return direct;
  for (const a of b.authors) { const q = qidOf.get(a); if (!q) continue; const w = byAuthor.get(q + '|' + titleKey(b.title)) || byAuthor.get(q + '|' + shortKey(b.title)); if (w) return wd.works[w]; }
  return null;
}

export const keyOf = (b) => `${titleKey(b.title)}|${surname(b.authors[0] || '')}`;
export function classify(books) {
  return books.map((b) => {
    const k = keyOf(b), w = work(b), o = ol[k];
    const tags = (w?.g || []).filter((g) => !/film|theat/i.test(g));
    // On the all-time list fiction and nonfiction sit together; its genre column says which.
    const kind = b.kind || (/non-?fiction|manual|self-help|science|biograph|memoir|guide|histor(y|ical non)|recovery|bible study|anthropolog/i.test(b.wikiGenre || '') && !/novel|(?<!non-)(?<!non)fiction/i.test(b.wikiGenre) ? 'nonfiction' : 'fiction');
    const vw = vote(tags, kind), vp = b.wikiGenre && vote([b.wikiGenre], kind), vo = o && vote(o.s, kind);
    let fam = null, src = 0;
    if (hand[k]) { fam = hand[k]; src = vw?.fam === fam ? 2 : 1; }
    else if (vw) { fam = vw.fam; src = 3; }
    else if (vp) { fam = vp.fam; src = 4; }
    else if (vo && vo.lead >= 1.5) { fam = vo.fam; src = 5; }
    // First published: the all-time list's own year, else Wikidata's, when it can be right for this chart run.
    const y = w?.y && w.y <= b.year && w.y > 1400 ? w.y : 0;
    const best = Math.max(0, ...b.authors.map((a) => clues.authors[nameOf(a)] || 0)), links = Math.max(0, ...b.authors.map((a) => wd.authors[qidOf.get(a)] || 0));
    const fame = 0.4 + Math.min(12, (clues.books[k] || 0)) * 0.6 + Math.log2(1 + (w?.l || 0)) * 0.7 + Math.log2(1 + best) * 0.25 + Math.log2(1 + links) * 0.1;
    return { fam: fam == null ? -1 : FAM[fam], src, published: y, fame: +fame.toFixed(2), hint: { vw, vp, vo } };
  });
}
