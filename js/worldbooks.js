// World books domain: bestselling fiction in five countries, 2013–2022, added up. There is no
// yearly worldwide book chart, so the label says which countries these are. A panel under the
// Wall holds the other thing "bestselling" can mean: copies sold ever, by decade of publication.
// Items are books, entities are authors. Shared drawers and quiz kinds come from books.js.
(function () {
  const HA = globalThis.HA, h = HA.h, s = HA.s, Kit = HA.booksKit;
  const pts = (rank) => 100 / Math.sqrt(rank);
  const CODES = { France: 'FR', Germany: 'DE', Italy: 'IT', Spain: 'ES', 'United States': 'US' };
  const FIVE = 'France, Germany, Italy, Spain and the United States';

  function build(raw) {
    const fams = raw.fams.map((f, i) => Object.assign({ i }, f, { slot: i < 8 ? i + 1 : 0 }));
    const C = raw.countries;
    const people = raw.authors.map((name, i) => ({ i, name, books: [], weight: 0, fam: -1, src: 0 }));
    const items = raw.books.map(([title, authors, fam, src, nationality, annual, countries, all, published, fame], i) => {
      nationality = [...new Set(nationality.split(/; /))].join(', ');
      const best = annual.length ? annual.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
      const x = { i, title, authors, fam, src, nationality, annual, countries, published: all ? all[0] : published, fame, sub: authors.map((a) => raw.authors[a]).join(', ') };
      if (all) x.all = { year: all[0], sales: all[1], note: all[2], lang: all[3] };
      x.home = best ? { p: best[0], rank: best[1] } : { p: all[0], rank: null };
      x.t0 = x.home.p + 0.5;
      x.weight = (best ? pts(best[1]) : 0) + (all ? all[1] / 4 : 0);
      if (all) x.fame += Math.log2(all[1]) / 2;
      authors.forEach((a) => people[a].books.push(i));
      return x;
    });
    const years = Object.keys(raw.months).map(Number).sort();
    const byPeriod = new Map(years.map((y) => [y, []]));
    for (const x of items) for (const [y, rank, value, cs] of x.annual) byPeriod.get(y).push({ it: x, rank, value, cs });
    for (const l of byPeriod.values()) l.sort((a, b) => a.rank - b.rank);
    const first = years[0], last = years[years.length - 1];
    for (const p of people) {
      const bs = p.books.map((i) => items[i]), charted = bs.filter((b) => b.annual.length);
      p.weight = bs.reduce((t, b) => t + b.weight, 0);
      p.t0 = Math.min(...(charted.length ? charted : bs).flatMap((b) => (b.annual.length ? b.annual.map((a) => a[0] + 0.5) : [b.t0])));
      p.t1 = Math.max(...(charted.length ? charted : bs).flatMap((b) => (b.annual.length ? b.annual.map((a) => a[0] + 0.5) : [b.t0])));
      const tally = new Map();
      for (const b of bs) if (b.fam >= 0) tally.set(b.fam, (tally.get(b.fam) || 0) + b.weight);
      p.fam = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
      p.nationality = bs.find((b) => b.nationality)?.nationality || '';
      p.sub = [p.nationality, HA.plural(bs.length, 'book')].filter(Boolean).join(' · ');
      p.fame = bs.reduce((t, b) => t + b.fame, 0) * 0.3 + Math.max(...bs.map((b) => b.fame));
    }
    const where = (x) => [x.annual.length && `#${x.home.rank} of ${x.home.p}`, x.all && `${x.all.sales} million copies, first published ${x.all.year}`].filter(Boolean).join(' · ');
    const codes = (cs) => cs.map((c) => CODES[C[c]]).join(' ');
    const alltime = items.filter((x) => x.all).sort((a, b) => b.all.sales - a.all.sales);

    const D = {
      id: 'worldbooks', label: 'Books',
      noun: 'book', nouns: 'Books', entityNoun: 'author', entityNouns: 'Authors',
      searchHint: 'Find a book or author',
      subtitle: `Fiction in five countries · ${first} – ${last}`,
      tabs: [['wall', 'Wall'], ['genres', 'Genres'], ['lanes', 'Authors']],
      fams, hasUnknown: items.some((x) => x.fam < 0), srcLabels: raw.srcLabels,
      items, entities: people, countries: C,
      periods: years, byPeriod, periodLabel: String, periodNoun: 'year',
      where, years: (x) => x.annual.map((a) => a[0]),
      tip: (x, e) => `<b>${HA.esc(x.title)}</b><div>${HA.esc(x.sub)}</div><div class="t-sub">${e?.cs ? `#${e.rank} · on the lists in ${HA.esc(Kit.and(e.cs.map((c) => (C[c] === 'United States' ? 'the US' : C[c]))))}` : where(x)}</div>`,
      searchSub: (x) => [x.sub, where(x)].filter(Boolean).join(' · '),
      open: openBook,

      wall: {
        title: 'The Wall', rows: 30, topNs: [10, 20, 30], defaultN: 20,
        blurb: `The year’s biggest novels across five countries: ${FIVE}. Nobody ranks books worldwide by year, so this adds up five monthly top 10s, each counting the same. Letters show where a book charted; colour is genre.`,
        caption: `Top 30 of every year in five countries, ${first}–${last}`,
        partial: (y) => { const n = Math.max(...raw.months[y]); return n < 11 ? `${n} months` : ''; },
        crown: (e) => e.rank === 1,
        value: (e) => codes(e.cs),
        extra: (decade, topN) => allTimePanel(alltime, topN),
      },

      river: {
        title: 'Genre river',
        blurb: 'Each band is a genre’s share of the year’s 30 biggest novels across the five countries, weighted by how high and how long they charted. Of the five, Germany buys the least crime and Spain the most historical fiction.',
        rows: years.map((y) => {
          const v = new Array(fams.length + 1).fill(0);
          for (const e of byPeriod.get(y)) v[e.it.fam < 0 ? fams.length : e.it.fam] += e.value;
          const t = v.reduce((a, b) => a + b, 0) || 1;
          return { p: y, label: String(y), start: true, v: v.map((x) => x / t) };
        }),
        defaultPeriod: 2017,
        panelNote: () => 'Shares are of the points earned by the year’s top 30.',
      },

      lanes: {
        title: 'Author lanes',
        blurb: `The 40 novelists who charted highest and longest across ${FIVE}. Each dot is a book in a year’s top 30: big dots made the top 10, ringed dots were No. 1. Tap a name for the books and where they sold.`,
        ids: () => people.map((p) => [p.i, p.books.reduce((t, b) => t + items[b].annual.reduce((u, a) => u + a[2], 0), 0)]).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([i]) => i)
          .sort((a, b) => people[a].t0 - people[b].t0 || people[b].weight - people[a].weight),
        marks: (i) => {
          // Two books in one year sit side by side.
          const at = new Map();
          return people[i].books.flatMap((b) => items[b].annual.map(([y, rank]) => {
            const n = at.get(y) || 0; at.set(y, n + 1);
            return { t: y + 0.5 + n * 0.16, rank, it: items[b], entry: byPeriod.get(y).find((e) => e.it === items[b]) };
          }));
        },
        extent: [first, last + 1],
      },
      entityPage: authorPage,
      links: Kit.links,
      about: () => about(D, raw, alltime),
    };
    return D;
  }

  // Copies sold ever, on Wikipedia's estimates. A different measure, so it sits apart.
  function allTimePanel(list, n) {
    const groups = new Map();
    for (const x of list) { const d = x.all.year < 1900 ? 0 : Math.floor(x.all.year / 10) * 10; if (!groups.has(d)) groups.set(d, []); groups.get(d).push(x); }
    return h('div', { style: { marginTop: '28px' } },
      h('div', { class: 'view-head' }, h('div', {},
        h('h2', { class: 'section-h' }, 'Bestselling books ever'),
        h('p', {}, 'Books reported to have sold at least ten million copies worldwide, in any language, by the decade they first came out. These are estimates gathered on Wikipedia, some of them generous. Scripture, political texts and series sold as sets are left out.'))),
      h('div', { class: 'scroll-x' }, h('div', { class: 'decade-grid' }, [...groups].sort((a, b) => a[0] - b[0]).map(([d, xs]) => h('div', { class: 'year-col' },
        h('h3', {}, d ? `${d}s` : 'Before 1900'),
        h('div', { class: 'tiles' }, xs.slice(0, n).map((x, k) => h('button', {
          class: 'tile' + (x.fam < 0 ? ' unknown' : '') + (HA.lit(x.fam) ? '' : ' dim'), style: { '--c': HA.famVar(x.fam) }, title: `${x.title} — ${x.sub}`, onclick: () => openBook(x),
        }, h('span', { class: 'rk' }, k + 1), h('span', { class: 'tt' }, x.title), h('span', { class: 'ar' }, `${x.all.sales}M · ${x.sub}`)))))))));
  }

  function openBook(x) {
    const C = HA.D.countries;
    HA.openDrawer(
      ...HA.drawerHead(x, x.title, [x.published && `first published ${x.published}`, x.all && x.all.lang !== 'English' && `in ${x.all.lang}`].filter(Boolean).join(' ')),
      Kit.authorButtons(x),
      h('div', { class: 'd-stats' },
        x.annual.length ? HA.stat('#' + x.home.rank, `novel of ${x.home.p}, five countries`) : null,
        x.countries.length ? HA.stat(x.countries.length, x.countries.length === 1 ? 'country’s list' : 'countries’ lists') : null,
        x.all ? HA.stat(`${x.all.sales}M`, 'copies ever, estimated') : null),
      x.countries.length > 0 && h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Where it charted'),
        h('table', { class: 'song-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Country'), h('th', { class: 'n' }, 'Best rank'), h('th', { class: 'n' }, 'Months in top 10'))),
          h('tbody', {}, x.countries.map(([c, best, n]) => h('tr', {}, h('td', {}, C[c]), h('td', { class: 'n' }, '#' + best), h('td', { class: 'n' }, n)))))),
      x.annual.length > 1 && h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Year by year'), h('div', { class: 'tag-list' }, x.annual.map(([y, r]) => h('span', { class: 'tag' }, `${y}: #${r}`)))),
      x.nationality && h('p', { class: 'note' }, `Author’s nationality: ${x.nationality}`),
      h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Look it up'), Kit.links(x)));
  }

  function authorPage(i, rerender, width) {
    const D = HA.D, p = D.entities[i], pal = HA.palette(), C = D.countries;
    const bs = p.books.map((b) => D.items[b]).sort((a, b) => a.home.p - b.home.p);
    const dots = bs.flatMap((b) => b.annual.map(([y, r]) => ({ b, y, r })));
    const W = Math.max(320, width), H = W < 600 ? 240 : 300, pad = { l: 34, r: 16, t: 28, b: 24 };
    const y0 = D.periods[0] - 0.5, y1 = D.periods[D.periods.length - 1] + 0.5;
    const X = (y) => pad.l + ((y - y0) / (y1 - y0)) * (W - pad.l - pad.r), Y = (r) => pad.t + ((Math.sqrt(r) - 1) / (Math.sqrt(30) - 1)) * (H - pad.t - pad.b);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Books by ${p.name} by year and rank` });
    const ax = s('g', { class: 'axis grid' });
    for (const r of [1, 5, 10, 20, 30]) ax.append(s('line', { x1: pad.l, x2: W - pad.r, y1: Y(r), y2: Y(r) }), s('text', { x: pad.l - 6, y: Y(r) + 4, 'text-anchor': 'end' }, '#' + r));
    for (const y of D.periods) if (W >= 600 || y % 2) ax.append(s('text', { x: X(y), y: H - 6, 'text-anchor': 'middle' }, String(y)));
    svg.append(ax);
    const placed = [];
    for (const { b, y, r } of [...dots].sort((a, c) => c.r - a.r)) {
      const c = s('circle', { cx: X(y), cy: Y(r), r: r === 1 ? 6.5 : r <= 10 ? 5 : 3.5, fill: HA.famColour(pal, b.fam), stroke: r === 1 ? pal.ink : pal.surface, 'stroke-width': 1.5, opacity: HA.lit(b.fam) ? 1 : 0.2, style: 'cursor:pointer' });
      HA.bindTip(c, () => D.tip(b, D.byPeriod.get(y).find((e) => e.it === b)), () => openBook(b));
      svg.append(c);
    }
    for (const { b, y, r } of [...dots].sort((a, c) => a.r - c.r)) {
      const t = b.title.length > 24 ? b.title.slice(0, 23) + '…' : b.title, w = t.length * 6, lx = Math.max(pad.l + w / 2, Math.min(W - 4 - w / 2, X(y))), ly = Y(r) - 9;
      const box = [lx - w / 2, ly - 11, lx + w / 2, ly + 2];
      if (placed.some((q) => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue;
      placed.push(box);
      svg.append(s('text', { class: 'peak-label', x: lx, y: ly, 'text-anchor': 'middle', 'pointer-events': 'none' }, t));
    }
    const places = [...new Set(bs.flatMap((b) => b.countries.map((c) => c[0])))].sort();
    return h('div', {},
      h('div', { class: 'artist-head' },
        h('div', {}, h('div', { class: 'd-fam' }, HA.swatch(p.fam), p.fam >= 0 ? D.fams[p.fam].label : 'Genre unknown'), h('h1', {}, p.name)),
        h('div', { class: 'stats' },
          p.nationality && HA.stat(p.nationality, 'nationality'),
          HA.stat(bs.length, bs.length === 1 ? 'book' : 'books'),
          HA.stat(places.map((c) => CODES[C[c]]).join(' ') || '–', 'where they charted'),
          HA.stat(dots.length ? '#' + Math.min(...dots.map((d) => d.r)) : '–', 'best year'))),
      dots.length > 0 && h('div', { class: 'traj-wrap' },
        h('div', { class: 'mosaic-cap' }, h('span', { class: 'label-sm' }, 'Rank by year across the five countries'), h('span', { class: 'note' }, 'Only a year’s top 30 is shown.')),
        h('div', { class: 'traj' }, svg)),
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Year'), h('th', {}, 'Book'), h('th', {}, 'Charted in'), h('th', { class: 'n' }, 'Best rank'), h('th', { class: 'n' }, 'Copies ever'))),
        h('tbody', {}, bs.map((b) => h('tr', { class: 'row', onclick: () => openBook(b), style: { opacity: HA.lit(b.fam) ? 1 : 0.35 } },
          h('td', { class: 'num', style: { color: 'var(--muted)' } }, b.home.p),
          h('td', {}, HA.swatch(b.fam, { marginRight: '8px' }), b.title),
          h('td', {}, b.countries.map(([c]) => CODES[C[c]]).join(' ')),
          h('td', { class: 'n' }, b.home.rank ? '#' + b.home.rank : ''),
          h('td', { class: 'n' }, b.all ? `${b.all.sales}M` : '')))))));
  }

  function about(D, raw, alltime) {
    const link = HA.extLink, charted = D.items.filter((x) => x.annual.length).length;
    return [
      h('p', {}, `Nobody publishes a yearly bestseller list for the whole world, so this is the closest open data allows: ${charted} novels that sold in ${FIVE} between ${D.periods[0]} and ${D.periods[D.periods.length - 1]}, and ${alltime.length} books said to have sold ten million copies or more since they came out.`),
      h('h2', {}, 'What counts as a hit'),
      h('p', {}, h('b', {}, 'The yearly ranking. '), 'Each month a book spends at rank r in one country’s fiction top 10 earns 100 ÷ √r points, the same points the music charts use. The five countries are added with equal weight, so France counts as much as the much larger United States, and a book that led one country all year can outrank one that did fairly well in several. It says how widely and how long a novel charted, not how many copies it sold.'),
      h('p', {}, 'It is five rich, Western markets. China, Japan, India, Britain, Latin America and Africa are not in it. The source has scattered months for 40 other countries, too few to rank a year. Each list is one snapshot a month; the record starts in June 2013, a few months are missing, and it stops in December 2022. Titles are in English, sometimes translated by the source when no English edition exists.'),
      h('p', {}, h('b', {}, 'Bestselling books ever. '), 'Wikipedia’s list of single books with a published claim of ten million copies or more. The figures come from publishers, authors and the press, were made at different times, and a few cover one country only. Famous books with no solid figure, Don Quixote and The Lord of the Rings among them, are missing, as are religious and political books. Treat the order as rough.'),
      h('h2', {}, 'Genres'),
      HA.famTable(D),
      h('p', {}, 'Each book has one genre, for what it mainly is. Claude classified most of the recent novels by hand, since many never appeared in English and have no open label; the rest come from Wikidata, Wikipedia and Open Library. Books that nothing identifies stay grey.'),
      HA.sourceTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, 'Yearly ranking: Sean DiLeonardi, Becca Cohen and Dan Sinykin, ', link('https://doi.org/10.18737/386521', 'International Bestsellers'), ', Post45 Data Collective (CC BY 4.0), gathered from Publishing Trends and the New York Times.'),
        h('li', {}, 'Bestselling books ever: ', link('https://en.wikipedia.org/wiki/List_of_best-selling_books', 'Wikipedia, List of best-selling books'), ' (CC BY-SA).'),
        h('li', {}, 'Genres: ', link('https://www.wikidata.org/', 'Wikidata'), ' and ', link('https://openlibrary.org/', 'Open Library'), '.')),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ];
  }

  HA.questions = HA.questions || {};
  HA.questions.worldbooks = function (D) {
    const K = HA.quizKit;
    for (const x of D.items) x.annualLike = x.annual.length > 0;
    const Q = Kit.questions(D, {
      yearOf: (x) => (x.all ? x.all.year : x.home.p),
      okYears: (x) => [x.all ? x.all.year : x.home.p, ...x.annual.map((a) => a[0])],
      when: (x) => (x.all ? `First published ${x.all.year}` : `Bestseller of ${x.home.p}`),
      yearPrompt: 'Which novel was a bestseller in Europe and the US that year?',
      inYear: (x, y) => `No. ${x.annual.find((r) => r[0] === y)?.[1] ?? x.home.rank} of ${y} across the five countries`,
      firstPrompt: 'Which came out first?',
    });
    // The year slider spans the ten chart years, so an older book would sit at its very end.
    // Publication years are asked as four choices instead.
    delete Q.kinds.when; delete Q.kinds.peak;
    Q.kinds.published = { w: 2, make(c) {
      const x = c.item((b) => b.all && b.all.year >= 1850);
      if (!x) return null;
      const y = x.all.year, gap = y < 1920 ? 25 : 14, now = D.periods[D.periods.length - 1];
      const below = 1 + K.rnd(3), offs = [-3, -2, -1, 1, 2, 3].filter((k) => (k < 0 ? -k <= below : k <= 3) && y + k * gap <= now - 2);
      const wrong = K.shuffle(offs).slice(0, 3).map((k) => y + k * gap + K.rnd(5) - 2);
      if (wrong.length < 3) return null;
      return { kicker: 'When was it first published', prompt: x.title, sub: x.sub, subject: x, choices: K.choices(y, wrong, String), reveal: `${x.title} came out in ${y}` };
    } };
    const langs = [...new Set(D.items.filter((x) => x.all).map((x) => x.all.lang))];
    Q.kinds.language = { w: 1.5, make(c) {
      const x = c.item((b) => b.all && b.all.lang !== 'English');
      if (!x) return null;
      const wrong = K.shuffle(langs.filter((l) => l !== x.all.lang)).slice(0, 3);
      return { kicker: 'What language was it written in', prompt: x.title, sub: x.sub, subject: x, choices: K.choices(x.all.lang, wrong, (l) => l), reveal: `${x.title} came out in ${x.all.lang} in ${x.all.year}` };
    } };
    Q.kinds.sold = { w: 1.5, make(c) {
      const x = c.item((b) => b.all && b.all.sales >= 20);
      if (!x) return null;
      const wrong = K.some(D.items.filter((o) => o.all && o.all.sales <= x.all.sales * 0.6), 3, K.known, (o) => o.title);
      return { kicker: 'Copies sold ever', prompt: 'Which of these is said to have sold the most?', subject: x, choices: K.choices(x, wrong, (o) => o.title, (o) => o.sub, (o) => `${o.all.sales} million`), reveal: `${x.title}: about ${x.all.sales} million copies` };
    } };
    return Q;
  };

  HA.domains.worldbooks = { id: 'worldbooks', medium: 'books', region: 'world', label: 'Books', dataId: 'worldbooks-data', dataUrl: 'data/worldbooks.json', build };
})();
