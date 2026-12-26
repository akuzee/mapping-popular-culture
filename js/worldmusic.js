// World music domain: the biggest songs of each year outside any one country's
// chart. Three sources joined end to end (tools/build-worldmusic.mjs): our tally
// of national charts to 2020, then Billboard's Global 200. Every song carries
// its US Hot 100 peak, so the two sides can be compared.
(function () {
  const HA = globalThis.HA, h = HA.h, s = HA.s;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const SRC = [...HA.SRC_LABEL, 'Artist genres (Wikidata)', 'Genre classified by Claude'];
  const pts = (rank) => 100 / Math.sqrt(rank);
  const fmtYm = (ym) => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

  function build(raw) {
    const fams = raw.fams.map((f, i) => Object.assign({ i }, f, { slot: i < 8 ? i + 1 : 0 }));
    const countries = raw.countries.map(([name, weight], i) => ({ i, id: raw.countryIds[i], name, weight }));
    const songs = raw.songs.map(([title, credit, acts, nLead, fam, src, t, us, rows, g, ts], i) => ({
      i, title, credit, sub: credit, acts, nLead, fam, src, t0: t,
      // us: {peak, when} on the Hot 100; null = never on it; undefined = before it began (August 1958).
      us: us === 0 ? undefined : us && { peak: us[0], when: us[1] },
      rows: rows.map(([c, peak, ye, weeks, m]) => ({ c: countries[c], peak, ye, weeks, when: `${MON[m % 12]} ${Math.floor(m / 12)}`, y: Math.floor(m / 12) })),
      g: g ? { peak: g[0], weeks: g[1], date: g[2] } : null, tsort: ts ? { year: ts[0], pos: ts[1] } : null,
      entries: [], wk1: 0, wk1x: 0,
    }));
    const lists = (o) => new Map(Object.entries(o).map(([y, rows]) => [+y, rows.map(([rank, i, value]) => ({ it: songs[i], rank, value, y: +y }))]));
    const byPeriod = lists(raw.main), altBy = lists(raw.alt);
    const periods = [...byPeriod.keys()].sort((a, b) => a - b);
    for (const y of periods) for (const e of byPeriod.get(y)) e.it.entries.push(e);
    const altHome = new Map();
    for (const [y, rows] of altBy) for (const e of rows) { e.alt = true; if (!altHome.has(e.it)) altHome.set(e.it, { p: y, rank: e.rank, alt: true }); }
    for (const [, i] of raw.no1) songs[i].wk1++;
    for (const [, i] of raw.no1x) songs[i].wk1x++;
    for (const x of songs) {
      const best = x.entries.reduce((a, b) => (!a || b.rank < a.rank ? b : a), null);
      x.home = best ? { p: best.y, rank: best.rank } : altHome.get(x) || { p: Math.floor(x.t0), rank: 999, alt: true };
      x.year = x.home.p;
      x.ranked = !!best;
      x.pts = x.entries.reduce((t, e) => t + pts(e.rank), 0);
      x.weight = x.pts || pts(x.home.rank) / 3;
    }
    for (const [y, i] of raw.best) Object.assign(songs[i], { award: `Billboard’s Global 200 song of the year (${y})`, soty: y });

    const acts = raw.acts.map(([name, fam, src, from], i) => ({ i, name, fam, src, from: from >= 0 ? raw.froms[from] : null, songs: [], pts: 0 }));
    for (const x of songs) x.acts.forEach((a, k) => { acts[a].songs.push(x.i); acts[a].pts += k < x.nLead ? x.weight : x.weight / 2; });
    for (const a of acts) {
      const ts = a.songs.map((i) => songs[i].t0);
      a.t0 = Math.min(...ts); a.t1 = Math.max(...ts); a.weight = a.pts;
      a.sub = `${a.from ? a.from + ' · ' : ''}${HA.plural(a.songs.length, 'song')} · ${Math.floor(a.t0)}${Math.floor(a.t1) > Math.floor(a.t0) ? '–' + Math.floor(a.t1) : ''}`;
    }
    const clues = raw.clues;
    for (const x of songs) x.fame = (clues.songs[x.i] || 0) + (x.home.alt ? 0.05 : x.home.rank <= 5 ? 3.2 : x.home.rank <= 20 ? 1.4 : x.home.rank <= 40 ? 0.4 : 0.08) + (x.us && x.us.peak === 1 ? 1 : 0);
    for (const a of acts) a.fame = (clues.acts[a.i] || 0) + 0.25 * a.songs.reduce((t, i) => t + songs[i].fame, 0);

    // US status in words: long for panels, short for tiles.
    const usLong = (x) => (x.us ? `US: No. ${x.us.peak}` : x.us === null ? 'Never on the US Hot 100' : 'Before the US Hot 100 began');
    const usShort = (x) => (x.us ? `US #${x.us.peak}` : x.us === null ? 'not in US' : null);
    const INFO = raw.info, first = periods[0], last = periods[periods.length - 1];
    const lastWeek = raw.no1[raw.no1.length - 1][0];
    const tallyLast = Math.max(...periods.filter((p) => INFO[p].src === 'tally'));
    const placeOf = (x, e) => { const p = e || x.home; const y = e ? e.y : p.p; return p.rank === 999 ? 'on the Global 200' : `#${p.rank} ${p.alt ? 'outside the US' : 'worldwide'} in ${y}`; };

    const runs = [];
    for (const [d, i] of raw.no1) {
      const r = runs[runs.length - 1];
      if (r && r.it.i === i && r.end === d) { r.end = HA.addDays(d, 7); r.n++; } else runs.push({ it: songs[i], start: d, end: HA.addDays(d, 7), n: 1, total: songs[i].wk1 });
    }
    // A final week that crosses New Year would start a calendar row of its own.
    const lastRun = runs[runs.length - 1], yearEnd = `${lastWeek.slice(0, 4)}-12-31`;
    if (lastRun.end > yearEnd) lastRun.end = yearEnd;
    const xAt = new Map(raw.no1x);
    const differ = raw.no1.filter(([d, i]) => xAt.has(d) && xAt.get(d) !== i).length;
    const top40 = (y) => byPeriod.get(y).slice(0, 40);
    const missShare = (a, b) => { let n = 0, t = 0; for (const y of periods) if (y >= a && y <= b) for (const e of top40(y)) { t++; if (e.it.us === null) n++; } return n / t; };

    const D = {
      id: 'worldmusic', label: 'Music', songs, acts, countries, info: INFO, tallyLast, usLong, usShort,
      noun: 'song', nouns: 'Songs', entityNoun: 'artist', entityNouns: 'Artists',
      searchHint: 'Find a song or artist',
      awardNote: 'was Billboard’s Global 200 song of the year (2021 on)',
      subtitle: `National charts ${first}–${tallyLast}, then Billboard’s Global 200`,
      tabs: [['wall', 'Wall'], ['no1s', 'No. 1s'], ['genres', 'Genres'], ['lanes', 'Artists']],
      fams, hasUnknown: songs.some((x) => x.fam < 0), srcLabels: SRC,
      items: songs, entities: acts,
      periods, byPeriod, periodLabel: String, periodNoun: 'year',
      tip: (x, e) => `<b>${HA.esc(x.title)}</b><div>${HA.esc(x.credit)}</div><div class="t-sub">${placeOf(x, e)} · ${usLong(x)}</div>${HA.awardTip(x)}`,
      searchSub: (x) => `${x.credit} · ${placeOf(x)} · ${usShort(x) || 'pre-Hot 100'}`,
      open: openSong,

      wall: {
        title: 'The Wall', rows: 40, topNs: [10, 20, 40], defaultN: 20,
        blurb: `The biggest songs of every year across the main record markets, and how far each got in the US. Through ${tallyLast} a year is our own tally of up to ${Math.max(...periods.map((p) => (INFO[p].charts || []).length))} countries’ charts, mostly Europe, North America, Japan and Brazil; from ${tallyLast + 1} it is Billboard’s Global 200, which covers 200 territories. The note by each year says which.`,
        caption: `Top 40 of every year, ${first}–${last}`,
        partial: (p) => (INFO[p].src === 'tally' ? `${INFO[p].charts.length} charts` : INFO[p].src === 'yearend' ? 'Global 200' : 'Global top 10s'),
        crown: (e) => e.rank === 1,
        value: (e) => usShort(e.it),
        mainLabel: 'World',
        alt: { label: 'Outside the US', byPeriod: altBy, note: `The same charts without the US one. 2021 and 2022 are Billboard’s Global Excl. US year-end lists; later years have no free list.` },
      },

      river: {
        title: 'Genre river',
        blurb: 'Each band is a genre’s share of the year’s world hits, weighted by rank. Next to the US side, pop is bigger, hip-hop and R&B smaller, and country all but vanishes after 1980.',
        rows: periods.map((p) => {
          const v = new Array(fams.length + 1).fill(0);
          for (const e of byPeriod.get(p)) v[e.it.fam < 0 ? fams.length : e.it.fam] += pts(e.rank);
          const t = v.reduce((a, b) => a + b, 0) || 1;
          return { p, label: String(p), start: true, v: v.map((x) => x / t) };
        }),
        defaultPeriod: 1985,
        panelNote: (p) => `${INFO[p].src === 'tally' ? `From ${INFO[p].charts.length} national charts.` : INFO[p].src === 'yearend' ? 'From Billboard’s year-end Global 200.' : 'From songs that peaked in the Global 200’s top ten.'} Shares are of the year’s ranked songs, weighted by rank.`,
      },

      calendar: {
        title: 'Every global No. 1', unit: 'week', runs,
        facts: () => {
          const tops = songs.filter((x) => x.wk1), most = tops.reduce((a, b) => (b.wk1 > a.wk1 ? b : a));
          return `Billboard’s Global 200 starts in September 2020 and counts streams and sales from more than 200 territories. ${tops.length} songs have led it through ${HA.fmtDate(lastWeek)}; “${most.title}” holds the record at ${HA.plural(most.wk1, 'week')}. In ${differ} of ${raw.no1.length} weeks a different song was No. 1 once the US was taken out. No weekly world chart existed before this one.`;
        },
      },

      lanes: {
        title: 'Artist lanes',
        blurb: 'The eight biggest acts of each decade worldwide, ordered by their first hit. Each dot is a song in a year’s world top 40: big dots are top 10, ringed dots were the No. 1 song of the year. Tap a name for every song and its US peak.',
        ids: () => {
          const ids = new Set();
          for (let d = Math.floor(first / 10) * 10; d <= last; d += 10) {
            const t = new Map();
            for (const p of periods) if (p >= d && p < d + 10) for (const e of byPeriod.get(p)) e.it.acts.forEach((a, k) => t.set(a, (t.get(a) || 0) + (k < e.it.nLead ? 1 : 0.5) * pts(e.rank)));
            [...t].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([a]) => ids.add(a));
          }
          return [...ids].sort((a, b) => acts[a].t0 - acts[b].t0);
        },
        marks: (a) => acts[a].songs.map((i) => songs[i]).filter((x) => x.ranked && x.home.rank <= 40).map((x) => ({ t: x.t0, rank: x.home.rank, it: x })),
        extent: [first, last + 1],
      },
      entityPage: actPage,
      links: (x) => HA.searchLinks(`${x.title} ${x.credit}`, ['YouTube', 'Spotify', 'Apple Music']),
      about: () => about(D, raw, missShare),
    };
    return D;
  }

  // ── drawer ─────────────────────────────────────────────────────────────────
  function chartRow(r) {
    const bits = [];
    if (r.peak) bits.push(`No. ${r.peak}`);
    if (r.ye) bits.push(r.peak ? `No. ${r.ye} on its year-end list` : `No. ${r.ye} of the year`);
    if (r.weeks > 1) bits.push(HA.plural(r.weeks, 'week'));
    bits.push(r.peak ? `from ${r.when}` : String(r.y));
    return bits.join(', ');
  }
  function usStat(x) {
    if (x.us) return HA.stat('#' + x.us.peak, x.us.when ? `US Hot 100 peak, ${fmtYm(x.us.when)}` : 'US peak');
    return HA.stat(x.us === null ? 'None' : 'n/a', x.us === null ? 'never on the US Hot 100' : 'before the US Hot 100');
  }
  function openSong(x) {
    const D = HA.D;
    const scored = x.rows.filter((r) => r.c.weight), ones = x.rows.filter((r) => r.peak === 1).length;
    const best = x.entries.slice().sort((a, b) => a.rank - b.rank)[0];
    const others = x.entries.filter((e) => e !== best);
    HA.openDrawer(
      ...HA.drawerHead(x, x.title, x.credit),
      h('div', { class: 'd-acts' }, x.acts.map((a, k) => h('button', { onclick: () => HA.showEntity(a) }, D.acts[a].name + (k >= x.nLead ? ' (feat.)' : '') + (D.acts[a].from ? `, ${D.acts[a].from}` : '') + ' →'))),
      h('div', { class: 'd-stats' },
        x.home.rank < 999 ? HA.stat('#' + x.home.rank, `${x.home.alt ? 'outside the US' : 'worldwide'}, ${x.home.p}`) : null,
        usStat(x),
        scored.length ? HA.stat(scored.length, `countries charted${ones ? `, No. 1 in ${ones}` : ''}`) : null,
        x.g ? HA.stat('#' + x.g.peak, `Global 200 peak, ${HA.plural(x.g.weeks, 'week')} in its top 10`) : null),
      others.length ? h('p', { class: 'note' }, `Also ${others.map((e) => `#${e.rank} in ${e.y}`).join(', ')}.`) : null,
      x.wk1 || x.wk1x ? h('p', { class: 'note' }, `Weeks at global No. 1: ${x.wk1}. With the US left out: ${x.wk1x}.`) : null,
      x.rows.length ? h('div', { class: 'label-sm' }, 'Country by country') : null,
      x.rows.length ? h('dl', { class: 'd-meta' }, x.rows.flatMap((r) => [h('dt', {}, r.c.name), h('dd', {}, chartRow(r))])) : null,
      x.tsort ? h('p', { class: 'note' }, `TsorT’s own ranking, which also counts awards and critics’ lists, has it at No. ${x.tsort.pos} of ${x.tsort.year}.`) : null,
      h('div', { class: 'd-section' }, h('div', { class: 'label-sm' }, 'Listen'), D.links(x)));
  }

  // ── artist page ────────────────────────────────────────────────────────────
  let sortKey = 'date';
  function actPage(a, rerender, width) {
    const D = HA.D, pal = HA.palette(), act = D.acts[a];
    const songs = act.songs.map((i) => D.songs[i]).sort((p, q) => p.t0 - q.t0);
    const ranked = songs.filter((x) => x.ranked);
    const W = Math.max(320, width), H = W < 600 ? 280 : 340, pad = { l: 38, r: 14, t: 28, b: 24 };
    const t0 = Math.floor(act.t0) - 0.5, t1 = Math.max(Math.floor(act.t1) + 1.5, t0 + 4);
    const X = (t) => pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r);
    const Y = (r) => pad.t + ((Math.sqrt(r) - 1) / 9) * (H - pad.t - pad.b);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `World rank of every ${act.name} song` });
    const ax = s('g', { class: 'axis grid' });
    for (const r of [1, 5, 10, 20, 40, 70, 100]) ax.append(s('line', { x1: pad.l, x2: W - pad.r, y1: Y(r), y2: Y(r) }), s('text', { x: pad.l - 6, y: Y(r) + 4, 'text-anchor': 'end' }, '#' + r));
    const span = t1 - t0, step = span > 40 ? 10 : span > 16 ? 5 : span > 6 ? 2 : 1;
    for (let y = Math.ceil(t0 / step) * step; y <= t1; y += step) ax.append(s('text', { x: X(y), y: H - 6, 'text-anchor': 'middle' }, String(y)));
    svg.append(ax);
    for (const x of [...ranked].sort((p, q) => q.home.rank - p.home.rank)) {
      const c = s('circle', { class: 'dot', cx: X(x.t0), cy: Y(x.home.rank), r: x.home.rank === 1 ? 7 : x.home.rank <= 10 ? 5.5 : 4, fill: HA.famColour(pal, x.fam), stroke: x.home.rank === 1 ? pal.ink : pal.surface, 'stroke-width': 1.5, opacity: HA.lit(x.fam) ? 1 : 0.15 });
      HA.bindTip(c, () => D.tip(x), () => openSong(x));
      svg.append(c);
    }
    const placed = [];
    for (const x of [...ranked].sort((p, q) => p.home.rank - q.home.rank)) {
      if (placed.length >= 14) break;
      const text = x.title.length > 26 ? x.title.slice(0, 25) + '…' : x.title, half = text.length * 3.1;
      const lx = Math.min(W - pad.r - half, Math.max(pad.l + half, X(x.t0))), ly = Y(x.home.rank) - 10;
      const box = [lx - half, ly - 11, lx + half, ly + 3];
      if (placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      placed.push(box);
      svg.append(s('text', { class: 'peak-label', x: lx, y: ly, 'text-anchor': 'middle', 'pointer-events': 'none', opacity: HA.lit(x.fam) ? 1 : 0.3 }, text));
    }
    const usv = (x) => (x.us ? x.us.peak : 200);
    const rows = [...songs].sort(sortKey === 'rank' ? (p, q) => p.home.rank + (p.home.alt ? 500 : 0) - q.home.rank - (q.home.alt ? 500 : 0) : sortKey === 'us' ? (p, q) => usv(p) - usv(q) || p.home.rank - q.home.rank : (p, q) => p.t0 - q.t0);
    const th = (k, label, cls) => h('th', { class: cls, onclick: () => { sortKey = k; rerender(); } }, label + (sortKey === k ? ' ▾' : ''));
    const missed = songs.filter((x) => x.us === null).length;
    return h('div', {},
      h('div', { class: 'artist-head' },
        h('div', {},
          h('div', { class: 'd-fam' }, HA.swatch(act.fam), act.fam >= 0 ? D.fams[act.fam].label : 'Genre unknown', h('span', { class: 'note' }, ' · ' + D.srcLabels[act.src])),
          h('h1', {}, act.name)),
        h('div', { class: 'stats' },
          act.from ? HA.stat(act.from, 'from') : null,
          HA.stat(ranked.length, 'songs in a world top 100'),
          HA.stat(ranked.filter((x) => x.home.rank <= 10).length, 'in a year’s top 10'),
          HA.stat(missed, 'never on the US Hot 100'))),
      ranked.length ? h('div', { class: 'traj-wrap' },
        h('div', { class: 'mosaic-cap' }, h('span', { class: 'label-sm' }, 'World rank for the year'), h('span', { class: 'note' }, 'Higher is better; the scale stretches the top 10. Colour is each song’s genre.')),
        h('div', { class: 'traj' }, svg)) : null,
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, th('date', 'Year'), h('th', {}, 'Song'), th('rank', 'World', 'n'), th('us', 'US peak', 'n'), h('th', { class: 'n' }, 'No. 1 in'))),
        h('tbody', {}, rows.map((x) => h('tr', { class: 'row', onclick: () => openSong(x), style: { opacity: HA.lit(x.fam) ? 1 : 0.35 } },
          h('td', { class: 'num', style: { color: 'var(--muted)' } }, String(x.year)),
          h('td', {}, HA.swatch(x.fam, { marginRight: '8px' }), x.title, x.acts.indexOf(a) >= x.nLead ? h('span', { class: 'feat-tag' }, ' (feat.)') : ''),
          h('td', { class: 'n' }, x.ranked ? '#' + x.home.rank : '–'),
          h('td', { class: 'n' }, x.us ? '#' + x.us.peak : x.us === null ? 'none' : 'n/a'),
          h('td', { class: 'n' }, x.rows.length ? HA.plural(x.rows.filter((r) => r.peak === 1).length, 'country', 'countries') : '')))))));
  }

  // ── about ──────────────────────────────────────────────────────────────────
  function about(D, raw, missShare) {
    const link = HA.extLink, pc = (v) => Math.round(v * 100) + '%';
    const cs = D.countries.filter((c) => c.weight), usW = D.countries[0].weight;
    const sum = (y) => D.info[y].charts.reduce((t, id) => t + D.countries.find((c) => c.id === id).weight, 0);
    const late = D.periods.filter((p) => D.info[p].src === 'topten').map((p) => D.byPeriod.get(p).length);
    const span = (id) => { const ys = D.periods.filter((p) => D.info[p].src === 'tally' && D.info[p].charts.includes(id)); return ys.length ? `${ys[0]}–${ys[ys.length - 1]}` : ''; };
    return [
      h('p', {}, `The world side holds ${D.songs.length.toLocaleString()} songs by ${D.acts.length.toLocaleString()} acts, ${D.periods[0]} to ${D.periods[D.periods.length - 1]}. No official world chart existed until Billboard launched the Global 200 in September 2020, so this is a joined record, and the join shows: each year on the Wall says what it is built from.`),
      h('h2', {}, `Up to ${D.tallyLast}: a tally of national charts`),
      h('p', {}, 'For each country, a song earns 100 ÷ √(its best position), the same curve as the US side, scaled between ½ and 1¼ by how long it stayed next to that chart’s typical No. 1. Countries are then averaged, each weighted by the square root of its record sales in 2000 (IFPI figures), so big markets count for more without drowning the rest. New Zealand is not in the sales table we read, so its small weight is our estimate. ' + `The US carries ${pc(usW / sum(1985))} of the total in 1985. A year only counts the countries whose charts we have.`),
      h('p', {}, 'A song belongs to one year, when its chart runs centred. If it had two lives years apart, it is ranked in the bigger one: “Stand By Me” is a 1987 world hit here, not a 1961 one.'),
      h('div', { class: 'scroll-x' }, h('table', { class: 'song-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Country'), h('th', { class: 'n' }, 'Weight'), h('th', {}, 'Years covered'))),
        h('tbody', {}, cs.map((c) => h('tr', {}, h('td', {}, c.name), h('td', { class: 'n' }, Math.round(c.weight)), h('td', {}, span(c.id))))))),
      h('h2', {}, 'What it misses'),
      h('p', {}, 'This is the world of the big record markets. China, India, Korea, nearly all of Africa and Spanish-speaking Latin America are absent before 2021, so their hits are too. After 2009 the free chart archives thin out: 2010 to 2020 rests on six or seven countries, all of them rich and Western.'),
      h('p', {}, 'The charts differ in kind. Japan is Tokyo radio station J-Wave’s Tokio Hot 100, not the Oricon sales chart, so it leans toward foreign hits. Canada up to 1986 is Toronto’s CHUM chart, Poland and Belgium are radio charts, and Brazil and Italy are year-end lists only. Irish, Spanish and Finnish number ones appear on a song’s panel but do not score, since those lists hold nothing below No. 1.'),
      h('h2', {}, `From ${D.tallyLast + 1}: the Global 200`),
      h('p', {}, '2021 and 2022 are Billboard’s own year-end Global 200, top 100. Later year-end lists are not freely published in full, so from 2023 a year holds the songs that peaked in the Global 200’s top ten that year, ranked by weeks in the top ten ÷ √(best position). ' + `That is ${Math.min(...late)} to ${Math.max(...late)} songs a year. ` + 'It is a rough stand-in: tried on 2021 and 2022, it put 13 and then 9 of Billboard’s top 20 in its own. Also, a song that peaked in one year and lingered into the next sits only in the first. A ★ marks Billboard’s official No. 1 song of the year, which can differ from ours. Christmas standards are left out of these lists.'),
      h('h2', {}, 'How it compares with the US'),
      h('p', {}, `Every song is checked against the Hot 100 (through ${HA.fmtDate(raw.usLast)}) by title and artist. Among each year’s world top 40, ${pc(missShare(1960, 1969))} never reached the Hot 100 in the 1960s, ${pc(missShare(1980, 1989))} in the 1980s, ${pc(missShare(1990, 1999))} in the 1990s and ${pc(missShare(2010, 2019))} in the 2010s. “Never on the Hot 100” is exact but not the same as unheard: until December 1998 songs sent to radio without a single on sale could not chart, which is why “Don’t Speak” has no US peak. The Hot 100 itself began in August 1958; earlier US peaks come from Billboard’s charts before it.`),
      h('p', {}, '“Outside the US” on the Wall reruns the same tally without the American chart.'),
      h('h2', {}, 'Genres'),
      HA.famTable(D),
      h('p', {}, 'Songs and acts that also appear on the US side keep the genre they have there. Others take the artist’s genres on Wikidata, sorted into the same families. A few well-known acts that Wikidata lacks were classified by Claude and say so. Artist countries are mostly Wikidata’s: citizenship for people, place of origin for bands. Where it had none, several, or a namesake’s, we set the country an act is known as coming from by hand.'),
      HA.sourceTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, 'National charts: ', link('https://tsort.info/', 'TsorT, The World’s Music Charts'), ', version 2.9.0001, compiled by Steve Hawtin and others. We use its chart entries, not its ranking, which also counts awards, radio polls and critics’ lists.'),
        h('li', {}, 'Extra positions for 2000–2020 in Germany, France, Canada and Australia, and the IFPI market sizes: ', link('https://chart2000.com/', 'chart2000.com'), ', version 0.3.0074.'),
        h('li', {}, 'Global 200 number ones, top tens and the 2021–22 year-end lists: Wikipedia, starting from ', link('https://en.wikipedia.org/wiki/Billboard_Global_200', 'Billboard Global 200'), ' (CC BY-SA 4.0).'),
        h('li', {}, 'US peaks and most genres: the sources of the US side.'),
        h('li', {}, 'Artist countries and other genres: ', link('https://www.wikidata.org/', 'Wikidata'), ' (CC0).')),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ];
  }

  // ── quiz ───────────────────────────────────────────────────────────────────
  HA.questions = HA.questions || {};
  HA.questions.worldmusic = function (D) {
    const K = HA.quizKit, songs = D.songs, acts = D.acts;
    const quote = (t) => `“${t}”`;
    const lead = (x) => acts[x.acts[0]];
    const hits = songs.filter((x) => x.ranked && x.home.rank <= 40);
    const own = (a) => a.songs.map((i) => songs[i]).filter((x) => x.ranked && x.acts.indexOf(a.i) < x.nLead);
    const near = (y, gap, not) => { const o = new Set(); for (const x of hits) if (Math.abs(x.year - y) <= gap) for (const a of x.acts.slice(0, x.nLead)) if (!not.has(a)) o.add(acts[a]); return [...o]; };
    const place = (x) => `No. ${x.home.rank} worldwide in ${x.year}`;
    const usText = (x) => (x.us ? `US No. ${x.us.peak}` : 'never on the Hot 100');
    const low = (x) => x.title.toLowerCase();
    const kinds = {
      artist: { w: 5, make(c) {
        const x = c.item();
        if (!x) return null;
        const a = lead(x), wrong = K.some(K.band(near(x.year, 4, new Set(x.acts)), a), 3, K.likeFam(a.fam), (y) => y.name, new Set([a.name]));
        return { kicker: 'Who had the hit', prompt: quote(x.title), sub: String(x.year), subject: x, choices: K.choices(a, wrong, (y) => y.name), reveal: `${x.credit} · ${place(x)} · ${usText(x)}` };
      } },
      song: { w: 4, make(c) {
        const a = c.ent((e) => own(e).some(c.inScope));
        if (!a) return null;
        const x = K.pick(own(a).filter(c.inScope), K.known);
        if (!x) return null;
        const wrong = K.some(K.band(hits.filter((y) => !y.acts.includes(a.i) && Math.abs(y.year - x.year) <= 4), x), 3, K.likeFam(x.fam), low, new Set([low(x)]));
        return { kicker: 'Which was a hit for', prompt: a.name, subject: x, choices: K.choices(x, wrong, (y) => quote(y.title), (y) => String(y.year), (y) => (y === x ? '' : y.credit)), reveal: `${quote(x.title)} · ${place(x)}` };
      } },
      missed: { w: 3, make(c) {
        // Big worldwide, absent from the US chart: the point of this side of the site.
        const x = c.item((y) => y.us === null && y.year < 2024);
        if (!x) return null;
        const wrong = K.some(hits.filter((y) => y.us && y.us.peak <= 20 && Math.abs(y.year - x.year) <= 5), 3, K.known, low, new Set([low(x)]));
        return { kicker: 'Big everywhere but there', prompt: 'Which of these never made the US Hot 100?', subject: x, choices: K.choices(x, wrong, (y) => quote(y.title), (y) => `${lead(y).name}, ${y.year}`, usText), reveal: `${quote(x.title)} was ${place(x)}` };
      } },
      from: { w: 2.5, make(c) {
        const a = c.ent((e) => e.from && own(e).some(c.inScope));
        if (!a) return null;
        const pool = [...new Set(acts.filter((e) => e.from && e.from !== a.from && own(e).length).map((e) => e.from))].map((name) => ({ name, n: acts.filter((e) => e.from === name).length })).filter((e) => e.n >= 4);
        const wrong = K.some(pool, 3, (e) => Math.sqrt(e.n), (e) => e.name, new Set([a.from]));
        const top = own(a).sort((x, y) => y.fame - x.fame)[0];
        return { kicker: 'Where are they from', prompt: a.name, sub: `${quote(top.title)}, ${top.year}`, subject: a, entity: true, choices: K.choices({ name: a.from }, wrong, (e) => e.name), reveal: `${a.name}: ${a.from}` };
      } },
      when: { w: 2.5, make(c) {
        const x = c.item();
        return x && { kicker: 'When was this a hit', prompt: quote(x.title), sub: x.credit, subject: x, year: x.year, ok: [x.year, Math.floor(x.t0)], tol: [1, 3], reveal: `${place(x)} · ${usText(x)}` };
      } },
      whohits: { w: 2.5, make(c) {
        const a = c.ent((e) => own(e).length >= 3);
        if (!a) return null;
        const top = own(a).sort((x, y) => y.fame - x.fame).slice(0, 3);
        const wrong = K.some(K.band(near(top[0].year, 6, new Set([a.i])).filter((e) => own(e).length >= 2), a), 3, K.likeFam(a.fam), (e) => e.name, new Set([a.name]));
        return { kicker: 'Whose hits were these', prompt: top.map((x) => quote(x.title)).join(', '), subject: a, entity: true, choices: K.choices(a, wrong, (e) => e.name), reveal: `${a.name}${a.from ? `, ${a.from}` : ''}: ${HA.plural(own(a).length, 'world hit')}` };
      } },
      yearhit: { w: 2, make(c) {
        const y = c.year();
        if (y == null) return null;
        const list = (D.byPeriod.get(y) || []).map((e) => e.it).filter((x) => x.year === y && c.famOk(x));
        const x = K.pick(c.level === 'deeper' ? list.slice(10, 30) : list.slice(0, 10));
        if (!x) return null;
        const wrong = K.some(K.band(hits.filter((z) => Math.abs(z.year - y) >= 4 && Math.abs(z.year - y) <= 15), x), 3, K.likeFam(x.fam), low, new Set([low(x)]));
        return { kicker: String(y), prompt: 'Which of these was a world hit that year?', subject: x, choices: K.choices(x, wrong, (z) => quote(z.title), (z) => z.credit, (z) => String(z.year)), reveal: `${quote(x.title)} was ${place(x)}` };
      } },
      first: { w: 0.7, make(c) {
        const a = c.item();
        if (!a) return null;
        const b = K.pick(c.top.filter((x) => x !== a && low(x) !== low(a) && Math.abs(x.year - a.year) >= 2 && Math.abs(x.year - a.year) <= 10));
        if (!b) return null;
        const [x, y] = a.year < b.year ? [a, b] : [b, a];
        return { kicker: 'Which came first', prompt: 'Which was a hit first?', subject: a, choices: K.shuffle([{ label: quote(x.title), sub: x.credit, reveal: String(x.year), ok: true }, { label: quote(y.title), sub: y.credit, reveal: String(y.year), ok: false }]), reveal: `${quote(x.title)} (${x.year}) came ${HA.plural(y.year - x.year, 'year')} before ${quote(y.title)} (${y.year})` };
      } },
    };
    return { kinds, items: hits, ents: acts.filter((a) => own(a).some((x) => x.home.rank <= 40)), yearOf: (x) => x.year, entItems: own };
  };

  HA.domains.worldmusic = { id: 'worldmusic', medium: 'music', region: 'world', label: 'Music', dataId: 'worldmusic-data', dataUrl: 'data/worldmusic.json', build };
})();
