// Boot and routing. The hash is "#<domain>-<view>" (e.g. #movies-wall); the
// artifact host only passes plain tokens through, so no "?" or "=" state.
// Each domain's data is inlined in the shipped build (parsed on first use) and
// fetched from data/ in dev.
(function () {
  const HA = globalThis.HA;
  // The deploy adds "?v=<commit>" to every css and js address (pages.yml), and the
  // data takes the same one, so a browser never mixes files from two versions.
  const VERSION = new URL(document.currentScript.src || location.href).search.match(/^\?v=\w+$/)?.[0] || '';
  // A domain is one medium in one region. The US ones have plain ids ("music"),
  // the worldwide ones are prefixed ("worldmusic"); both carry medium and region.
  const MEDIA = ['music', 'movies', 'tv', 'books', 'print'];
  const REGIONS = [['us', 'US'], ['world', 'World']];
  const ORDER = [...MEDIA, ...MEDIA.map((m) => 'world' + m)];
  const mediumOf = (id) => HA.domains[id].medium || id;
  const regionOf = (id) => HA.domains[id].region || 'us';
  const idFor = (medium, region) => available.find((id) => mediumOf(id) === medium && regionOf(id) === region);
  const built = new Map();
  const mounted = new Set();
  let available = [];

  async function rawData(reg) {
    const inline = document.getElementById(reg.dataId);
    if (inline) return JSON.parse(inline.textContent);
    const res = await fetch(reg.dataUrl + VERSION);
    if (!res.ok) throw new Error(`${reg.dataUrl}: ${res.status}`);
    return res.json();
  }
  async function domain(id) {
    if (!built.has(id)) built.set(id, HA.domains[id].build(await rawData(HA.domains[id])));
    return built.get(id);
  }
  async function findAvailable() {
    const inlined = document.querySelector('script[type="application/json"]'); // the one-file build
    const has = async (id) => {
      const reg = HA.domains[id];
      if (!reg) return false;
      if (inlined) return !!document.getElementById(reg.dataId);
      try { return (await fetch(reg.dataUrl + VERSION, { method: 'HEAD' })).ok; } catch { return false; } // not built yet
    };
    const found = await Promise.all(ORDER.map(has));
    return ORDER.filter((id, i) => found[i]);
  }

  function parseHash() {
    const t = location.hash.slice(1);
    if (t === 'about') return { dom: HA.state.domain || available[0], view: 'about' };
    const [dom, view] = t.includes('-') ? t.split('-') : ['music', t];
    return { dom: available.includes(dom) ? dom : available[0], view: view || 'wall' };
  }

  function renderSwitcher() {
    const el = document.getElementById('domains');
    const region = regionOf(HA.state.domain), medium = mediumOf(HA.state.domain);
    const view = (id) => (HA.state.view === 'about' ? 'wall' : HA.state.view);
    const rs = document.getElementById('regions');
    rs.hidden = !available.some((id) => regionOf(id) === 'world');
    // Switching region keeps the medium; where the other region has no such chart, it opens its first one.
    rs.replaceChildren(...REGIONS.map(([r, label]) => {
      const id = idFor(medium, r) || available.find((x) => regionOf(x) === r);
      return HA.h('button', { 'aria-pressed': String(r === region), disabled: !id, onclick: () => { location.hash = `${id}-${view(id)}`; } }, label);
    }));
    const ids = available.filter((id) => regionOf(id) === region);
    el.hidden = ids.length < 2;
    el.replaceChildren(...ids.map((id) => HA.h('button', {
      'aria-pressed': String(id === HA.state.domain),
      onclick: () => { location.hash = `${id}-${view(id)}`; },
    }, HA.domains[id].label)));
  }
  function renderTabs() {
    const nav = document.getElementById('tabs');
    nav.replaceChildren(...HA.D.tabs.map(([v, label]) => HA.h('a', { href: `#${HA.state.domain}-${v}`, 'data-view': v }, label)),
      HA.h('a', { href: '#about', 'data-view': 'about' }, 'About'));
  }

  async function show() {
    let { dom, view } = parseHash();
    const D = await domain(dom);
    if (HA.D !== D) {
      HA.D = D;
      HA.state.domain = dom;
      HA.state.spot = null;
      HA.state.entity = null;
      HA.closeDrawer();
      document.getElementById('wm-sub').textContent = D.subtitle;
      HA.renderLegend();
      renderTabs();
      HA.emit('domain');
    }
    // A view this medium lacks (TV has no No. 1s) falls back to the Wall, and the
    // address follows. Old links to the quiz tab open the Wall with the quiz alongside.
    const quiz = view === 'quiz';
    if (view !== 'about' && !D.tabs.some(([v]) => v === view)) {
      view = 'wall';
      history.replaceState(null, '', `#${dom}-wall`);
    }
    HA.state.view = view;
    renderSwitcher();
    for (const el of document.querySelectorAll('main > .view')) el.hidden = el.id !== 'view-' + view;
    document.querySelectorAll('#tabs a').forEach((a) => (a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    const el = document.getElementById('view-' + view);
    if (!mounted.has(view)) { HA.views[view].mount(el); mounted.add(view); }
    HA.untip();
    HA.views[view].render();
    if (quiz) HA.quiz.open();
  }

  async function boot() {
    available = await findAvailable();
    HA.available = available;
    HA.inRegion = () => available.filter((id) => regionOf(id) === regionOf(HA.state.domain));
    if (!available.length) throw new Error('no data found; run tools/build.mjs');
    HA.initSearch();
    document.getElementById('drawer-close').addEventListener('click', HA.closeDrawer);
    document.getElementById('quiz-open').addEventListener('click', () => HA.D && HA.quiz.open());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') HA.closeDrawer(); });
    // Canvas and SVG fills read colours once, so repaint when the theme flips.
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => HA.emit('theme'));
    new MutationObserver(() => HA.emit('theme')).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    addEventListener('hashchange', () => show().catch(fail));
    await show();
    document.getElementById('loading').remove();
  }
  const fail = (err) => {
    const el = document.getElementById('loading') || document.getElementById('main');
    el.prepend(HA.h('p', { class: 'loading' }, 'Something went wrong: ' + err.message));
    console.error(err);
  };
  boot().catch(fail);
})();
