// World print: the best-selling paid daily newspapers, in the six years a
// worldwide list was published. Shares its views with js/print.js; colour is
// country rather than genre, since that is what the lists record.
(function () {
  const HA = globalThis.HA, h = HA.h;
  const copies = HA.printCopies;
  const TOP = 13; // the shortest list

  const WORLD = {
    depth: TOP, perDecade: 25, searchWord: 'newspaper', imageWord: 'newspaper front page', imageLabel: 'Front pages ↗',
    chart: 'Copies per day, by list', unit: (n) => (n === 1 ? 'list' : 'lists'),
    gapNote: 'Only six worldwide lists were found, so most years are blank.',
    fame: (x) => ((x.no1 ? 2 : x.top10 ? 1.4 : 0.5) + 0.25 * x.runs.length) * (/^(United|Germany)/.test(x.sub) ? 2 : 1),
    meta: (items, ps) => ({
      id: 'worldprint', label: 'Print', noun: 'newspaper', nouns: 'Newspapers', famNoun: 'country', entityNoun: 'newspaper', entityNouns: 'Newspapers',
      searchHint: 'Find a newspaper',
      subtitle: `The world’s best-selling daily papers · ${ps.length} lists, ${ps[0]} – ${ps[ps.length - 1]}`,
      tabs: [['wall', 'Wall'], ['genres', 'Countries'], ['lanes', 'Papers']],
      srcLabels: ['No country', 'Country as given in the source list'],
      decadeLabel: (d) => `${d}s`,
    }),
    wall: (ps, info) => ({
      rows: 50, topNs: [10, 20, 50], defaultN: 20,
      blurb: 'The daily papers that sold the most copies anywhere, coloured by country. Japan’s papers stay on top the whole way, India’s climb, and Britain’s and America’s slide off. Worldwide lists were only published now and then: these are the six found.',
      caption: `Top 50 where the list runs that far: ${ps.map((p) => p + (info.get(p).n < 50 ? ` (${info.get(p).n})` : '')).join(', ')}`,
    }),
    river: (info) => ({
      title: 'Where the biggest papers are',
      blurb: `Each block is a country’s share of the copies sold by the top ${TOP} papers on that list. ${TOP} is as deep as the shortest list goes. Blank stretches are years with no list.`,
      defaultPeriod: 2014,
      panelNote: (p) => (info.get(p) ? `${info.get(p).basis}. Shares here are of the whole list, ${info.get(p).n} papers.` : `No worldwide list was found for ${p}.`),
    }),
    lanes: {
      title: 'Paper lanes',
      blurb: 'The biggest papers of each decade. Each dot is a list the paper made: big dots are top 10, ringed dots sold the most. Tap a name for its copies on each list.',
    },
    about: (D, raw) => [
      h('p', {}, `The world side holds six lists of the best-selling paid daily newspapers, from ${D.periods[0]} to ${D.periods[D.periods.length - 1]}: ${D.items.length} papers from ${new Set(D.items.map((x) => x.sub)).size} countries.`),
      h('h2', {}, 'What is counted'),
      h('p', {}, 'Paid copies on an average day. Free papers and weeklies are left out. No one audits the whole world: the World Association of Newspapers (now WAN-IFRA) gathered each country’s own figures, some audited and some claimed by the publishers, and warned that not all of them were independently checked.'),
      h('h2', {}, 'Read with care'),
      h('ul', {},
        h('li', {}, 'The 2003 and 2005 lists appear to add Japan’s morning and evening editions together; later ones appear to count one edition. Yomiuri’s fall from 14 to 10 million looks like that change, not lost readers.'),
        h('li', {}, 'USA Today jumps from 1.7 million on the 2014 list to 4.1 million in 2016. That points to a change in what was counted, probably digital copies, not to new readers of the printed paper.'),
        h('li', {}, 'The lists run to different depths: 50 papers are kept from the first four, 20 from 2016 and 13 from 2025.'),
        h('li', {}, 'No open WAN-IFRA list was found after 2016. The 2025 column is Wikipedia’s gathering of national audits, with periods that differ from paper to paper. It names only one Chinese paper; others may belong there but have no recent figure.'),
        h('li', {}, 'Each list uses the latest figure its makers had, often from the year before.'),
        h('li', {}, 'World magazines are not here. The national lists found cover about a dozen countries in different years, too uneven to rank together.')),
      h('h2', {}, 'Countries'),
      HA.famTable(D),
      h('h2', {}, 'Sources'),
      h('ul', {}, raw.years.map((y) => h('li', {}, `${y.y}: `, HA.extLink(raw.sources[y.src][1], raw.sources[y.src][0]), '.'))),
      h('p', { class: 'note' }, `Data built ${raw.built}.`),
    ],
  };

  HA.domains.worldprint = { id: 'worldprint', medium: 'print', region: 'world', label: 'Print', dataId: 'worldprint-data', dataUrl: 'data/worldprint.json', build: (raw) => HA.printDomain(raw, WORLD) };

  HA.questions.worldprint = function (D) {
    const K = HA.quizKit, papers = D.items, countries = [...new Set(papers.map((x) => x.sub))];
    const at = (x, y) => x.runs.find((r) => r.p === y);
    // A name that gives its country away is no question.
    const plain = (x) => !/Hindu|India|New York|Los Angeles|Chicago|Washington|USA|Beijing|Guangzhou|Wuhan|Korea|China|Tokyo|Hokkaido|Nippon|Taiwan|Thai|People/i.test(x.title);
    const kinds = {
      country: { w: 3, make(c) {
        const x = c.item(plain);
        if (!x) return null;
        return { kicker: 'Which country', prompt: x.title, sub: 'Where is this paper sold?', subject: x,
          choices: K.choices(x.sub, K.shuffle(countries.filter((k) => k !== x.sub)).slice(0, 3), (k) => k), reveal: `${x.title} is from ${x.sub}: ${copies(x.peak.n)} copies a day in ${x.peak.p}` };
      } },
      name: { w: 2, make(c) {
        const x = c.item(plain);
        if (!x) return null;
        const wrong = K.some(papers.filter((p) => p.sub !== x.sub && plain(p)), 3, K.known, (p) => p.title);
        return { kicker: 'Name the paper', prompt: `Which of these is sold in ${x.sub.replace(/^United/, 'the United')}?`, subject: x,
          choices: K.choices(x, wrong, (p) => p.title, () => '', (p) => p.sub), reveal: `${x.title} is from ${x.sub}` };
      } },
      most: { w: 2, make(c) {
        const y = c.year();
        if (y == null) return null;
        const list = D.byPeriod.get(y), e = K.pick(list.slice(0, c.level === 'deeper' ? 30 : 12).filter((r) => c.famOk(r.it)), (r) => r.it.fame);
        if (!e) return null;
        const wrong = K.some(list.filter((r) => r.value < e.value * 0.9), 3, (r) => K.known(r.it), (r) => r.it.title);
        return { kicker: `The ${y} list`, prompt: 'Which sold the most copies a day?', subject: e.it,
          choices: K.choices(e, wrong, (r) => r.it.title, (r) => r.it.sub, (r) => copies(r.value)), reveal: `${e.it.title} sold ${copies(e.value)} a day, No. ${e.rank} on the ${y} list` };
      } },
      sold: { w: 1.2, make(c) {
        const y = c.year(), x = y != null && c.item((p) => at(p, y));
        if (!x) return null;
        const n = at(x, y).n, up = K.pick([0, 1, 2, 3]); // where the true figure falls among the four
        const near = [0, 1, 2, 3].map((k) => n * Math.pow(1.6, k - up));
        return { kicker: `The ${y} list`, prompt: x.title, sub: `How many copies did it sell a day? (${x.sub})`, subject: x,
          choices: near.map((v) => ({ label: copies(v), sub: '', reveal: '', ok: v === n })), reveal: `${x.title} sold ${copies(n)} a day, No. ${at(x, y).rank} on the ${y} list` };
      } },
      first: { w: 1.5, make(c) {
        const y = c.year(), a = y != null && c.item((x) => at(x, y));
        if (!a) return null;
        const b = K.pick(papers.filter((x) => x !== a && at(x, y) && Math.abs(Math.log(at(x, y).n / at(a, y).n)) > 0.2), K.known);
        if (!b) return null;
        const [x, z] = at(a, y).n > at(b, y).n ? [a, b] : [b, a];
        return { kicker: `The ${y} list`, prompt: 'Which sold more copies a day?', subject: a,
          choices: K.shuffle([[x, true], [z, false]].map(([p, ok]) => ({ label: p.title, sub: p.sub, reveal: copies(at(p, y).n), ok }))), reveal: `${x.title} ${copies(at(x, y).n)}, ${z.title} ${copies(at(z, y).n)}` };
      } },
    };
    return { kinds, items: papers, ents: [], yearOf: (x) => x.home.p, years: (x) => x.runs.map((r) => r.p) };
  };
})();
