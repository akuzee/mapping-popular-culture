// Books domain: US bestsellers by year. Three lists that are never added together:
// Publishers Weekly's annual fiction top 10 (the Wall and river), its nonfiction top 10
// (the Wall's second ranking), and the New York Times weekly fiction list (the No. 1s,
// each book's chart run, and the panel under each decade). Items are books, which can
// return in a later year; entities are authors.
(function () {
  const HA = globalThis.HA, h = HA.h, s = HA.s;
  const pts = (rank) => 100 / Math.sqrt(rank);
  const Kit = (HA.booksKit = {});
  const and = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1] : xs[0] || '');
  const shownAuthor = (name) => name.replace(' (novelist)', '');
  Kit.and = and;

  function build(raw) {
    const fams = raw.fams.map((f, i) => Object.assign({ i }, f, { slot: i < 8 ? i + 1 : 0 }));
    const W = raw.weeks;
    const people = raw.authors.map((name, i) => ({ i, name, books: [], weight: 0, fam: -1, src: 0 }));
    const items = raw.books.map(([title, authors, nonfiction, fam, src, annual, segs, n1, pulitzer, published, fame], i) => {
      const runs = segs.flatMap(([w0, ...rs]) => rs.map((r, k) => [w0 + k, r]));
      // The weekly ranks from 2021 are number ones only, so they say nothing of a book's weeks on the list.
      const full = runs.filter(([w]) => W[w] <= raw.lastHardcoverWeek);
      const best = annual.length ? annual.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
      const x = {
        i, title, authors, fam, src, nonfiction: !!nonfiction, annual, runs, onList: full.length,
        wk1: nonfiction ? n1 : runs.filter((r) => r[1] === 1).length, pulitzer, published, fame,
        sub: authors.map((a) => shownAuthor(raw.authors[a])).join(', '), weekly: [],
      };
      x.home = best ? { p: best[0], rank: best[1] } : { p: runs.length ? +W[runs[0][0]].slice(0, 4) : published, rank: null };
      x.t0 = runs.length ? HA.yearFrac(W[runs[0][0]]) : x.home.p + 0.5;
      if (best && Math.abs(x.t0 - best[0]) > 1.5) x.t0 = best[0] + 0.5;
      x.weight = best ? pts(best[1]) + 20 : 10 + x.wk1;
      if (pulitzer) x.award = `Pulitzer Prize for Fiction (${pulitzer})`;
      authors.forEach((a) => people[a].books.push(i));
      return x;
    });
    const weeklyYears = new Map(raw.weekly.map(([y, rows]) => [y, rows.map(([i, p, n], k) => {
      const e = { it: items[i], rank: k + 1, weeks: n };
      items[i].weekly.push([y, k + 1, n]);
      return e;
    })]));
    const years = [];
    for (let y = raw.years[0]; y <= raw.years[1]; y++) years.push(y);
    const lists = [new Map(years.map((y) => [y, []])), new Map(years.map((y) => [y, []]))];
    for (const x of items) for (const [y, rank, weeks] of x.annual) lists[x.nonfiction ? 1 : 0].get(y)?.push({ it: x, rank, value: weeks || null });
    for (const l of lists) for (const rows of l.values()) rows.sort((a, b) => a.rank - b.rank);
    const [byPeriod, nonfiction] = lists;
    const nf0 = years.find((y) => nonfiction.get(y).length);

    for (const p of people) {
      const bs = p.books.map((i) => items[i]);
      p.name = shownAuthor(p.name);
      p.weight = bs.reduce((t, b) => t + b.weight, 0);
      p.annual = bs.filter((b) => b.annual.length).length;
      p.t0 = Math.min(...bs.map((b) => b.t0));
      p.t1 = Math.max(...bs.map((b) => b.t0));
      const tally = new Map();
      for (const b of bs) if (b.fam >= 0) tally.set(b.fam, (tally.get(b.fam) || 0) + b.weight);
      p.fam = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
      const y0 = Math.floor(p.t0), y1 = Math.floor(p.t1);
      p.sub = `${HA.plural(bs.length, 'book')} · ${y0}${y1 > y0 ? '–' + y1 : ''}`;
      p.fame = bs.reduce((t, b) => t + b.fame, 0) * 0.3 + Math.max(...bs.map((b) => b.fame));
    }
    // Two people, one name: the American novelist and the prime minister.
    const churchill = raw.authors.indexOf('Winston Churchill (novelist)');
    if (churchill >= 0) people[churchill].sub = 'American novelist · ' + people[churchill].sub;

    // Weekly #1 runs: consecutive lists with the same book on top. A newspaper strike ends a run.
    const top = new Map();
    for (const x of items) for (const [w, r] of x.runs) if (r === 1) top.set(w, x);
    const no1 = [];
    for (let w = 0; w < W.length; w++) {
      const x = top.get(w);
      if (!x) continue;
      const r = no1[no1.length - 1];
      if (r && r.it === x && r.w1 === w - 1 && Date.parse(W[w]) - Date.parse(W[w - 1]) < 9 * 864e5) { r.w1 = w; r.n++; } else no1.push({ it: x, w0: w, w1: w, n: 1 });
    }

    const last = years[years.length - 1];
    const where = (x) => {
      if (x.annual.length) return `#${x.home.rank} ${x.nonfiction ? 'nonfiction' : 'novel'} of ${x.home.p}`;
      if (x.weekly.length) { const b = x.weekly.reduce((a, c) => (c[1] < a[1] ? c : a)); return `#${b[1]} on the weekly lists of ${b[0]}`; }
      return x.wk1 ? `No. 1 in ${x.home.p}` : `on the weekly list in ${x.home.p}`;
    };
    const onAlt = () => HA.pref('wallList', 'main') === 'alt';
    const D = {
      id: 'books', label: 'Books',
      noun: 'book', nouns: 'Books', entityNoun: 'author', entityNouns: 'Authors',
      searchHint: 'Find a book or author',
      awardNote: 'won the Pulitzer Prize for Fiction',
      subtitle: `US bestsellers · ${years[0]} – ${last}`,
      tabs: [['wall', 'Wall'], ['no1s', 'No. 1s'], ['genres', 'Genres'], ['lanes', 'Authors']],
      fams, hasUnknown: items.some((x) => x.fam < 0), srcLabels: raw.srcLabels,
      items, entities: people,
      periods: years, byPeriod, periodLabel: String, periodNoun: 'year',
      where, years: (x) => x.annual.map((a) => a[0]),
      tip: (x, e) => `<b>${HA.esc(x.title)}</b><div>${HA.esc(x.sub)}</div><div class="t-sub">${e?.value ? `${HA.plural(e.value, 'week')} at No. 1 in ${x.annual.find((a) => a[2] === e.value)?.[0] ?? x.home.p}` : where(x)}${x.wk1 && !e?.value ? ` · ${HA.plural(x.wk1, 'week')} at No. 1` : ''}</div>${HA.awardTip(x)}`,
      searchSub: (x) => [x.sub, where(x)].filter(Boolean).join(' · '),
      open: openBook,

      wall: {
        title: 'The Wall', rows: 10, topNs: [5, 10], defaultN: 10,
        mainLabel: 'Fiction',
        alt: { label: 'Nonfiction', byPeriod: nonfiction, note: `Publishers Weekly’s nonfiction list, from ${nf0}. From ${raw.nonfictionByWeeksFrom}, books ranked by weeks at No. 1 on the New York Times list.` },
        blurb: 'The ten bestselling novels of every year since 1900, as ranked by Publishers Weekly (and, before 1913, The Bookman). Nonfiction is a separate list, never mixed in. Colour is genre.',
        caption: `Top 10 of every year, ${years[0]}–${last}`,
        partial: (y) => {
          if (onAlt()) return !nonfiction.get(y).length ? 'no list' : y >= raw.nonfictionByWeeksFrom ? 'by weeks at No. 1' : nonfiction.get(y).length < 10 ? `top ${nonfiction.get(y).length}` : '';
          return y >= 2012 ? 'print, all ages' : '';
        },
        crown: (e) => e.rank === 1,
        value: (e) => (e.value ? HA.plural(e.value, 'week') : null),
        extra: (decade, topN) => weeklyPanel(weeklyYears, W, decade, topN * 2, raw.lastHardcoverWeek),
      },

      river: {
        title: 'Genre river',
        blurb: 'Each band is a genre’s share of the year’s ten bestselling novels, weighted by rank and averaged over three years. Historical epics own the middle of the century, thrillers take over in the 1970s, and children’s books arrive in 2012, when the list began counting them.',
        rows: years.map((y) => {
          const v = new Array(fams.length + 1).fill(0);
          for (const z of [y - 1, y, y + 1]) for (const e of byPeriod.get(z) || []) v[e.it.fam < 0 ? fams.length : e.it.fam] += pts(e.rank);
          const t = v.reduce((a, b) => a + b, 0) || 1;
          return { p: y, label: String(y), start: true, v: v.map((x) => x / t) };
        }),
        defaultPeriod: 1975,
        panelNote: () => 'Percentages here are shares of this one year’s list. The river above averages three years.',
      },

      calendar: {
        title: 'Weekly No. 1s', unit: 'week',
        runs: no1.map((r) => ({ it: r.it, start: W[r.w0], end: HA.addDays(W[r.w1], 7), n: r.n, total: r.it.wk1 })),
        facts: () => {
          const all = items.filter((x) => !x.nonfiction && x.wk1), hard = (x) => x.runs.filter(([w, r]) => r === 1 && W[w] <= raw.lastHardcoverWeek).length;
          const most = all.reduce((a, b) => (hard(b) > hard(a) ? b : a));
          return `${all.length.toLocaleString()} novels have led the New York Times fiction list since October 1931. To 2020 this is the hardcover list, where “${most.title}” holds the record with ${hard(most)} weeks; from 2021 it is print and e-books combined. Gaps are weeks with no list, such as the 1978 newspaper strike.`;
        },
      },

      lanes: {
        title: 'Author lanes',
        blurb: 'The authors with the most on each decade’s annual lists, ordered by their first bestseller. Big dots were in a year’s top 10, ringed dots led their list for the year, small dots made only the weekly list. Tap a name for every book.',
        ids: () => {
          const ids = new Set();
          for (let d = years[0]; d <= last; d += 10) {
            people.map((p) => [p.i, p.books.reduce((t, i) => t + items[i].annual.filter((a) => a[0] >= d && a[0] < d + 10).reduce((u, a) => u + pts(a[1]), 0), 0)])
              .sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([i, w]) => w > 0 && ids.add(i));
          }
          return [...ids].sort((a, b) => people[a].t0 - people[b].t0);
        },
        marks: (i) => people[i].books.map((b) => ({ t: items[b].t0, rank: items[b].home.rank ?? 20, it: items[b] })),
        extent: [years[0], last + 2],
      },
      entityPage: authorPage,
      links: Kit.links,
      about: () => about(D, items, raw, nf0),
    };
    return D;
  }

  // The Times list goes deeper than the annual top 10, so each decade gets a second panel.
  function weeklyPanel(byYear, W, decade, n, end) {
    const ys = [...byYear.keys()].filter((y) => Math.floor(y / 10) * 10 === decade);
    if (!ys.length) return null;
    const weeks = (y) => W.filter((w) => +w.slice(0, 4) === y && w <= end).length;
    return h('div', { style: { marginTop: '28px' } },
      h('div', { class: 'view-head' }, h('div', {},
        h('h2', { class: 'section-h' }, 'Novels on the weekly list'),
        h('p', {}, 'The same years by another measure: the New York Times hardcover fiction list, adding up every week a book spent on it, with higher places worth more. It rewards long runs, where the annual list counts copies.', decade === 2020 ? ' The open data stops in December 2020.' : ''))),
      h('div', { class: 'scroll-x' }, h('div', { class: 'decade-grid', style: ys.length < 4 ? { maxWidth: ys.length * 260 + 'px' } : {} }, ys.map((y) => h('div', { class: 'year-col' },
        h('h3', {}, String(y), weeks(y) < 50 && h('small', {}, `${weeks(y)} weeks`)),
        h('div', { class: 'tiles' }, byYear.get(y).slice(0, n).map((e) => h('button', {
          class: 'tile' + (e.rank === 1 ? ' no1' : '') + (e.it.fam < 0 ? ' unknown' : '') + (HA.lit(e.it.fam) ? '' : ' dim'), style: { '--c': HA.famVar(e.it.fam) },
          title: `${e.it.title} — ${e.it.sub}`, onclick: () => openBook(e.it),
        }, h('span', { class: 'rk' }, e.rank), h('span', { class: 'tt' }, e.it.title, e.it.award && h('span', { class: 'aw', 'aria-label': e.it.award }, ' ★')), h('span', { class: 'ar' }, `${HA.plural(e.weeks, 'week')} · ${e.it.sub}`)))))))));
  }

  Kit.links = (x) => {
    const q = encodeURIComponent(`${x.title.replace(/[:(].*$/, '')} ${x.sub.split(',')[0]}`);
    const a = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label + ' ↗');
    return h('div', { class: 'listen' },
      a(`https://en.wikipedia.org/w/index.php?search=${q}`, 'Wikipedia'), a(`https://openlibrary.org/search?q=${q}`, 'Open Library'),
      a(`https://www.goodreads.com/search?q=${q}`, 'Goodreads'), a(`https://www.worldcat.org/search?q=${q}`, 'Libraries'));
  };
  Kit.authorButtons = (x) => x.authors.length > 0 && h('div', { class: 'd-acts' }, x.authors.map((a) => h('button', { onclick: () => HA.showEntity(a) }, HA.D.entities[a].name + ' →')));

  function weekChart(x, runs, width, height) {
    const pad = { l: 26, r: 8, t: 8, b: 18 };
    const w0 = runs[0][0], w1 = runs[runs.length - 1][0], span = Math.max(w1 - w0, 6), maxR = Math.max(10, ...runs.map((r) => r[1]));
    const X = (w) => pad.l + ((w - w0) / span) * (width - pad.l - pad.r);
    const Y = (r) => pad.t + ((Math.sqrt(r) - 1) / (Math.sqrt(maxR) - 1)) * (height - pad.t - pad.b);
    const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Weekly ranks of ${x.title}` });
    const grid = s('g', { class: 'grid axis' });
    for (const r of [1, 5, 10, 15].filter((r) => r <= maxR)) grid.append(s('line', { x1: pad.l, x2: width - pad.r, y1: Y(r), y2: Y(r) }), s('text', { x: pad.l - 5, y: Y(r) + 4, 'text-anchor': 'end' }, '#' + r));
    svg.append(grid);
    const col = HA.famVar(x.fam);
    let seg = [];
    const flush = () => {
      if (seg.length > 1) svg.append(s('polyline', { points: seg.map(([w, r]) => `${X(w).toFixed(1)},${Y(r).toFixed(1)}`).join(' '), fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
      else if (seg.length) svg.append(s('circle', { cx: X(seg[0][0]), cy: Y(seg[0][1]), r: 2, fill: col }));
      seg = [];
    };
    runs.forEach((r, k) => { if (k && r[0] !== runs[k - 1][0] + 1) flush(); seg.push(r); });
    flush();
    const best = runs.reduce((a, b) => (b[1] < a[1] ? b : a));
    svg.append(s('circle', { cx: X(best[0]), cy: Y(best[1]), r: 4.5, fill: col, stroke: 'var(--surface)', 'stroke-width': 2 }));
    return svg;
  }

  function openBook(x) {
    const runs = x.runs.slice(0, x.onList);
    HA.openDrawer(
      ...HA.drawerHead(x, x.title, [x.nonfiction ? 'Nonfiction' : 'Fiction', x.published && `first published ${x.published}`].filter(Boolean).join(' · ')),
      Kit.authorButtons(x),
      h('div', { class: 'd-stats' },
        x.annual.length ? HA.stat('#' + x.home.rank, `${x.nonfiction ? 'nonfiction' : 'novel'} of ${x.home.p}`) : x.weekly.length ? HA.stat('#' + Math.min(...x.weekly.map((w) => w[1])), `on the weekly lists of ${x.weekly.reduce((a, b) => (b[1] < a[1] ? b : a))[0]}`) : null,
        x.annual.length > 1 && HA.stat(x.annual.length, 'years in the top 10'),
        x.onList ? HA.stat(x.onList, x.onList === 1 ? 'week on the Times list' : 'weeks on the Times list') : null,
        x.wk1 ? HA.stat(x.wk1, x.wk1 === 1 ? 'week at No. 1' : 'weeks at No. 1') : null),
      runs.length > 1 && h('div', { class: 'label-sm' }, `New York Times rank, from ${HA.fmtMonthOf(HA.D.weeks[runs[0][0]])}`),
      runs.length > 1 && h('div', { class: 'd-run' }, weekChart(x, runs, 360, 130)),
      x.annual.length > 0 && h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Annual list'),
        h('div', { class: 'tag-list' }, x.annual.map(([y, r, w]) => h('span', { class: 'tag' }, `${y}: #${r}${w ? ` (${HA.plural(w, 'week')} at No. 1)` : ''}`)))),
      h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Look it up'), Kit.links(x)));
  }

  function authorPage(i, rerender, width) {
    const D = HA.D, p = D.entities[i], pal = HA.palette();
    const bs = p.books.map((b) => D.items[b]).sort((a, b) => a.t0 - b.t0);
    const Wd = Math.max(320, width), H = Wd < 600 ? 260 : 320, pad = { l: 58, r: 16, t: 28, b: 24 };
    const y0 = Math.floor(p.t0) - 1, y1 = Math.ceil(p.t1) + 1, LOW = 12.5;
    const X = (t) => pad.l + ((t - y0) / (y1 - y0)) * (Wd - pad.l - pad.r);
    const Y = (r) => pad.t + ((Math.sqrt(r) - 1) / (Math.sqrt(LOW) - 1)) * (H - pad.t - pad.b);
    const rankOf = (b) => b.home.rank ?? LOW;
    const svg = s('svg', { viewBox: `0 0 ${Wd} ${H}`, role: 'img', 'aria-label': `Books by ${p.name} by year and annual rank` });
    const ax = s('g', { class: 'axis grid' });
    for (const [r, l] of [[1, '#1'], [5, '#5'], [10, '#10'], [LOW, 'weekly']]) ax.append(s('line', { x1: pad.l, x2: Wd - pad.r, y1: Y(r), y2: Y(r) }), s('text', { x: pad.l - 6, y: Y(r) + 4, 'text-anchor': 'end' }, l));
    const step = y1 - y0 > 40 ? 10 : y1 - y0 > 16 ? 5 : y1 - y0 > 6 ? 2 : 1;
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) ax.append(s('text', { x: X(y), y: H - 6, 'text-anchor': 'middle' }, String(y)));
    svg.append(ax);
    for (const b of [...bs].sort((a, c) => rankOf(c) - rankOf(a))) {
      const r = rankOf(b), c = s('circle', { cx: X(b.t0), cy: Y(r), r: r === 1 ? 6.5 : r <= 10 ? 5 : 3.5, fill: HA.famColour(pal, b.fam), stroke: r === 1 ? pal.ink : pal.surface, 'stroke-width': 1.5, opacity: HA.lit(b.fam) ? 1 : 0.2, style: 'cursor:pointer' });
      HA.bindTip(c, () => D.tip(b), () => openBook(b));
      svg.append(c);
    }
    const placed = [];
    for (const b of [...bs].sort((a, c) => rankOf(a) - rankOf(c))) {
      if (placed.length >= 14) break;
      const t = b.title.length > 24 ? b.title.slice(0, 23) + '…' : b.title, lx = X(b.t0), ly = Y(rankOf(b)) - 9, w = t.length * 6;
      const box = [lx - w / 2, ly - 11, lx + w / 2, ly + 2];
      if (box[0] < pad.l || box[2] > Wd - 2 || placed.some((q) => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue;
      placed.push(box);
      svg.append(s('text', { class: 'peak-label', x: lx, y: ly, 'text-anchor': 'middle', 'pointer-events': 'none' }, t));
    }
    const y = (t) => Math.floor(t);
    return h('div', {},
      h('div', { class: 'artist-head' },
        h('div', {}, h('div', { class: 'd-fam' }, HA.swatch(p.fam), p.fam >= 0 ? D.fams[p.fam].label : 'Genre unknown', p.fam >= 0 && h('span', { class: 'note' }, ' · colour of most of their bestsellers')), h('h1', {}, p.name)),
        h('div', { class: 'stats' },
          HA.stat(y(p.t0) === y(p.t1) ? y(p.t0) : `${y(p.t0)}–${String(y(p.t1)).slice(-2)}`, 'on the lists'),
          HA.stat(bs.length, bs.length === 1 ? 'book' : 'books'),
          HA.stat(p.annual, 'in an annual top 10'),
          HA.stat(bs.reduce((t, b) => t + b.wk1, 0), 'weeks at No. 1'))),
      h('div', { class: 'traj-wrap' },
        h('div', { class: 'mosaic-cap' }, h('span', { class: 'label-sm' }, 'Every book here, by year and best annual rank'), h('span', { class: 'note' }, 'The bottom row made the weekly list but not a year’s top 10.')),
        h('div', { class: 'traj' }, svg)),
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Year'), h('th', {}, 'Book'), h('th', { class: 'n' }, 'Year’s rank'), h('th', { class: 'n' }, 'Weeks on list'), h('th', { class: 'n' }, 'Weeks at No. 1'))),
        h('tbody', {}, bs.map((b) => h('tr', { class: 'row', onclick: () => openBook(b), style: { opacity: HA.lit(b.fam) ? 1 : 0.35 } },
          h('td', { class: 'num', style: { color: 'var(--muted)' } }, b.annual.length ? b.home.p : y(b.t0)),
          h('td', {}, HA.swatch(b.fam, { marginRight: '8px' }), b.title, b.award && ' ★'),
          h('td', { class: 'n' }, b.home.rank ? '#' + b.home.rank : ''),
          h('td', { class: 'n' }, b.onList || ''),
          h('td', { class: 'n' }, b.wk1 || '')))))));
  }

  function about(D, items, raw, nf0) {
    const link = HA.extLink;
    const count = (f) => items.filter(f).length.toLocaleString();
    return [
      h('p', {}, `The book side holds ${count((x) => !x.nonfiction)} novels and ${count((x) => x.nonfiction)} nonfiction books that sold in the United States between ${D.periods[0]} and ${D.periods[D.periods.length - 1]}.`),
      h('h2', {}, 'What counts as a hit'),
      h('p', {}, h('b', {}, 'Fiction. '), 'Publishers Weekly’s ten bestselling novels of each year; the years to 1912 come from The Bookman, a literary magazine. For most of the century that meant new hardcovers sold through bookshops, so paperbacks, book clubs and old favourites are missing, and Harry Potter was left off the lists of the 1990s and 2000s.'),
      h('p', {}, 'From 2012 the published list covers every printed book for any age, counted at the till. Its nonfiction and poetry are taken out here and the rest renumbered, so those years hold five to ten titles, and children’s series suddenly appear. Read that jump as a change in counting, not in taste.'),
      h('p', {}, h('b', {}, 'Nonfiction. '), `A separate ranking, from ${nf0} with a gap in 1914–1916. It is Publishers Weekly’s list to 2017. No open copy covers later years, so from ${raw.nonfictionByWeeksFrom} books are ranked by how many weeks they were No. 1 on the New York Times nonfiction list that year, a different measure. In 1917 and 1918 war books had their own list, which is not shown.`),
      h('p', {}, h('b', {}, 'Weekly list. '), 'The New York Times hardcover fiction list, every week from October 1931 to December 2020. It started with one city and a handful of titles, and has run to between 10 and 17 since 1945. A week at rank r earns 100 ÷ √r points, as in the music charts, and the panel under each decade adds them up by calendar year. For 2021 on, only the weekly No. 1 is known here, from the Times’ combined print and e-book list.'),
      h('p', {}, 'Neither source publishes sales figures for most years, so ranks can be compared and copies cannot.'),
      h('h2', {}, 'Genres'),
      HA.famTable(D),
      h('p', {}, 'Each book has one genre, for what it mainly is. Claude classified most books on the annual lists by hand, and the table below shows how often Wikidata agrees. The rest take Wikidata’s genres or Open Library’s subject headings. Books that nothing identifies stay grey.'),
      HA.sourceTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, 'Annual fiction: ', link('https://en.wikipedia.org/wiki/Publishers_Weekly_lists_of_bestselling_novels_in_the_United_States', 'Wikipedia’s Publishers Weekly lists'), ' (CC BY-SA). Cader Books’ separate transcription gives the same book the same rank in 98% of places from 1900 to 1998.'),
        h('li', {}, 'Annual nonfiction: ', link('https://web.archive.org/web/2010/http://www.caderbooks.com/bestintro.html', 'Cader Books’ bestseller lists'), ' to 1998, then ', link('https://lithub.com/here-are-the-biggest-nonfiction-bestsellers-of-the-last-100-years/', 'Literary Hub'), ' to 2017. Both transcribe Publishers Weekly.'),
        h('li', {}, 'Weekly fiction: Jordan Pruett, ', link('https://doi.org/10.18737/CNJV1733p4520220211', 'New York Times Hardcover Fiction Bestsellers (1931–2020)'), ', Post45 Data Collective (CC BY 4.0).'),
        h('li', {}, 'Weekly nonfiction No. 1s, and fiction from 2021: ', link('https://en.wikipedia.org/wiki/Lists_of_The_New_York_Times_number-one_books', 'Wikipedia’s New York Times number ones'), ' (CC BY-SA).'),
        h('li', {}, 'Genres and publication years: ', link('https://www.wikidata.org/', 'Wikidata'), ' and ', link('https://openlibrary.org/', 'Open Library'), '. Pulitzer winners (★): ', link('https://en.wikipedia.org/wiki/Pulitzer_Prize_for_Fiction', 'Wikipedia'), '.')),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ];
  }

  // ── quiz ──────────────────────────────────────────────────────────────────
  // In the quiz archive a book’s author and an author’s book are the staple questions
  // (DECISIONS.md §9 for the method), so those two lead.
  Kit.questions = function (D, opt) {
    const K = HA.quizKit, items = D.items, people = D.entities;
    const quote = (t) => `“${t}”`;
    const booksOf = (p) => p.books.map((i) => items[i]);
    const year = opt.yearOf;
    // A title that names its author gives the answer away ("Phyllis Diller's Housekeeping Hints").
    const tells = (x) => x.authors.some((a) => { const n = people[a].name.split(' ').pop(); return n.length > 2 && x.title.toLowerCase().includes(n.toLowerCase()); });
    const fair = (x) => x.authors.length && !tells(x) && !/^(anonymous|life)$/i.test(x.sub);
    const pool = items.filter((x) => x.sub);
    const near = (x, gap) => pool.filter((o) => o !== x && Math.abs(year(o) - year(x)) <= gap && !o.authors.some((a) => x.authors.includes(a)));
    const wide = (x, gap) => { for (const g of [gap, gap * 2, gap * 4, 400]) { const l = near(x, g); if (l.length >= 12) return l; } return near(x, 400); };
    const authorsNear = (x, gap) => { const out = new Set(); for (const o of wide(x, gap)) for (const a of o.authors) out.add(people[a]); return [...out]; };
    const peak = (p) => { const bs = booksOf(p), t = bs.reduce((u, b) => u + b.fame, 0); return Math.round(bs.reduce((u, b) => u + year(b) * b.fame, 0) / t); };
    const kinds = {
      author: { w: 5, make(c) {
        const x = c.item(fair);
        if (!x) return null;
        const p = people[x.authors[0]];
        const wrong = K.some(K.band(authorsNear(x, 6).filter((q) => / /.test(q.name)), p), 3, K.likeFam(p.fam), (q) => q.name, new Set(x.authors.map((a) => people[a].name)));
        return { kicker: 'Who wrote', prompt: x.title, sub: opt.when(x), subject: x, choices: K.choices(p, wrong, (q) => q.name), reveal: `${x.title}, by ${and(x.authors.map((a) => people[a].name))} · ${D.where(x)}` };
      } },
      book: { w: 4, make(c) {
        const p = c.ent((q) => booksOf(q).some((b) => c.inScope(b) && fair(b)));
        if (!p) return null;
        const x = K.pick(booksOf(p).filter((b) => c.inScope(b) && fair(b)), K.known);
        if (!x) return null;
        const wrong = K.some(K.band(wide(x, 6), x), 3, K.likeFam(x.fam), (o) => o.title.toLowerCase(), new Set([x.title.toLowerCase()]));
        return { kicker: 'Which of these did they write', prompt: p.name, subject: x, choices: K.choices(x, wrong, (o) => o.title, () => '', (o) => (o === x ? '' : o.sub)), reveal: `${x.title} · ${D.where(x)}` };
      } },
      whose: { w: 2, make(c) {
        const p = c.ent((q) => booksOf(q).filter(fair).length >= 3);
        if (!p) return null;
        const bs = booksOf(p).filter(fair).sort((a, b) => b.fame - a.fame).slice(0, 3);
        const wrong = K.some(K.band(authorsNear(bs[0], 10).filter((q) => !q.books.some((b) => p.books.includes(b))), p), 3, K.likeFam(p.fam), (q) => q.name, new Set([p.name]));
        return { kicker: 'Whose books are these', prompt: bs.map((b) => b.title).join(', '), subject: p, entity: true, choices: K.choices(p, wrong, (q) => q.name), reveal: `${p.name}: ${p.sub}` };
      } },
      when: { w: 2, make(c) {
        const x = c.item((b) => year(b) >= 1900);
        if (!x) return null;
        return { kicker: opt.whenKicker(x), prompt: x.title, sub: x.sub, subject: x, year: year(x), ok: opt.okYears(x), tol: [2, 5], reveal: `${opt.when(x)} · ${D.where(x)}` };
      } },
      peak: { w: 1, make(c) {
        const p = c.ent((q) => q.books.length >= 4 && peak(q) >= 1900);
        if (!p) return null;
        const bs = booksOf(p).sort((a, b) => b.fame - a.fame);
        return { kicker: 'When were they at their peak', prompt: p.name, sub: 'The middle of their run of bestsellers', subject: p, entity: true, year: peak(p), tol: [4, 8], reveal: `${p.sub}. Best known: ${bs.slice(0, 2).map((b) => `${b.title} (${year(b)})`).join(', ')}` };
      } },
      yearhit: { w: 2, make(c) {
        const y = c.year();
        if (y == null) return null;
        const list = (D.byPeriod.get(y) || []).map((e) => e.it).filter(c.famOk);
        const tier = c.level === 'deeper' ? list.slice(Math.min(5, list.length >> 1)) : list.slice(0, 10);
        const x = tier.length && K.pick(tier);
        if (!x) return null;
        const far = items.filter((o) => o.annualLike && !D.years(o).some((z) => Math.abs(z - y) <= 2) && Math.abs(year(o) - y) <= 20);
        const wrong = K.some(K.band(far, x), 3, K.likeFam(x.fam), (o) => o.title.toLowerCase(), new Set([x.title.toLowerCase()]));
        return { kicker: String(y), prompt: opt.yearPrompt, subject: x, choices: K.choices(x, wrong, (o) => o.title, (o) => o.sub, (o) => String(year(o))), reveal: `${x.title}: ${opt.inYear(x, y)}` };
      } },
      first: { w: 0.7, make(c) {
        const a = c.item();
        if (!a) return null;
        const b = K.pick(c.top.filter((o) => o !== a && o.title !== a.title && Math.abs(year(o) - year(a)) >= 3 && Math.abs(year(o) - year(a)) <= 25));
        if (!b) return null;
        const [x, y] = year(a) < year(b) ? [a, b] : [b, a];
        const ch = K.shuffle([{ label: x.title, sub: x.sub, reveal: String(year(x)), ok: true }, { label: y.title, sub: y.sub, reveal: String(year(y)), ok: false }]);
        return { kicker: 'Which came first', prompt: opt.firstPrompt, subject: a, choices: ch, reveal: `${x.title} (${year(x)}), then ${y.title} (${year(y)})` };
      } },
    };
    return { kinds, items: pool, ents: people.filter((p) => / /.test(p.name)), yearOf: year, entItems: booksOf };
  };

  HA.questions = HA.questions || {};
  HA.questions.books = function (D) {
    const K = HA.quizKit;
    for (const x of D.items) x.annualLike = x.annual.length > 0 && !x.nonfiction;
    const Q = Kit.questions(D, {
      yearOf: (x) => x.home.p,
      okYears: (x) => [x.home.p, ...x.annual.map((a) => a[0])],
      when: (x) => `Bestseller of ${x.home.p}`,
      whenKicker: () => 'When was this a bestseller',
      yearPrompt: 'Which novel was a bestseller that year?',
      inYear: (x, y) => { const a = x.annual.find((r) => r[0] === y); return `No. ${a ? a[1] : x.home.rank} novel of ${y}`; },
      firstPrompt: 'Which was a bestseller first?',
    });
    Q.kinds.top = { w: 1.5, make(c) {
      const y = c.year();
      const list = y == null ? [] : (D.byPeriod.get(y) || []).filter((e) => c.famOk(e.it));
      if (list.length < 5 || list[0].rank !== 1) return null;
      const x = list[0].it;
      return { kicker: String(y), prompt: 'What was the bestselling novel of the year?', subject: x,
        choices: K.choices(x, K.some(list.slice(1).map((e) => e.it), 3, () => 1, (o) => o.title), (o) => o.title, (o) => o.sub), reveal: `${x.title}, by ${x.sub}, was No. 1 for ${y}` };
    } };
    Q.kinds.pulitzer = { w: 1, make(c) {
      const x = c.item((b) => b.pulitzer);
      if (!x) return null;
      const wrong = K.some(D.items.filter((o) => !o.pulitzer && !o.nonfiction && o.sub && Math.abs(o.home.p - x.home.p) <= 3), 3, K.likeFam(x.fam), (o) => o.title);
      return { kicker: 'Pulitzer Prize for Fiction', prompt: `Which won in ${x.pulitzer}?`, subject: x, choices: K.choices(x, wrong, (o) => o.title, (o) => o.sub), reveal: `${x.title}, by ${x.sub}` };
    } };
    return Q;
  };

  HA.domains.books = { id: 'books', medium: 'books', region: 'us', label: 'Books', dataId: 'books-data', dataUrl: 'data/books.json', build: (raw) => Object.assign(build(raw), { weeks: raw.weeks }) };
})();
