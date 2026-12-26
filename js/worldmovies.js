// World movies domain: each year's biggest films by worldwide gross. The shape is
// movies.js's; what it adds is the split between the US and everywhere else, where
// a film is from, and the ones that were huge abroad and barely seen in the US.
(function () {
  const HA = globalThis.HA, h = HA.h, s = HA.s;
  const pts = (rank) => 100 / Math.sqrt(rank);
  const money = (v) => (v == null ? '' : v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e7 ? `$${Math.round(v / 1e6)}M` : `$${(v / 1e6).toFixed(1)}M`);
  const LOCAL = { INR: (m) => `₹${Math.round(m / 10).toLocaleString()} crore`, JPY: (m) => `¥${(m / 1000).toFixed(1)} billion`, CNY: (m) => `CN¥${m.toLocaleString()} million`, KRW: (m) => `₩${(m / 1000).toFixed(1)} billion` };
  const local = ([cur, m]) => (LOCAL[cur] ? LOCAL[cur](m) : `${cur} ${m.toLocaleString()} million`);
  const pct = (x) => (x < 0.01 ? 'under 1%' : Math.round(x * 100) + '%');

  function build(raw) {
    const fams = raw.fams.map((f, i) => Object.assign({ i }, f, { slot: i < 8 ? i + 1 : 0 }));
    const people = raw.people.map((name, i) => ({ i, name, films: [], dir: 0, act: 0, weight: 0, fam: -1, src: 0 }));
    for (const i of raw.women) people[i].woman = true;
    const films = raw.films.map(([title, year, rank, v, dist, fam, src, imdb, rating, votes, runtime, dirs, rawCast, rel, genres, countries, langs, us, how, conv, page, bp], i) => {
      const value = v * 1e4, cast = [...new Set(rawCast)];
      const f = {
        i, title, year, rank, value, dist, fam, src, imdb, rating, votes, runtime, dirs, cast, genres, countries, langs, how, conv,
        page: page || title, usRank: us ? us[1] : null, usYear: us ? us[0] : null, dom: us ? us[2] * 1e4 : null,
        t0: year + (rel[0] ? (rel[0] - 1 + (rel[1] || 15) / 31) / 12 : 0.5), home: { p: year, rank }, weight: pts(rank),
      };
      // The two figures come from different sources, so a domestic gross above the worldwide one is dropped.
      f.share = f.dom != null && f.dom <= value * 1.02 ? Math.min(1, f.dom / value) : null;
      // Articles list the main language first; many Chinese and Japanese films add English for a few lines.
      f.foreign = langs.length > 0 && langs[0] !== 'English';
      f.notUS = countries.length > 0 && !countries.includes('United States');
      const names = dirs.map((d) => raw.people[d]).join(', ') || dist;
      f.sub = f.notUS ? [countries.slice(0, 2).join(' / '), names].filter(Boolean).join(' · ') : names;
      if (bp) f.award = 'Oscar for Best Picture';
      for (const p of new Set([...dirs, ...cast])) people[p].films.push(i);
      dirs.forEach((d) => people[d].dir++);
      cast.forEach((c) => people[c].act++);
      return f;
    });
    const clues = raw.clues || { films: {}, people: {} };
    for (const f of films) f.fame = (clues.films[f.i] || 0) + (f.rank === 1 ? 3 : f.rank <= 10 ? 1.4 : f.rank <= 25 ? 0.5 : 0.15) + Math.log10(1 + (f.votes || 0)) / 2;
    for (const p of people) {
      const fs = p.films.map((i) => films[i]);
      if (!fs.length) continue;
      p.weight = fs.reduce((t, f) => t + pts(f.rank), 0);
      p.t0 = Math.min(...fs.map((f) => f.t0));
      p.t1 = Math.max(...fs.map((f) => f.t0));
      const tally = new Map();
      for (const f of fs) tally.set(f.fam, (tally.get(f.fam) || 0) + pts(f.rank));
      p.fam = [...tally].sort((a, b) => b[1] - a[1])[0][0];
      p.role = p.dir >= p.act ? 'Director' : 'Actor';
      const ys = fs.map((f) => f.year);
      p.sub = `${p.role} · ${HA.plural(fs.length, 'film')} · ${Math.min(...ys)}–${Math.max(...ys)}`;
      p.fame = (clues.people[p.i] || 0) + 0.25 * fs.reduce((t, f) => t + f.fame, 0);
    }
    const years = [...new Set(films.map((f) => f.year))].sort((a, b) => a - b);
    const byPeriod = new Map(years.map((y) => [y, []]));
    for (const f of films) byPeriod.get(f.year).push({ it: f, rank: f.rank, value: f.value });
    for (const l of byPeriod.values()) l.sort((a, b) => a.rank - b.rank);
    const only = (test) => new Map(years.map((y) => [y, byPeriod.get(y).filter((e) => test(e.it)).map((e, k) => Object.assign({}, e, { rank: k + 1 }))]));
    const foreign = only((f) => f.foreign);
    // Under a tenth of the money from the US and Canada, or not in the US list.
    // The US list has holes of its own (and ends on usBuilt), so a film missing from it
    // only counts when it was made elsewhere and came out before the list did.
    const usEnd = +raw.usBuilt.slice(0, 4) + (+raw.usBuilt.slice(5, 7) - 1) / 12;
    const abroad = only((f) => (f.share != null ? f.share < 0.1 : f.dom == null && f.notUS && f.t0 < usEnd));
    const first = years[0], last = years[years.length - 1];

    const D = {
      id: 'worldmovies', label: 'Movies', medium: 'movies', region: 'world',
      noun: 'film', nouns: 'Films', entityNoun: 'person', entityNouns: 'People',
      searchHint: 'Find a film, director or star',
      awardNote: 'won the Oscar for Best Picture',
      subtitle: `Worldwide box office · ${first} – ${last}`,
      tabs: [['wall', 'Wall'], ['genres', 'Genres'], ['lanes', 'People']],
      fams, hasUnknown: films.some((f) => f.fam < 0),
      srcLabels: ['No genre data', 'Genre from Wikidata', 'Genre from IMDb', 'Genre edited by hand'],
      items: films, entities: people,
      periods: years, byPeriod, periodLabel: String, periodNoun: 'year',
      tip: (f) => `<b>${HA.esc(f.title)}</b><div>${HA.esc(f.sub)}</div><div class="t-sub">#${f.rank} of ${f.year} · ${money(f.value)} worldwide${f.share != null ? ` · ${pct(f.share)} from the US` : ''}</div>${HA.awardTip(f)}`,
      searchSub: (f) => `${f.year} · ${f.sub} · #${f.rank} worldwide`,
      open: openFilm,

      wall: {
        title: 'The Wall', rows: 40, topNs: [10, 20, 40], defaultN: 20,
        blurb: 'Every year’s biggest films by worldwide gross, in dollars. Colour is genre. A dollar ranking favours places with expensive tickets: hits from India, China and the Soviet Union sold hundreds of millions of cheap ones and rank far lower here than their audiences would put them.',
        caption: `Top 40 of every year, ${first}–${last}`,
        mainLabel: 'All films',
        alt: { label: 'Not in English', byPeriod: foreign, note: 'Films from each year’s top 100 whose main language isn’t English, going by the first one their article lists' },
        partial: (y) => (y === last ? 'to date' : ''),
        crown: (e) => e.rank === 1,
        value: (e) => money(e.value),
        extra: (decade, topN) => abroadPanel(years.filter((y) => Math.floor(y / 10) * 10 === decade), abroad, Math.min(topN, 20)),
      },

      river: {
        title: 'Genre river',
        blurb: 'Each band is a genre’s share of the worldwide box office of the year’s top 30 films.',
        rows: years.map((y) => {
          const v = new Array(fams.length + 1).fill(0);
          for (const e of byPeriod.get(y).slice(0, 30)) v[e.it.fam < 0 ? fams.length : e.it.fam] += e.value;
          const t = v.reduce((a, b) => a + b, 0) || 1;
          return { p: y, label: String(y), start: true, v: v.map((x) => x / t) };
        }),
        defaultPeriod: 2019,
        panelNote: (y) => `Films released in ${y}. Shares are of the worldwide box office of the year’s top films.`,
      },

      lanes: {
        title: 'Career lanes',
        blurb: 'The directors and stars with the biggest worldwide hits of each decade, ordered by their first one here. Each dot is a film at its release date: big dots were a year’s top 10, ringed dots its #1. Tap a name for the whole list.',
        ids: () => {
          const ids = new Set();
          for (let d = Math.floor(first / 10) * 10; d <= last; d += 10) {
            people.map((p) => [p.i, p.films.map((i) => films[i]).filter((f) => f.year >= d && f.year < d + 10).reduce((t, f) => t + pts(f.rank), 0)])
              .sort((a, b) => b[1] - a[1]).slice(0, d < first ? 6 : 12).forEach(([i, w]) => w > 0 && ids.add(i));
          }
          return [...ids].sort((a, b) => people[a].t0 - people[b].t0);
        },
        marks: (i) => people[i].films.map((fi) => ({ t: films[fi].t0, rank: films[fi].rank, it: films[fi] })),
        extent: [first, last + 1],
      },
      entityPage: personPage,
      links: (f) => filmLinks(f),
      about: () => about(D, films, raw),
    };
    return D;
  }

  function abroadPanel(ys, lists, topN) {
    if (!ys.some((y) => lists.get(y).length)) return null;
    return h('div', { style: { marginTop: '28px' } },
      h('div', { class: 'view-head' }, h('div', {},
        h('h2', { class: 'section-h' }, 'Big abroad, barely seen in the US'),
        h('p', {}, 'Films from each year’s worldwide top 100 that made under a tenth of their money in the US and Canada, or were made elsewhere and don’t appear in our US list at all.'))),
      h('div', { class: 'scroll-x' }, h('div', { class: 'decade-grid' }, ys.map((y) => h('div', { class: 'year-col' },
        h('h3', {}, String(y)),
        h('div', { class: 'tiles' }, lists.get(y).slice(0, topN).map((e) => h('button', {
          class: 'tile' + (e.it.fam < 0 ? ' unknown' : '') + (HA.lit(e.it.fam) ? '' : ' dim'), style: { '--c': HA.famVar(e.it.fam) }, onclick: () => openFilm(e.it),
        }, h('span', { class: 'rk' }, e.it.rank), h('span', { class: 'tt' }, e.it.title), h('span', { class: 'ar' }, `${money(e.value)} · ${e.it.sub}`)))))))));
  }

  const wiki = (f) => `https://en.wikipedia.org/wiki/${encodeURIComponent(f.page.replace(/ /g, '_'))}`;
  function filmLinks(f) {
    return h('div', { class: 'listen' },
      h('a', { href: wiki(f), target: '_blank', rel: 'noopener' }, 'Wikipedia ↗'),
      f.imdb && h('a', { href: `https://www.imdb.com/title/${f.imdb}/`, target: '_blank', rel: 'noopener' }, 'IMDb ↗'),
      h('a', { href: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${f.title} ${f.year}`)}+trailer`, target: '_blank', rel: 'noopener' }, 'Trailer ↗'),
      h('a', { href: `https://www.justwatch.com/us/search?q=${encodeURIComponent(f.title)}`, target: '_blank', rel: 'noopener' }, 'JustWatch ↗'));
  }

  // One bar: the US and Canada's part of the gross against everywhere else's.
  function splitBar(f) {
    const a = f.share * 100, c = HA.famVar(f.fam);
    return h('div', { class: 'd-section' },
      h('div', { class: 'label-sm' }, 'Where the money came from'),
      h('div', { role: 'img', 'aria-label': `${pct(f.share)} US and Canada, the rest elsewhere`, style: { display: 'flex', height: '14px', gap: '2px', margin: '6px 0' } },
        h('div', { style: { width: a + '%', background: c, borderRadius: '3px' } }),
        h('div', { style: { flex: '1', background: c, opacity: '0.35', borderRadius: '3px' } })),
      h('div', { style: { display: 'flex', justifyContent: 'space-between' }, class: 'note' },
        h('span', {}, `US & Canada ${money(f.dom)} (${pct(f.share)})`), h('span', {}, `Elsewhere ${money(Math.max(0, f.value - f.dom))}`)));
  }

  function openFilm(f) {
    const D = HA.D;
    const role = (ids, label) => ids.length && h('div', { class: 'd-acts' }, h('span', { class: 'note', style: { alignSelf: 'center' } }, label), ids.map((p) => h('button', { onclick: () => HA.showEntity(p) }, D.entities[p].name + ' →')));
    HA.openDrawer(
      ...HA.drawerHead(f, f.title, [f.year, f.countries.join(', '), f.langs.join(', '), f.runtime && `${f.runtime} min`].filter(Boolean).join(' · ')),
      role(f.dirs, 'Directed by'),
      role(f.cast, 'Starring'),
      h('div', { class: 'd-stats' },
        HA.stat('#' + f.rank, `worldwide in ${f.year}`),
        HA.stat(money(f.value), 'worldwide gross'),
        f.usRank ? HA.stat('#' + f.usRank, `in the US, ${f.usYear}`) : HA.stat('–', 'not in our US list'),
        HA.stat(f.rating ? f.rating.toFixed(1) : '–', f.rating ? `IMDb, ${HA.plural(f.votes, 'vote')}` : 'IMDb rating')),
      f.share != null && splitBar(f),
      f.conv ? h('p', { class: 'note' }, `Converted from ${local(f.conv)} at the ${f.year} average exchange rate.`) : null,
      f.genres.length > 0 && h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Genres'), h('div', { class: 'tag-list' }, f.genres.map((g) => h('span', { class: 'tag' }, g)))),
      h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Look it up'), filmLinks(f)));
  }

  let sortKey = 'year';
  function personPage(i, rerender, width) {
    const D = HA.D, p = D.entities[i], pal = HA.palette();
    const fs = p.films.map((fi) => D.items[fi]);
    const Wd = Math.max(320, width), H = Wd < 600 ? 260 : 320, pad = { l: 34, r: 16, t: 28, b: 24 };
    const y0 = Math.floor(p.t0) - 1, y1 = Math.ceil(p.t1) + 1;
    const maxR = Math.max(20, ...fs.map((f) => f.rank));
    const X = (t) => pad.l + ((t - y0) / (y1 - y0)) * (Wd - pad.l - pad.r);
    const Y = (r) => pad.t + ((Math.sqrt(r) - 1) / (Math.sqrt(maxR) - 1)) * (H - pad.t - pad.b);
    const svg = s('svg', { viewBox: `0 0 ${Wd} ${H}`, role: 'img', 'aria-label': `Films of ${p.name} by year and worldwide rank` });
    const ax = s('g', { class: 'axis grid' });
    for (const r of [1, 5, 10, 20, 50, 100].filter((r) => r <= maxR)) ax.append(s('line', { x1: pad.l, x2: Wd - pad.r, y1: Y(r), y2: Y(r) }), s('text', { x: pad.l - 6, y: Y(r) + 4, 'text-anchor': 'end' }, '#' + r));
    const step = y1 - y0 > 40 ? 10 : y1 - y0 > 16 ? 5 : y1 - y0 > 6 ? 2 : 1;
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) ax.append(s('text', { x: X(y), y: H - 6, 'text-anchor': 'middle' }, String(y)));
    svg.append(ax);
    for (const f of [...fs].sort((a, b) => b.rank - a.rank)) {
      const c = s('circle', { cx: X(f.t0), cy: Y(f.rank), r: f.rank === 1 ? 6.5 : f.rank <= 10 ? 5 : 3.5, fill: HA.famColour(pal, f.fam), stroke: f.rank === 1 ? pal.ink : pal.surface, 'stroke-width': 1.5, opacity: HA.lit(f.fam) ? 1 : 0.2, style: 'cursor:pointer' });
      HA.bindTip(c, () => D.tip(f), () => openFilm(f));
      svg.append(c);
    }
    const placed = [];
    for (const f of [...fs].sort((a, b) => a.rank - b.rank)) {
      if (placed.length >= 14) break;
      const t = f.title.length > 24 ? f.title.slice(0, 23) + '…' : f.title;
      const lx = X(f.t0), ly = Y(f.rank) - 9, w = t.length * 6;
      const box = [lx - w / 2, ly - 11, lx + w / 2, ly + 2];
      if (box[0] < pad.l || box[2] > Wd - 2 || placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      placed.push(box);
      svg.append(s('text', { class: 'peak-label', x: lx, y: ly, 'text-anchor': 'middle', 'pointer-events': 'none' }, t));
    }
    const rows = [...fs].sort(sortKey === 'rank' ? (a, b) => a.rank - b.rank : sortKey === 'gross' ? (a, b) => b.value - a.value : sortKey === 'share' ? (a, b) => (a.share ?? 2) - (b.share ?? 2) : (a, b) => a.t0 - b.t0);
    const th = (k, label, cls) => h('th', { class: cls, onclick: () => { sortKey = k; rerender(); } }, label + (sortKey === k ? ' ▾' : ''));
    const ys = fs.map((f) => f.year);
    return h('div', {},
      h('div', { class: 'artist-head' },
        h('div', {}, h('div', { class: 'd-fam' }, HA.swatch(p.fam), p.fam >= 0 ? D.fams[p.fam].label : '', h('span', { class: 'note' }, ' · colour of most of their hits')), h('h1', {}, p.name)),
        h('div', { class: 'stats' },
          HA.stat(`${Math.min(...ys)}–${String(Math.max(...ys)).slice(-2)}`, 'years with a hit'),
          HA.stat(fs.length, `films (${p.dir} directed, ${p.act} starring)`),
          HA.stat(fs.filter((f) => f.rank <= 10).length, 'top-10 films'),
          HA.stat(money(fs.reduce((t, f) => t + f.value, 0)), 'worldwide in all'))),
      h('div', { class: 'traj-wrap' },
        h('div', { class: 'mosaic-cap' }, h('span', { class: 'label-sm' }, 'Every film here, by release date and worldwide rank'), h('span', { class: 'note' }, 'Higher is bigger; the scale stretches the top 10.')),
        h('div', { class: 'traj' }, svg)),
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, th('year', 'Year'), h('th', {}, 'Film'), h('th', {}, 'Role'), th('rank', 'World', 'n'), h('th', { class: 'n' }, 'US'), th('gross', 'Worldwide gross', 'n'), th('share', 'From the US', 'n'))),
        h('tbody', {}, rows.map((f) => h('tr', { class: 'row', onclick: () => openFilm(f), style: { opacity: HA.lit(f.fam) ? 1 : 0.35 } },
          h('td', { class: 'num', style: { color: 'var(--muted)' } }, f.year),
          h('td', {}, HA.swatch(f.fam, { marginRight: '8px' }), f.title),
          h('td', {}, f.dirs.includes(i) ? (f.cast.includes(i) ? 'Director, star' : 'Director') : 'Star'),
          h('td', { class: 'n' }, '#' + f.rank), h('td', { class: 'n' }, f.usRank ? '#' + f.usRank : '–'),
          h('td', { class: 'n' }, money(f.value)), h('td', { class: 'n' }, f.share != null ? pct(f.share) : '–')))))));
  }

  function about(D, films, raw) {
    const link = HA.extLink, n = (t) => films.filter(t).length;
    const y0 = D.periods[0], y1 = D.periods[D.periods.length - 1];
    const usTop = films.filter((f) => f.rank <= 20), missed = usTop.filter((f) => !(f.usRank <= 20 && f.usYear === f.year)).length;
    return [
      h('p', {}, `The world movie side holds ${films.length.toLocaleString()} films released ${y0}–${y1}: up to 100 a year, ranked by worldwide gross, down to $10 million. ${n((f) => f.foreign).toLocaleString()} are mainly in another language than English. Of the films in a year’s worldwide top 20, ${Math.round((missed / usTop.length) * 100)}% were outside the US top 20 of the same year.`),
      h('h2', {}, 'How the ranking was made'),
      h('p', {}, 'No full worldwide chart is published under terms that allow copying it, so this one is assembled. The worldwide gross in each film’s Wikipedia article was read for about 17,700 candidate films, and each year’s films were ranked by it. Every film’s panel links to the article its figure came from. The result was checked against Wikipedia’s own top 10 for each year; the lower half of a year’s 100 is less certain, since a film nobody gave a figure for is simply missing.'),
      h('p', {}, `The map starts in ${y0} because that is where worldwide figures become the norm. Before then most films, even large ones, have only a US figure on record, and a list built from the few exceptions would be wrong about the rest.`),
      h('p', {}, 'Figures are lifetime totals, so later re-releases are included, and they are not adjusted for inflation. Editors’ sources differ, so close ranks are soft.'),
      h('h2', {}, 'What a dollar ranking misses'),
      h('p', {}, 'Counting dollars counts ticket prices. A ticket in India or China cost a small fraction of an American one for most of these years, so films with enormous audiences can sit low on this list or be absent. Soviet films are nearly invisible for the same reason: they were counted in tickets, not money, and most predate the list. Chinese and Indian figures before the 2000s are also patchy. Wikipedia keeps a separate ', link('https://en.wikipedia.org/wiki/List_of_films_by_box_office_admissions', 'list by tickets sold'), ', which is worth reading next to this one.'),
      h('p', {}, `${n((f) => f.conv)} films, mostly Indian, have a gross only in local money. Those are converted at the average exchange rate of the release year, and their panels show the original figure.`),
      h('h2', {}, 'The US split'),
      h('p', {}, 'US and Canadian grosses and ranks come from the US side of this map (Box Office Mojo). “Elsewhere” is the worldwide figure minus the US one. The two come from different sources, so treat small shares as approximate; where the US figure is larger than the worldwide one, no split is shown. The US list also has a few holes, Harry Potter and the Prisoner of Azkaban among them, and stops in ' + new Date(raw.usBuilt).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) + ', so a film with no US rank was not always a flop there.'),
      h('h2', {}, 'Genres'),
      HA.famTable(D),
      h('p', {}, 'Films also on the US side keep the genre they have there. The rest use the same vote between Wikidata’s and IMDb’s genres. One rule differs: Indian films are not filed under Musical for having songs, since nearly all of them do.'),
      HA.sourceTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, link('https://en.wikipedia.org/wiki/Lists_of_highest-grossing_films', 'Wikipedia'), ' (CC BY-SA): worldwide grosses, release dates, directors, stars, countries and languages from each film’s article.'),
        h('li', {}, link('https://www.wikidata.org/', 'Wikidata'), ' (CC0): the list of films to check, IMDb ids and genres.'),
        h('li', {}, link('https://developer.imdb.com/non-commercial-datasets/', 'IMDb non-commercial datasets'), ': ratings, running times and genres.'),
        h('li', {}, link('https://data.worldbank.org/indicator/PA.NUS.FCRF', 'World Bank'), ' (CC BY 4.0): yearly exchange rates.'),
        h('li', {}, link('https://www.boxofficemojo.com/', 'Box Office Mojo'), ': US and Canadian grosses, by way of the US movie map.')),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ];
  }

  // ── quiz: the US film kinds that still hold, plus where films came from ────
  HA.questions = HA.questions || {};
  HA.questions.worldmovies = function (D) {
    const K = HA.quizKit, films = D.items;
    const base = HA.questions.movies(D);
    const and = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1] : xs[0]);
    const { film, star, director, when, starfilm, bp, first } = base.kinds;
    const tally = new Map();
    const own = (f) => f.countries.length === 1 && f.notUS;
    for (const f of films) if (own(f)) tally.set(f.countries[0], (tally.get(f.countries[0]) || 0) + 1);
    const countries = [...tally].filter(([, n]) => n >= 4).map(([c]) => c);
    // The shared kinds say "at the box office"; here that means worldwide.
    const world = (k) => Object.assign({}, k, { make(c) { const q = k.make(c); if (q) q.reveal = q.reveal.replace(/at the box office that year/, 'worldwide that year'); return q; } });
    const kinds = {
      film: world(film), star, director, when: world(when), starfilm, bp, first,
      top: { w: 2, make(c) {
        const y = c.year();
        if (y == null) return null;
        const year = D.byPeriod.get(y).map((e) => e.it).filter(c.famOk);
        if (year.length < 6) return null;
        const wrong = K.some(year.slice(1, 8), 3, () => 1, (x) => x.title, new Set([year[0].title]));
        return { kicker: String(y), prompt: 'Which made the most money worldwide?', subject: year[0],
          choices: K.choices(year[0], wrong, (x) => x.title, () => '', (x) => money(x.value)), reveal: `${year[0].title}: ${money(year[0].value)} worldwide` };
      } },
      country: { w: 2, make(c) {
        const f = c.item((x) => own(x) && x.foreign) || K.pick(c.pool.filter((x) => own(x) && x.foreign));
        if (!f) return null;
        const wrong = K.some(countries.filter((k) => k !== f.countries[0]), 3, (k) => Math.sqrt(tally.get(k)));
        return { kicker: 'Where is it from', prompt: f.title, sub: String(f.year), subject: f,
          choices: K.choices(f.countries[0], wrong, (k) => k), reveal: `${f.title}, from ${f.countries[0]}: ${money(f.value)} worldwide` };
      } },
      abroad: { w: 1.5, make(c) {
        const f = c.item((x) => x.share != null && x.share < 0.25);
        if (!f) return null;
        const wrong = K.some(K.band(films.filter((x) => x.share > 0.45 && Math.abs(x.year - f.year) <= 4), f), 3, K.known, (x) => x.title, new Set([f.title]));
        return { kicker: 'Home and away', prompt: 'Which made most of its money outside the US?', sub: `Films of the ${Math.floor(f.year / 10) * 10}s`, subject: f,
          choices: K.choices(f, wrong, (x) => x.title, (x) => String(x.year), (x) => `${pct(x.share)} from the US`), reveal: `${f.title}: ${pct(1 - f.share)} of ${money(f.value)} came from outside the US and Canada` };
      } },
    };
    return Object.assign({}, base, { kinds });
  };

  HA.domains.worldmovies = { id: 'worldmovies', medium: 'movies', region: 'world', label: 'Movies', dataId: 'worldmovies-data', dataUrl: 'data/worldmovies.json', build };
})();
