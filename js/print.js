// Print domains: the best-selling US magazines by year, and (js/worldprint.js)
// the world's best-selling daily papers. A title recurs from year to year, so
// as with TV shows the publications are both the items and the lanes. Years no
// source covers are left as gaps, never filled in.
(function () {
  const HA = globalThis.HA, h = HA.h, s = HA.s;
  const pts = (rank) => 100 / Math.sqrt(rank);
  const copies = (n) => (n >= 9.95e6 ? (n / 1e6).toFixed(1) : (n / 1e6).toFixed(2)) + 'M';
  const NOTES = {
    a: 'A six-month figure printed in an almanac; the audit archive has no record of this title.',
    p: 'The publisher’s own round figure. The magazine carried no ads then, so nobody audited it.',
  };

  // What both print domains share. `o` holds each one's wording.
  HA.printDomain = function (raw, o) {
    const fams = raw.fams.map((f, i) => Object.assign({ i }, f, { slot: i + 1 }));
    const years = raw.years, info = new Map(years.map((y) => [y.y, y]));
    const byPeriod = new Map(years.map((y) => [y.y, []]));
    const items = raw.mags.map(([name, kind, fam, wiki, rows], i) => {
      const runs = rows.map(([yi, rank, n, src, note]) => ({ p: years[yi].y, rank, n, src: raw.sources[src], note: NOTES[note] || note }));
      let best = runs[0], peak = runs[0];
      for (const r of runs) { if (r.rank < best.rank) best = r; if (r.n > peak.n) peak = r; }
      const x = {
        i, title: name, name, sub: kind, fam, src: fam < 0 ? 0 : 1, wiki, runs, slots: runs, peak,
        home: { p: best.p, rank: best.rank },
        first: runs[0].p, last: runs[runs.length - 1].p, t0: runs[0].p, t1: runs[runs.length - 1].p,
        weight: runs.reduce((t, r) => t + pts(r.rank), 0),
        no1: runs.filter((r) => r.rank === 1).length,
        top10: runs.filter((r) => r.rank <= 10).length,
      };
      x.fame = o.fame(x, fams);
      for (const r of runs) byPeriod.get(r.p).push({ it: x, rank: r.rank, value: r.n, run: r });
      return x;
    });
    for (const list of byPeriod.values()) list.sort((a, b) => a.rank - b.rank);
    const periods = years.map((y) => y.y), first = periods[0], last = periods[periods.length - 1];

    // The river is drawn in steps, one per listed year, with blank stretches
    // where there is no list, so nothing is drawn between years as if known.
    // Rows are evenly spaced and joined up, so many per year keep the steps sharp.
    const rows = [];
    for (let y = first; y <= last; y++) {
      const v = new Array(fams.length + 1).fill(0), list = (byPeriod.get(y) || []).slice(0, o.depth);
      for (const e of list) v[e.it.fam < 0 ? fams.length : e.it.fam] += e.value;
      const t = v.reduce((a, b) => a + b, 0) || 1, share = v.map((x) => x / t);
      for (let k = 0; k < 12; k++) rows.push({ p: y, label: list.length ? String(y) : `${y}: no list found`, start: k === 0, v: share });
    }

    const D = Object.assign({
      fams, items, entities: items, entitiesAreItems: true, periods, byPeriod, info,
      hasUnknown: items.some((x) => x.fam < 0),
      periodLabel: String, periodNoun: 'year',
      tip: (x, e) => `<b>${HA.esc(x.title)}</b><div>${HA.esc(x.sub)}</div><div class="t-sub">${e ? `#${e.rank} in ${e.run.p}, ${copies(e.value)} copies · ` : ''}most copies ${copies(x.peak.n)} in ${x.peak.p}</div>`,
      searchSub: (x) => `${x.sub} · ${x.first}${x.last > x.first ? '–' + x.last : ''} · best #${x.home.rank}`,
      open: (x) => openTitle(x, o),
      entityPage: (i, rerender, width) => titlePage(i, width, o),
      links: (x) => links(x, o),
    }, o.meta(items, periods));
    D.wall = Object.assign({
      title: 'The Wall', crown: (e) => e.rank === 1, value: (e) => copies(e.value),
      partial: (p) => (info.get(p)?.missing || info.get(p)?.partial ? 'partial' : ''),
    }, o.wall(periods, info));
    D.river = Object.assign({ rows }, o.river(info));
    D.lanes = Object.assign({
      ids: () => {
        const ids = new Set();
        for (let d = Math.floor(first / 10) * 10; d <= last; d += 10) {
          const tally = items.map((x) => [x.i, x.runs.filter((r) => r.p >= d && r.p < d + 10).reduce((t, r) => t + pts(r.rank), 0)]);
          tally.sort((a, b) => b[1] - a[1]).slice(0, o.perDecade).forEach(([i, w]) => w > 0 && ids.add(i));
        }
        return [...ids].sort((a, b) => items[a].first - items[b].first || items[a].home.rank - items[b].home.rank);
      },
      marks: (i) => items[i].runs.map((r) => ({ t: r.p, rank: r.rank, it: items[i], entry: byPeriod.get(r.p).find((e) => e.it === items[i]) })),
      extent: [first - 0.5, last + 1],
    }, o.lanes);
    D.about = () => o.about(D, raw);
    return D;
  };

  function links(x, o) {
    const q = encodeURIComponent(`${x.title} ${o.searchWord}`);
    return h('div', { class: 'listen' },
      h('a', { href: x.wiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(x.wiki.replace(/ /g, '_'))}` : `https://en.wikipedia.org/w/index.php?search=${q}`, target: '_blank', rel: 'noopener' }, 'Wikipedia ↗'),
      h('a', { href: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${x.title} ${o.imageWord} ${x.peak.p}`)}`, target: '_blank', rel: 'noopener' }, o.imageLabel),
      h('a', { href: `https://archive.org/search?query=${encodeURIComponent(x.title)}&and%5B%5D=mediatype%3A%22texts%22`, target: '_blank', rel: 'noopener' }, 'Internet Archive ↗'));
  }

  // One bar per listed year. Bars, not a line: a line would imply the years between.
  function bars(x, width, height, big) {
    const D = HA.D, ps = D.periods, max = x.peak.n;
    const pad = { l: 34, r: 8, t: big ? 14 : 8, b: 20 };
    const p0 = Math.max(ps[0], Math.min(x.first - 1, x.last - 14)) - 0.5, p1 = Math.min(ps[ps.length - 1], Math.max(x.last + 1, x.first + 14)) + 0.5;
    const X = (p) => pad.l + ((p - p0) / (p1 - p0)) * (width - pad.l - pad.r);
    const Y = (n) => pad.t + (1 - n / max) * (height - pad.t - pad.b);
    const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Copies of ${x.title} sold, by year` });
    const grid = s('g', { class: 'grid axis' });
    const unit = [0.25, 0.5, 1, 2, 5, 10].find((u) => max / 1e6 / u <= 4.5) || 10;
    for (let v = 0; v <= max / 1e6; v += unit) grid.append(s('line', { x1: pad.l, x2: width - pad.r, y1: Y(v * 1e6), y2: Y(v * 1e6) }), s('text', { x: pad.l - 5, y: Y(v * 1e6) + 4, 'text-anchor': 'end' }, v ? v + 'M' : '0'));
    const step = HA.yearStep(p1 - p0);
    for (let p = Math.ceil(p0 / step) * step; p <= p1; p += step) grid.append(s('text', { x: X(p), y: height - 4, 'text-anchor': 'middle' }, String(p)));
    svg.append(grid);
    const w = Math.max(2, Math.min(26, X(1) - X(0) - 1.5));
    for (const r of x.runs) {
      const b = s('rect', { x: X(r.p) - w / 2, y: Y(r.n), width: w, height: Math.max(1, Y(0) - Y(r.n)), fill: HA.famVar(x.fam) });
      HA.bindTip(b, () => `<b>${r.p}: ${copies(r.n)} copies</b><div class="t-sub">#${r.rank}</div>`);
      svg.append(b);
    }
    return svg;
  }

  function openTitle(x, o) {
    HA.openDrawer(
      ...HA.drawerHead(x, x.title, x.sub),
      h('div', { class: 'd-acts' }, h('button', { onclick: () => HA.showEntity(x.i) }, 'Every year and its source →')),
      h('div', { class: 'd-stats' },
        HA.stat(copies(x.peak.n), `copies at most, in ${x.peak.p}`),
        HA.stat('#' + x.home.rank, `best, in ${x.home.p}`),
        HA.stat(x.runs.length, `${x.runs.length === 1 ? 'list' : 'lists'} it made`),
        HA.stat(x.last > x.first ? `${x.first}–${String(x.last).slice(-2)}` : x.first, 'first to last listed')),
      h('div', { class: 'label-sm' }, o.chart),
      h('div', { class: 'd-run' }, bars(x, 360, 150, false)),
      h('p', { class: 'note' }, o.gapNote),
      h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Look it up'), links(x, o)));
  }

  function titlePage(i, width, o) {
    const D = HA.D, x = D.items[i], W = Math.max(320, width);
    return h('div', {},
      h('div', { class: 'artist-head' },
        h('div', {}, h('div', { class: 'd-fam' }, HA.swatch(x.fam), x.fam >= 0 ? D.fams[x.fam].label : 'Genre unknown', h('span', { class: 'note' }, ' · ' + D.srcLabels[x.src])), h('h1', {}, x.title), h('p', { class: 'note' }, x.sub)),
        h('div', { class: 'stats' },
          HA.stat(copies(x.peak.n), `copies at most, in ${x.peak.p}`),
          HA.stat('#' + x.home.rank, `best, in ${x.home.p}`),
          HA.stat(x.top10, `${o.unit(x.top10)} in the top 10`),
          HA.stat(x.no1, `${o.unit(x.no1)} at #1`))),
      h('div', { class: 'traj-wrap' },
        h('div', { class: 'mosaic-cap' }, h('span', { class: 'label-sm' }, o.chart), h('span', { class: 'note' }, o.gapNote)),
        h('div', { class: 'traj' }, bars(x, W, W < 600 ? 220 : 280, true))),
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Year'), h('th', { class: 'n' }, 'Rank'), h('th', { class: 'n' }, 'Copies'), h('th', {}, 'Source'))),
        h('tbody', {}, x.runs.map((r) => h('tr', {},
          h('td', { class: 'num' }, String(r.p)),
          h('td', { class: 'n' }, '#' + r.rank),
          h('td', { class: 'n' }, r.n.toLocaleString()),
          h('td', {}, HA.extLink(r.src[1], r.src[0]), h('div', { class: 'note' }, r.note || D.info.get(r.p).basis.split('; titles')[0]))))))),
      h('div', { style: { marginTop: '12px' } }, links(x, o)));
  }
  HA.printCopies = copies;

  // ── US magazines ───────────────────────────────────────────────────────────
  const CLUBS = 'Membership';
  const US = {
    depth: 30, perDecade: 10, searchWord: 'magazine', imageWord: 'magazine cover', imageLabel: 'Covers ↗',
    chart: 'Copies per issue, by year', unit: (n) => (n === 1 ? 'year' : 'years'),
    gapNote: 'Blank years have no list, or the title sold too few to make it.',
    // Known by how high and how long it ranked; membership magazines are widely
    // mailed but seldom talked about.
    fame: (x, fams) => ((x.no1 ? 3 : x.top10 ? 2 : 0.4) + 0.08 * x.runs.length) * (x.fam < 0 ? 0.05 : fams[x.fam].label === CLUBS ? 0.2 : 1),
    meta: (items, ps) => ({
      id: 'print', label: 'Print', noun: 'magazine', nouns: 'Magazines', entityNoun: 'magazine', entityNouns: 'Magazines',
      searchHint: 'Find a magazine',
      subtitle: `Best-selling US magazines · ${ps[0]} – ${ps[ps.length - 1]}, with gaps`,
      tabs: [['wall', 'Wall'], ['genres', 'Genres'], ['lanes', 'Magazines']],
      srcLabels: ['No genre data', 'Genre classified by Claude'],
    }),
    wall: (ps) => ({
      rows: 30, topNs: [10, 20, 30], defaultN: 20,
      blurb: 'The magazines that sold the most copies of each issue. Reader’s Digest leads for decades with Life behind it, TV Guide edges past it around 1979, and since the late 1980s the biggest magazines come with an AARP card. No open list was found for 1973–78, 2014–15, 2017–22 or 2024, so those columns are missing.',
      caption: `Top 30 of ${ps.length} years, ${ps[0]} – ${ps[ps.length - 1]}`,
    }),
    river: (info) => ({
      title: 'Genre river',
      blurb: 'Each band is a genre’s share of all the copies sold by the year’s top magazines. Blank stretches are years with no list.',
      defaultPeriod: 1957,
      panelNote: (p) => {
        const y = info.get(p);
        if (!y) return `No open list was found for ${p}.`;
        return `${y.basis}.${y.missing ? ` Not in the source: ${y.missing.join(', ')}.` : ''} Shares are of copies sold.`;
      },
    }),
    lanes: {
      title: 'Magazine lanes',
      blurb: 'The ten biggest magazines of each decade, ordered by when they first appear. Each dot is a year in the top 30: big dots are top 10, ringed dots sold the most. Tap a name for its copies year by year.',
    },
    about: aboutUS,
  };

  function aboutUS(D, raw) {
    const partial = raw.years.filter((y) => y.missing && y.y < 1973);
    const link = HA.extLink;
    return [
      h('p', {}, `The magazine side holds the top sellers of ${raw.years.length} years between ${D.periods[0]} and ${D.periods[D.periods.length - 1]}: ${D.items.length} titles. Every figure on a magazine’s page links to the page it came from.`),
      h('h2', {}, 'What is counted'),
      h('p', {}, 'Circulation: the average number of copies of one issue that were paid for, as audited by the Audit Bureau of Circulations (now the Alliance for Audited Media). It is not readers, and not a year’s total: a weekly selling 5 million prints far more paper than a monthly selling 5 million. Recent figures include digital copies, and the lists from 2016 on give total circulation, which adds verified free copies.'),
      h('p', {}, 'Left out: comics and pulps, which were audited only as whole publishers’ groups; Sunday newspaper supplements such as Parade, except where a source ranks them as magazines; and farm papers.'),
      h('h2', {}, 'Where the record is thin'),
      h('ul', {},
        h('li', {}, 'Missing years: 1973–78, 2014, 2015, 2017–22 and 2024. Nothing is estimated for them.'),
        h('li', {}, `Partial years: ${partial[0].y}–${partial[partial.length - 1].y}. The archive behind them lacks ${partial[partial.length - 1].missing.join(', ')}, all big sellers in the 1950s, and Family Circle until 1963. Their lists stop at about 20 titles, and ranks below the top few run a little high.`),
        h('li', {}, 'Reader’s Digest before 1954 is the publisher’s own round number. It took no ads, so it was not audited.'),
        h('li', {}, '1980–94 covers only magazines the bureau audited, so the National Enquirer is missing until 1985 and Consumer Reports throughout. 1995–97 leaves out the AARP Bulletin, which sold about 20 million on either side.'),
        h('li', {}, '1998 and 2005 come from the comparison column of the next year’s table. 2012 on comes from Wikipedia’s copies of the audit list; its 2017 edition repeated the 2016 numbers, so it is not used.')),
      h('h2', {}, 'Genres'),
      HA.famTable(D),
      h('p', {}, 'Each title was placed by Claude from general knowledge, by what it mainly was. AARP The Magazine includes its earlier life as Modern Maturity, and Town Journal its years as Pathfinder.'),
      HA.sourceTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, '1947–72: ', link('https://doi.org/10.17605/OSF.IO/533CK', 'Circulating American Magazines'), ' by Brooks Hefner and Edward Timke, issue-by-issue audit records, ', link('https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0'), '. Shown here as yearly averages.'),
        h('li', {}, '1947–60, titles missing from that archive: tables in the Information Please Almanac and the World Almanac, read from scans at the Internet Archive.'),
        h('li', {}, '1979: the Folio 400. 1980–94: the ABC Magazine Trend Report. 1995–97: Advertising Age’s top 200. All read from scans at the Internet Archive.'),
        h('li', {}, '1998–2011: the Magazine Publishers of America’s tables, from the Wayback Machine.'),
        h('li', {}, '2012, 2013, 2016, 2023, 2025: ', link('https://en.wikipedia.org/wiki/List_of_magazines_by_circulation', 'Wikipedia, List of magazines by circulation'), ' (CC BY-SA 4.0), citing the Alliance for Audited Media.')),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ];
  }

  HA.domains.print = { id: 'print', medium: 'print', region: 'us', label: 'Print', dataId: 'print-data', dataUrl: 'data/print.json', build: (raw) => HA.printDomain(raw, US) };

  // ── quiz ───────────────────────────────────────────────────────────────────
  HA.questions.print = function (D) {
    const K = HA.quizKit, mags = D.items;
    const at = (x, y) => x.runs.find((r) => r.p === y);
    const span = (x) => (x.first === x.last ? String(x.first) : `${x.first}–${x.last}`);
    const peakText = (x) => `most copies ${copies(x.peak.n)}, in ${x.peak.p}`;
    const kinds = {
      name: { w: 3, make(c) {
        const x = c.item((m) => m.fam >= 0);
        if (!x) return null;
        // Wrong answers are a different sort of magazine, so the description settles it.
        const wrong = K.some(K.band(mags.filter((m) => m !== x && m.sub !== x.sub && m.fam >= 0 && !(m.fam === x.fam && m.sub.split(' ')[0] === x.sub.split(' ')[0])), x), 3, K.likeFam(x.fam), (m) => m.title);
        return { kicker: 'Name the magazine', prompt: `${x.sub[0].toUpperCase()}${x.sub.slice(1)}. Sold ${copies(x.peak.n)} copies an issue in ${x.peak.p}`, subject: x,
          choices: K.choices(x, wrong, (m) => m.title, () => '', (m) => m.sub), reveal: `${x.title}, ${x.sub}: ${peakText(x)}` };
      } },
      most: { w: 2.5, make(c) {
        const y = c.year();
        if (y == null) return null;
        const list = D.byPeriod.get(y).filter((e) => e.it.fam >= 0), mine = list.filter((e) => c.famOk(e.it));
        const e = K.pick((c.level === 'deeper' ? mine.slice(3) : mine).slice(0, 12), (r) => r.it.fame);
        if (!e) return null;
        const wrong = K.some(list.filter((r) => r.value < e.value * 0.93), 3, (r) => K.likeFam(e.it.fam)(r.it), (r) => r.it.title);
        return { kicker: String(y), prompt: 'Which sold the most copies?', subject: e.it,
          choices: K.choices(e, wrong, (r) => r.it.title, () => '', (r) => copies(r.value)), reveal: `${e.it.title} sold ${copies(e.value)} an issue in ${y}, No. ${e.rank} on the list` };
      } },
      peak: { w: 1.5, make(c) {
        // Only where the height is inside a long run, not at the edge of the record.
        const x = c.item((m) => m.fam >= 0 && m.runs.length >= 6 && at(m, m.peak.p - 1) && at(m, m.peak.p + 1));
        if (!x) return null;
        return { kicker: 'When was its height', prompt: x.title, sub: `Of the years listed here, when did it sell the most copies? (${x.sub})`, subject: x, year: x.peak.p, tol: [4, 9],
          reveal: `${x.title}: ${peakText(x)}` };
      } },
      yearhit: { w: 1.5, make(c) {
        const y = c.year();
        if (y == null) return null;
        const list = D.byPeriod.get(y).map((e) => e.it).filter((m) => c.famOk(m) && m.fam >= 0);
        const x = K.pick(c.level === 'deeper' ? list.slice(5) : list.slice(0, 12));
        if (!x) return null;
        const wrong = K.some(K.band(mags.filter((m) => m.fam >= 0 && m !== x && !at(m, y) && (m.first > y + 5 || m.last < y - 5)), x), 3, K.likeFam(x.fam), (m) => m.title);
        return { kicker: String(y), prompt: 'Which of these was one of the best-selling magazines that year?', subject: x,
          choices: K.choices(x, wrong, (m) => m.title, () => '', (m) => `listed ${span(m)}`), reveal: `${x.title} was No. ${at(x, y).rank} in ${y}, selling ${copies(at(x, y).n)}` };
      } },
      first: { w: 0.8, make(c) {
        const a = c.item((m) => m.fam >= 0 && m.runs.length >= 4);
        if (!a) return null;
        const b = K.pick(mags.filter((m) => m !== a && m.fam >= 0 && m.runs.length >= 4 && Math.abs(m.peak.p - a.peak.p) >= 8), K.known);
        if (!b) return null;
        const [x, y] = a.peak.p < b.peak.p ? [a, b] : [b, a];
        return { kicker: 'Which came first', prompt: 'Which hit its best sales first?', subject: a,
          choices: K.shuffle([[x, true], [y, false]].map(([m, ok]) => ({ label: m.title, sub: m.sub, reveal: String(m.peak.p), ok }))), reveal: `${x.title} (${x.peak.p}), then ${y.title} (${y.peak.p})` };
      } },
    };
    return { kinds, items: mags, ents: [], yearOf: (x) => x.home.p, years: (x) => x.runs.map((r) => r.p) };
  };
})();
