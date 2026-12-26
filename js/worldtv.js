// World TV domain: Netflix's weekly global Top 10s, from the first in mid-2021.
// There is no worldwide TV rating, so this is one service's audience and says so.
// A series sits in every year it charted, ranked by the hours viewed in its Top 10
// weeks. Series are both the items and the entities. Periods are years, since the
// shared views count in decades; the quarters, months and weeks inside them feed
// the wall's second panel, the river and the No. 1s.
(function () {
  const HA = globalThis.HA, h = HA.h, s = HA.s;
  const pts = (rank) => 100 / Math.sqrt(rank);
  const hrs = (v) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e7 ? `${Math.round(v / 1e6)}M` : `${(v / 1e6).toFixed(1)}M`);
  const and = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1] : xs[0]);

  function build(raw) {
    const fams = raw.fams.map((f, i) => Object.assign({ i }, f, { slot: i < 8 ? i + 1 : 0 }));
    const W = raw.weeks; // each is the Sunday the week ended
    const yearOf = W.map((d) => +d.slice(0, 4)), monthOf = W.map((d) => d.slice(0, 7));
    const qOf = W.map((d) => `${d.slice(0, 4)}-${Math.floor((+d.slice(5, 7) - 1) / 3)}`);
    const shows = raw.shows.map(([title, english, lang, countries, guess, fam, src, premiered, ended, imdb, maze, wk, reach], i) => {
      const weeks = wk.map(([w, v, views]) => ({ w, v: v * 1e5, views: views ? views * 1e5 : null }));
      return {
        i, title, name: title, english: !!english, lang, countries, guess: !!guess, fam, src, premiered, ended, imdb, maze, weeks,
        total: weeks.reduce((t, x) => t + x.v, 0),
        reach: reach && { n: reach[0], us: reach[1], usBest: reach[2], top: reach[3] },
        sub: [countries.slice(0, 2).join(', '), !english && lang].filter(Boolean).join(' · ') || (english ? 'English' : 'Not in English'),
        first: yearOf[weeks[0].w], last: yearOf[weeks[weeks.length - 1].w],
        t0: HA.yearFrac(W[weeks[0].w]), t1: HA.yearFrac(W[weeks[weeks.length - 1].w]),
        wk1: 0, runs: [],
      };
    });
    // Rank the series of any set of weeks by hours.
    const rankBy = (keyOf) => {
      const m = new Map();
      for (const x of shows) for (const { w, v } of x.weeks) {
        const k = keyOf[w];
        if (!m.has(k)) m.set(k, new Map());
        m.get(k).set(x, (m.get(k).get(x) || 0) + v);
      }
      for (const [k, t] of m) m.set(k, [...t].sort((a, b) => b[1] - a[1]).map(([it, value], j) => ({ it, value, rank: j + 1, p: +String(k).slice(0, 4) })));
      return m;
    };
    const byPeriod = rankBy(yearOf), byQuarter = rankBy(qOf), byMonth = rankBy(monthOf), byWeek = rankBy(W);
    const years = [...byPeriod.keys()].sort((a, b) => a - b);
    const first = years[0], last = years[years.length - 1];
    const foreign = new Map(years.map((y) => [y, byPeriod.get(y).filter((e) => !e.it.english).map((e, k) => Object.assign({}, e, { rank: k + 1 }))]));
    for (const y of years) for (const e of byPeriod.get(y)) e.it.runs.push({ p: y, rank: e.rank, value: e.value });
    for (const x of shows) {
      const best = x.runs.reduce((a, b) => (b.rank < a.rank ? b : a));
      x.home = { p: best.p, rank: best.rank };
      x.weight = x.total / 1e6;
    }
    const no1 = [];
    W.forEach((d, w) => {
      const it = byWeek.get(d)[0].it, r = no1[no1.length - 1];
      it.wk1++;
      if (r && r.it === it) { r.w1 = w; r.n++; } else no1.push({ it, w0: w, w1: w, n: 1 });
    });
    // Fame, for the quiz: how much it was watched and how widely.
    for (const x of shows) x.fame = 0.2 + Math.sqrt(x.total / 1e8) + (x.wk1 ? 1 : 0) + (x.reach ? x.reach.n / 94 : 0);
    const monthMarks = new Map(shows.map((x) => [x.i, []]));
    for (const [k, list] of byMonth) for (const e of list) monthMarks.get(e.it.i).push({ t: +k.slice(0, 4) + (+k.slice(5, 7) - 0.5) / 12, rank: e.rank, it: e.it, entry: Object.assign({ month: k }, e) });
    const months = [...byMonth.keys()].sort();
    const partial = (y) => (y === first ? 'from July' : y === last && W[W.length - 1].slice(5) < '12-25' ? 'to date' : '');

    const D = {
      id: 'worldtv', label: 'TV', medium: 'tv', region: 'world',
      noun: 'series', nouns: 'Series', entityNoun: 'series', entityNouns: 'Series',
      searchHint: 'Find a Netflix series',
      subtitle: `Netflix worldwide · July ${first} – ${last}`,
      tabs: [['wall', 'Wall'], ['no1s', 'No. 1s'], ['genres', 'Genres'], ['lanes', 'Series']],
      fams, hasUnknown: shows.some((x) => x.fam < 0),
      srcLabels: ['No genre data', 'Genre from TVmaze', 'Genre from Wikidata', 'Genre classified by Claude'],
      items: shows, entities: shows, entitiesAreItems: true,
      periods: years, byPeriod, periodLabel: String, periodNoun: 'year',
      decadeLabel: () => `${first}–${String(last).slice(2)}`,
      weeksList: W, reachTotal: raw.countriesTotal,
      tip: (x, e) => `<b>${HA.esc(x.title)}</b><div>${HA.esc(x.sub)}</div><div class="t-sub">${e ? `#${e.rank} in ${e.month ? HA.fmtMonthOf(e.month + '-01') : e.p}, ${hrs(e.value)} hours · ` : ''}${HA.plural(x.weeks.length, 'week')} in the global Top 10</div>`,
      searchSub: (x) => `${x.sub} · ${x.first}${x.last > x.first ? '–' + String(x.last).slice(2) : ''} · best #${x.home.rank}`,
      open: openShow,

      wall: {
        title: 'The Wall', rows: 40, topNs: [10, 20, 40], defaultN: 20,
        blurb: `The most-watched series on Netflix worldwide, by hours viewed. This is one service, not all television: nobody measures TV audiences worldwide, and Netflix only began publishing its global Top 10s in July ${first}. Hours count only the weeks a series was in the Top 10.`,
        caption: `Top 40 of every year, ${first}–${last}`,
        mainLabel: 'All series',
        alt: { label: 'Not in English', byPeriod: foreign, note: 'Only the series on Netflix’s non-English list, ranked among themselves' },
        partial, crown: (e) => e.rank === 1, value: (e) => `${hrs(e.value)} hrs`,
        extra: (decade, topN) => quarterPanel(byQuarter, Math.min(topN, 20)),
      },

      river: {
        title: 'Genre river',
        blurb: 'Each band is a genre’s share of the hours viewed in Netflix’s global Top 10s, month by month. The spikes are single series: Squid Game in late 2021, Stranger Things in mid-2022.',
        rows: months.map((k, j) => {
          const v = new Array(fams.length + 1).fill(0);
          for (const e of byMonth.get(k)) v[e.it.fam < 0 ? fams.length : e.it.fam] += e.value;
          const t = v.reduce((a, b) => a + b, 0) || 1;
          return { p: +k.slice(0, 4), label: HA.fmtMonthOf(k + '-01'), start: j === 0 || k.endsWith('-01'), v: v.map((x) => x / t) };
        }),
        defaultPeriod: 2022,
        panelNote: (y) => `Series in Netflix’s global Top 10s in ${y}${partial(y) ? ` (${partial(y)})` : ''}. Shares are of hours viewed.`,
      },

      calendar: {
        title: 'Weekly No. 1s', unit: 'week',
        runs: no1.map((r) => ({ it: r.it, start: HA.addDays(W[r.w0], -6), end: HA.addDays(W[r.w1], 1), n: r.n, total: r.it.wk1 })),
        facts: () => {
          const tops = shows.filter((x) => x.wk1);
          const most = tops.reduce((a, b) => (b.wk1 > a.wk1 ? b : a));
          const fw = tops.filter((x) => !x.english).reduce((t, x) => t + x.wk1, 0);
          return `The most-watched series on Netflix each week, by hours viewed. ${tops.length} series have led; “${most.title}” led longest, for ${HA.plural(most.wk1, 'week')}. A series not in English led in ${fw} of ${W.length} weeks.`;
        },
      },

      lanes: {
        title: 'Series lanes',
        blurb: 'The ten most-watched series of each year, ordered by when they first charted. Each dot is a month in Netflix’s global Top 10s: big dots were in the month’s top 10, ringed dots its #1. Gaps are the wait between seasons.',
        ids: () => [...new Set(years.flatMap((y) => byPeriod.get(y).slice(0, 10).map((e) => e.it.i)))].sort((a, b) => shows[a].t0 - shows[b].t0 || shows[b].total - shows[a].total),
        marks: (i) => monthMarks.get(i),
        extent: [Math.floor(HA.yearFrac(W[0]) * 2) / 2, last + 1],
      },
      entityPage: showPage,
      links: (x) => showLinks(x),
      about: () => about(D, raw, shows),
    };
    return D;
  }

  const QN = ['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'];
  function quarterPanel(byQuarter, topN) {
    return h('div', { style: { marginTop: '28px' } },
      h('div', { class: 'view-head' }, h('div', {},
        h('h2', { class: 'section-h' }, 'Quarter by quarter'),
        h('p', {}, 'The same ranking in three-month steps, which shows when each season landed.'))),
      h('div', { class: 'scroll-x' }, h('div', { class: 'decade-grid' }, [...byQuarter.keys()].sort().map((q) => h('div', { class: 'year-col' },
        h('h3', {}, q.slice(0, 4), h('small', {}, QN[+q.slice(5)])),
        h('div', { class: 'tiles' }, byQuarter.get(q).slice(0, topN).map((e) => h('button', {
          class: 'tile' + (e.rank === 1 ? ' no1' : '') + (e.it.fam < 0 ? ' unknown' : '') + (HA.lit(e.it.fam) ? '' : ' dim'), style: { '--c': HA.famVar(e.it.fam) }, onclick: () => openShow(e.it),
        }, h('span', { class: 'rk' }, e.rank), h('span', { class: 'tt' }, e.it.title), h('span', { class: 'ar' }, `${hrs(e.value)} hrs · ${e.it.sub}`)))))))));
  }

  function showLinks(x) {
    const q = encodeURIComponent(`${x.title} TV series`);
    return h('div', { class: 'listen' },
      h('a', { href: `https://www.netflix.com/search?q=${encodeURIComponent(x.title)}`, target: '_blank', rel: 'noopener' }, 'Netflix ↗'),
      h('a', { href: x.imdb ? `https://www.imdb.com/title/${x.imdb}/` : `https://www.imdb.com/find/?q=${q}`, target: '_blank', rel: 'noopener' }, 'IMDb ↗'),
      h('a', { href: `https://en.wikipedia.org/w/index.php?search=${q}`, target: '_blank', rel: 'noopener' }, 'Wikipedia ↗'),
      x.maze ? h('a', { href: `https://www.tvmaze.com/shows/${x.maze}`, target: '_blank', rel: 'noopener' }, 'TVmaze ↗') : null);
  }

  // Hours viewed, week by week: one bar for each week in the Top 10.
  function hoursChart(x, width, height, big) {
    const W = HA.D.weeksList, pad = { l: 44, r: 8, t: 10, b: 20 };
    const f = x.weeks[0].w, l = x.weeks[x.weeks.length - 1].w, span = Math.max(l - f + 1, 12);
    const max = Math.max(...x.weeks.map((k) => k.v));
    const bw = (width - pad.l - pad.r) / span;
    const X = (w) => pad.l + (w - f) * bw, Y = (v) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
    const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Hours viewed each week, ${x.title}` });
    const ax = s('g', { class: 'grid axis' });
    for (const v of [max, max / 2, 0]) ax.append(s('line', { x1: pad.l, x2: width - pad.r, y1: Y(v), y2: Y(v) }), s('text', { x: pad.l - 5, y: Y(v) + 4, 'text-anchor': 'end' }, v ? hrs(v) : '0'));
    ax.append(s('text', { x: pad.l, y: height - 4 }, HA.fmtMonthOf(W[f])));
    if (span * bw > 180 && HA.fmtMonthOf(W[l]) !== HA.fmtMonthOf(W[f])) ax.append(s('text', { x: Math.max(X(l) + bw, pad.l + 130), y: height - 4, 'text-anchor': 'end' }, HA.fmtMonthOf(W[l])));
    svg.append(ax);
    for (const k of x.weeks) {
      const r = s('rect', { x: X(k.w) + Math.min(0.5, bw * 0.1), y: Y(k.v), width: Math.max(1, bw - Math.min(1, bw * 0.2)), height: Math.max(1, height - pad.b - Y(k.v)), fill: HA.famVar(x.fam) });
      if (big) HA.bindTip(r, () => `<b>Week to ${HA.fmtDate(W[k.w])}</b><div class="t-sub">${hrs(k.v)} hours${k.views ? ` · ${hrs(k.views)} views` : ''}</div>`);
      svg.append(r);
    }
    return svg;
  }

  const seen = (x) => (x.premiered ? `on since ${x.premiered.slice(0, 4)}` : '');
  function reachText(x) {
    const r = x.reach, n = HA.D.reachTotal;
    if (!r) return null;
    const us = r.us ? `In the US it spent ${HA.plural(r.us, 'week')} in the Top 10, reaching #${r.usBest}.` : 'It never made the US Top 10.';
    return `Made the national Top 10 in ${r.n} of ${n} countries. ${us} Most weeks: ${and(r.top.slice(0, 4).map(([c, w]) => `${c} (${w})`))}.`;
  }

  function openShow(x) {
    const D = HA.D;
    HA.openDrawer(
      ...HA.drawerHead(x, x.title, [x.countries.join(', '), x.lang, seen(x)].filter(Boolean).join(' · ')),
      h('div', { class: 'd-acts' }, h('button', { onclick: () => HA.showEntity(x.i) }, 'Week-by-week page →')),
      h('div', { class: 'd-stats' },
        HA.stat('#' + x.home.rank, `best year, ${x.home.p}`),
        HA.stat(hrs(x.total), 'hours viewed in Top 10 weeks'),
        HA.stat(x.weeks.length, x.weeks.length === 1 ? 'week in the global Top 10' : 'weeks in the global Top 10'),
        x.wk1 ? HA.stat(x.wk1, x.wk1 === 1 ? 'week at #1' : 'weeks at #1') : x.reach && HA.stat(x.reach.n, 'countries’ Top 10s')),
      h('div', { class: 'label-sm' }, 'Hours viewed by week'),
      h('div', { class: 'd-run' }, hoursChart(x, 360, 140, false)),
      x.reach && h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Around the world'), h('p', { class: 'note' }, reachText(x))),
      x.guess && h('p', { class: 'note' }, 'Country taken from the language; no source gives it.'),
      h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Look it up'), D.links(x)));
  }

  function showPage(i, rerender, width) {
    const D = HA.D, x = D.items[i], W = Math.max(320, width);
    return h('div', {},
      h('div', { class: 'artist-head' },
        h('div', {}, h('div', { class: 'd-fam' }, HA.swatch(x.fam), x.fam >= 0 ? D.fams[x.fam].label : 'Genre unknown', h('span', { class: 'note' }, ' · ' + D.srcLabels[x.src])), h('h1', {}, x.title)),
        h('div', { class: 'stats' },
          HA.stat(x.countries[0] || '–', [x.lang, seen(x)].filter(Boolean).join(', ') || 'country'),
          HA.stat(hrs(x.total), 'hours viewed in Top 10 weeks'),
          HA.stat(x.weeks.length, 'weeks in the global Top 10'),
          HA.stat(x.wk1, 'weeks at #1'))),
      h('div', { class: 'traj-wrap' },
        h('div', { class: 'mosaic-cap' }, h('span', { class: 'label-sm' }, 'Hours viewed, week by week'), h('span', { class: 'note' }, 'Empty weeks are outside the Top 10, not zero.')),
        h('div', { class: 'traj' }, hoursChart(x, W, W < 600 ? 240 : 300, true))),
      x.reach && h('p', {}, reachText(x)),
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Year'), h('th', { class: 'n' }, 'Rank'), h('th', { class: 'n' }, 'Weeks in the Top 10'), h('th', { class: 'n' }, 'Hours viewed'))),
        h('tbody', {}, x.runs.map((r) => h('tr', {},
          h('td', { class: 'num' }, r.p), h('td', { class: 'n' }, '#' + r.rank),
          h('td', { class: 'n' }, x.weeks.filter((k) => +D.weeksList[k.w].slice(0, 4) === r.p).length),
          h('td', { class: 'n' }, hrs(r.value))))))),
      h('div', { style: { marginTop: '12px' } }, D.links(x)));
  }

  function about(D, raw, shows) {
    const foreign = shows.filter((x) => !x.english), countries = new Set(shows.flatMap((x) => x.countries));
    const W = raw.weeks;
    return [
      h('p', {}, `The world TV side holds the ${shows.length.toLocaleString()} series that made Netflix’s weekly global Top 10s between ${HA.fmtDate(HA.addDays(W[0], -6))} and ${HA.fmtDate(W[W.length - 1])}. ${foreign.length.toLocaleString()} of them are not in English, and they come from ${countries.size} countries.`),
      h('h2', {}, 'Why only Netflix, and only since 2021'),
      h('p', {}, 'Television is measured country by country, by different companies, in ways that do not add up, so there is no worldwide TV rating to rank by. Netflix’s lists are the one public count of the same thing in the same way across many countries. They leave out broadcast TV, other streaming services, and China, where Netflix does not operate.'),
      h('p', {}, 'Earlier years were looked for and left out. English Wikipedia has season-by-season ratings only for the United States. Australia has a dozen scattered years, and the lists for Britain, Canada and Brazil are of single broadcasts, mostly sport and state occasions. That is not enough to call a world list.'),
      h('h2', {}, 'What counts as a hit'),
      h('p', {}, 'Each week Netflix lists ten series in English and ten in other languages, by season. Here the seasons of a series are added together and both lists are merged, then ranked by hours viewed. Hours are used because views (hours divided by running time) were only published from June 2023. Hours favour long series over short ones. A week outside the Top 10 counts as nothing, so totals are lower than the real ones, most of all for series watched steadily rather than all at once.'),
      h('p', {}, 'The English and non-English lists each stop at ten. An English series at #11 may have beaten a listed non-English one, so the lower ranks favour the non-English list. The No. 1s are not affected.'),
      h('h2', {}, 'Genres, countries and languages'),
      HA.famTable(D),
      h('p', {}, 'Netflix gives none of these, so each title was matched to TVmaze by name, language and start date. Genre follows TVmaze’s type and tags: science fiction, fantasy and horror first, then crime and thrillers, then romance. Country is Wikidata’s country of origin, then TVmaze’s; where neither has one but the language points to a single country (Korean, Polish), that is used and marked. Claude classified about 60 titles that neither source covers, mostly stand-up specials, live sport and children’s series.'),
      HA.sourceTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, HA.extLink('https://www.netflix.com/tudum/top10', 'Netflix Top 10'), ': weekly global lists with hours viewed, and weekly lists for each country.'),
        h('li', {}, HA.extLink('https://www.tvmaze.com/api', 'TVmaze'), ' (CC BY-SA): language, genre, dates and IMDb ids.'),
        h('li', {}, HA.extLink('https://www.wikidata.org/', 'Wikidata'), ' (CC0): country of origin, and genre where TVmaze has none.')),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ];
  }

  // ── quiz ───────────────────────────────────────────────────────────────────
  HA.questions = HA.questions || {};
  HA.questions.worldtv = function (D) {
    const K = HA.quizKit, shows = D.items;
    const famName = (x) => (x.fam >= 0 && D.fams[x.fam].id !== 'other' ? D.fams[x.fam].label.toLowerCase() : 'Netflix');
    const start = (x) => (x.premiered ? +x.premiered.slice(0, 4) : null);
    const best = (x) => `${hrs(x.total)} hours viewed over ${HA.plural(x.weeks.length, 'week')} in the Top 10`;
    const own = (x) => x.countries.length === 1 && !x.guess;
    const tally = new Map();
    for (const x of shows) if (own(x)) tally.set(x.countries[0], (tally.get(x.countries[0]) || 0) + 1);
    const bigCountries = [...tally].filter(([, n]) => n >= 5).map(([c]) => c);
    // A title that names its own answer ("Love Is Blind: Brazil") is no question.
    const tells = (x, c) => x.title.toLowerCase().includes(c.toLowerCase());
    // Wrong answers from the same genre, or from any where the genre is too small.
    const sameFam = (x, ok) => { const all = shows.filter(ok), same = all.filter((y) => y.fam === x.fam); return same.length >= 6 ? same : all; };
    const kinds = {
      show: { w: 3, make(c) {
        const x = c.item((y) => own(y) && start(y));
        if (!x) return null;
        const wrong = K.some(K.band(sameFam(x, (y) => y !== x && !y.countries.includes(x.countries[0]) && y.countries.length), x), 3, K.known, (y) => y.title, new Set([x.title]));
        return { kicker: 'Name the series', prompt: `From ${x.countries[0]}: ${famName(x)}, first shown in ${start(x)}`, subject: x,
          choices: K.choices(x, wrong, (y) => y.title, () => '', (y) => y.sub), reveal: `${x.title}: ${best(x)}` };
      } },
      country: { w: 3, make(c) {
        const x = c.item((y) => own(y) && !y.english && !tells(y, y.countries[0]) && y.fam >= 0);
        if (!x) return null;
        const wrong = K.some(bigCountries.filter((k) => k !== x.countries[0] && k !== 'United States'), 3, (k) => Math.sqrt(tally.get(k)));
        return { kicker: 'Where is it from', prompt: x.title, sub: `${D.fams[x.fam].label}, charted ${x.first}`, subject: x,
          choices: K.choices(x.countries[0], wrong, (k) => k), reveal: `${x.title}: ${x.sub}. ${best(x)}` };
      } },
      top: { w: 1.5, make(c) {
        const y = c.year();
        if (y == null) return null;
        const list = D.byPeriod.get(y).filter((e) => c.famOk(e.it));
        if (list.length < 6) return null;
        const wrong = K.some(list.slice(1, 9).map((e) => e.it), 3, () => 1, (it) => it.title, new Set([list[0].it.title]));
        return { kicker: String(y), prompt: 'Which was watched most on Netflix worldwide that year?', subject: list[0].it,
          choices: K.choices(list[0].it, wrong, (it) => it.title, (it) => it.sub, (it) => `${hrs(list.find((e) => e.it === it).value)} hours`), reveal: `${list[0].it.title}: ${hrs(list[0].value)} hours in ${y}` };
      } },
      foreign: { w: 1.5, make(c) {
        const x = c.item((y) => !y.english && !tells(y, y.countries[0] || '~'));
        if (!x) return null;
        const wrong = K.some(K.band(sameFam(x, (y) => y.english), x), 3, K.known, (y) => y.title, new Set([x.title]));
        return { kicker: 'Languages', prompt: 'Which of these is not in English?', subject: x,
          choices: K.choices(x, wrong, (y) => y.title, () => '', (y) => y.lang || 'English'), reveal: `${x.title}: ${x.sub}` };
      } },
      when: { w: 1.5, make(c) {
        const x = c.item((y) => start(y) >= 2015);
        if (!x) return null;
        return { kicker: 'When did it start', prompt: x.title, sub: x.sub, subject: x, year: start(x), tol: [0, 1], reveal: `First shown ${HA.fmtMonthOf(x.premiered)}. ${best(x)}` };
      } },
      most: { w: 1, make(c) {
        const x = c.item();
        if (!x) return null;
        const wrong = K.some(sameFam(x, (y) => y.total < x.total / 1.5 && y.total > x.total / 12), 3, K.known, (y) => y.title, new Set([x.title]));
        return { kicker: 'Head to head', prompt: 'Which was watched most on Netflix worldwide?', sub: 'Hours viewed in Top 10 weeks', subject: x,
          choices: K.choices(x, wrong, (y) => y.title, (y) => y.sub, (y) => `${hrs(y.total)} hours`), reveal: `${x.title}: ${best(x)}` };
      } },
      charted: { w: 1, make(c) {
        // Not for anything already charting when the lists began.
        const x = c.item((y) => y.weeks[0].w > 4);
        if (!x) return null;
        return { kicker: 'When did it first reach the global Top 10', prompt: x.title, sub: x.sub, subject: x, year: x.first, tol: [0, 1], reveal: `First charted in ${HA.fmtMonthOf(D.weeksList[x.weeks[0].w])}. ${best(x)}` };
      } },
      first: { w: 0.7, make(c) {
        const a = c.item((x) => start(x));
        if (!a) return null;
        const b = K.pick(c.top.filter((x) => x !== a && x.title !== a.title && start(x) && Math.abs(start(x) - start(a)) >= 1 && Math.abs(start(x) - start(a)) <= 6));
        if (!b) return null;
        const [x, y] = start(a) < start(b) ? [a, b] : [b, a];
        return { kicker: 'Which came first', prompt: 'Which started first?', subject: a, reveal: `${x.title} (${start(x)}), then ${y.title} (${start(y)})`,
          choices: K.shuffle([{ label: x.title, sub: x.sub, reveal: String(start(x)), ok: true }, { label: y.title, sub: y.sub, reveal: String(start(y)), ok: false }]) };
      } },
    };
    return { kinds, items: shows, ents: [], yearOf: (x) => x.home.p, years: (x) => x.runs.map((r) => r.p) };
  };

  HA.domains.worldtv = { id: 'worldtv', medium: 'tv', region: 'world', label: 'TV', dataId: 'worldtv-data', dataUrl: 'data/worldtv.json', build };
})();
