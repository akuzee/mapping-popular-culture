// Reads the values Wikipedia editors put in film infoboxes: grosses in several
// currencies, release dates, and lists of people, countries and languages.
// Used by tools/build-worldmovies.mjs and checked in tools/test-worldmovies.mjs.

const ENT = { amp: '&', nbsp: ' ', ndash: '–', thinsp: ' ', quot: '"' };
// Wikitext → plain text, list items apart as "\n".
export function plain(src) {
  let t = (src || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?(?:<\/ref>|$)/g, '')
    .replace(/&(\w+);/g, (m, e) => ENT[e] ?? m).replace(/&#160;/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(?:small|div|span|li|ul|nowiki|s|sup|sub|p|b|i)[^>]*>/gi, ' ')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+\s?([^\]]*)\]/g, '$1');
  // Innermost templates first.
  for (let k = 0; k < 8 && /\{\{/.test(t); k++) {
    t = t.replace(/\{\{([^{}]*)\}\}/g, (m, body) => {
      const parts = body.split('|').map((x) => x.trim());
      const name = parts[0].toLowerCase();
      const args = parts.slice(1).filter((a) => !/^[a-z_ ]+\s*=/i.test(a) || /^\d+\s*=/.test(a)).map((a) => a.replace(/^\d+\s*=\s*/, ''));
      if (/^(usd|us\$|us dollar|\$)$/.test(name)) return ' $' + (args[0] || '');
      if (/^(inr|₹|rs|rs\.|indian rupee|indian rupees)$/.test(name)) return ' ₹' + (args[0] || '');
      if (/^(jpy|¥|yen|jp¥)$/.test(name)) return ' JPY ' + (args[0] || '');
      if (/^(cny|rmb|cn¥|renminbi)$/.test(name)) return ' CNY ' + (args[0] || '');
      if (/^(krw|₩|won)$/.test(name)) return ' KRW ' + (args[0] || '');
      if (/^(gbp|£|pound sterling)$/.test(name)) return ' £' + (args[0] || '');
      if (/^(euro|eur|€)$/.test(name)) return ' €' + (args[0] || '');
      if (/^(php|philippine peso|₱)$/.test(name)) return ' PHP ' + (args[0] || '');
      if (/^(aud|a\$|au\$)$/.test(name)) return ' AUD ' + (args[0] || '');
      if (/^(hkd|hk\$)$/.test(name)) return ' HKD ' + (args[0] || '');
      if (/^(inrconvert|indian rupee convert)/.test(name)) return ` ₹${args[0]} ${{ c: 'crore', l: 'lakh', m: 'million', b: 'billion' }[args[1]] || ''}`;
      if (/^(ubl|unbulleted list|plainlist|plain list|flatlist|hlist|cslist|collapsible list|ubl2)$/.test(name)) return '\n' + args.join('\n') + '\n';
      if (/^(nowrap|nobr|nbsp|small|lang|abbr|tooltip|nts|formatnum:|ill|interlanguage link|sortname|sort|raise|big|native name|bdi|asiantitle|nihongo|langx|transl)/.test(name)) return ' ' + (/^(lang|transl|sort$)/.test(name) ? args[1] || '' : name === 'sortname' ? args.slice(0, 2).join(' ') : name === 'nbsp' ? ' ' : args[0] || '') + ' ';
      if (/^(est|estimation|estimated|circa|c\.|approx)/.test(name)) return ' est. ' + (args[0] || '');
      return ' ';
    });
  }
  return t.replace(/'{2,}/g, '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/^\s*[*•]\s*/gm, '').trim();
}

const SYM = [
  ['USD', /^US\$|^USD|^\$/i], ['INR', /₹|Rs\.?|INR|rupees?/i], ['CNY', /CNY|RMB|CN¥|元|yuan/i], ['JPY', /JPY|JP¥|yen/i], ['HKD', /HK\$|HKD/i], ['KRW', /KRW|₩/i],
  ['AUD', /A\$|AU\$|AUD/], ['CAD', /C\$|CA\$/], ['TWD', /NT\$/], ['RUB', /₽|RUB|rubles?/i], ['TRY', /₺/], ['PHP', /₱|PHP/], ['GBP', /£|GBP/], ['EUR', /€|EUR/],
  ['BRL', /R\$/], ['MXN', /MX\$/], ['SGD', /S\$/], ['YEN?', /¥/],
];
const MULT = { million: 1e6, billion: 1e9, crore: 1e7, crores: 1e7, cr: 1e7, lakh: 1e5, lakhs: 1e5, m: 1e6, bn: 1e9, b: 1e9, mn: 1e6 };
const DOMESTIC = /\b(?:u\.?s\.?a?|united states|north america|domestic|canada|u\.s\.\/canada)\b/i;
const WORLD = /world\s*-?wide|\bglobal|\bww\b|\btotal\b/i;

// Every amount in a gross field: [{cur, v, dom, world, rental, where}].
export function amounts(src) {
  const out = [];
  // "€19,5 million" is a decimal comma, not nineteen thousand.
  for (const line of plain(src).replace(/(\d),(\d{1,2})(?=\s*(?:million|billion|crore|lakh))/gi, '$1.$2').split('\n')) {
    const re = /((?:HK|US|A|AU|C|CA|NT|R|MX|S)?\$|USD|₹|Rs\.?|INR|CNY|RMB|CN¥|JPY|JP¥|¥|HKD|KRW|₩|AUD|₽|RUB|₺|₱|PHP|£|GBP|€|EUR)?\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:[–—-]|to)\s*(?:US)?[$₹¥£€]?\s*(\d[\d,]*(?:\.\d+)?))?\s*(million|billion|crores?|lakhs?|cr|bn|mn|m|b)?\b\.?\s*(yen|yuan|rupees|won|USD|RMB)?/gi;
    const hits = [...line.matchAll(re)].filter((m) => m[1] || m[5] || /crore|lakh/i.test(m[4] || ''));
    hits.forEach((m, k) => {
      const tail = line.slice(m.index + m[0].length, hits[k + 1]?.index ?? line.length);
      const head = k === 0 ? line.slice(0, m.index) : '';
      const ctx = head + ' ' + tail;
      const s = m[1] || m[5] || '₹';
      const cur = SYM.find(([, r]) => r.test(s))?.[0] || 'USD';
      const v = +m[2].replace(/,/g, '') * (MULT[(m[4] || '').toLowerCase()] || 1);
      const where = (ctx.match(/\(([^)]*)\)/) || [])[1] || '';
      const abroad = /international|overseas|foreign|other (?:territor|countr|market)/i.test(ctx);
      out.push({ cur, v, abroad, dom: DOMESTIC.test(ctx) && !WORLD.test(ctx) && !abroad, world: WORLD.test(ctx), rental: /rental|admission|ticket|nett?\b|budget|share\b|\bdistributor/i.test(ctx), where });
    });
  }
  return out;
}

// The worldwide gross in dollars: {usd, how} where how is
//   'usd'      a dollar figure not marked as covering only one country
//   'world'    a dollar figure marked worldwide
//   'fx'       converted from another currency at the release year's average rate
//   'domestic' only a US/Canada figure is given
export function gross(src, year, country, fx) {
  // Italian lire are often written with a pound sign.
  const lire = /lir[ae]|₤|\bITL\b/i.test(src) || (/italy/i.test(country) && year < 2002);
  const as = amounts(src).filter((a) => !a.rental && a.v >= 1e4 && !(lire && a.cur === 'GBP'));
  const usd = as.filter((a) => a.cur === 'USD');
  const w = usd.filter((a) => a.world);
  if (w.length) return { usd: Math.max(...w.map((a) => a.v)), how: 'world' };
  const home = usd.find((a) => a.dom), away = usd.find((a) => a.abroad);
  if (home && away) return { usd: home.v + away.v, how: 'world' };
  const open = usd.filter((a) => !a.dom && !a.abroad);
  if (open.length) return { usd: Math.max(...open.map((a) => a.v)), how: 'usd' };
  const conv = as.filter((a) => a.cur !== 'USD').map((a) => {
    let cur = a.cur === 'YEN?' ? (/china|hong kong/i.test(country) ? 'CNY' : 'JPY') : a.cur;
    const r = fx[cur];
    if (!r) return null;
    const ys = Object.keys(r).map(Number);
    const rate = r[Math.max(Math.min(year, Math.max(...ys)), Math.min(...ys))];
    return rate ? { usd: a.v / rate, how: 'fx', cur, local: a.v } : null;
  }).filter(Boolean).sort((a, b) => b.usd - a.usd);
  if (conv.length) return conv[0];
  if (usd.length) return { usd: Math.max(...usd.map((a) => a.v)), how: 'domestic' };
  return null;
}

// {{Film date|1997|11|01|Tokyo Festival|1997|12|19|United States}} → the first
// general release, skipping festival and gala screenings when a later one is given.
const PREVIEW = /festival|cannes|venice|berlin|berlinale|sundance|toronto|tiff|premiere|tokyo international|telluride|sxsw|annecy|theat(?:er|re)|cinema|palace|odeon|empire|los angeles|new york city|london|hollywood|westwood|leicester|fest\b|biff|afi/i;
export function released(src) {
  const m = (src || '').match(/\{\{\s*(?:film date|filmdate|release date|start date|film release date)[^|]*\|([\s\S]*?)\}\}/i);
  const dates = [];
  if (m) {
    const args = plain(m[1].replace(/\|/g, '\u0001')).split('\u0001').map((x) => x.trim()).filter((x) => !/^(?:df|TV|ref\d*|dy|mf)\s*=/i.test(x));
    for (let i = 0; i < args.length;) {
      if (!/^\d{4}$/.test(args[i])) { i++; continue; }
      const d = [+args[i]]; i++;
      while (i < args.length && d.length < 3 && /^\d{0,2}$/.test(args[i])) d.push(+args[i++] || 0);
      const place = i < args.length && !/^\d{4}$/.test(args[i]) ? args[i++] : '';
      dates.push({ y: d[0], m: d[1] || 0, d: d[2] || 0, place });
    }
  } else {
    const y = plain(src).match(/\b(19|20)\d\d\b/);
    if (y) dates.push({ y: +y[0], m: 0, d: 0, place: '' });
  }
  const key = (x) => x.y * 1e4 + (x.m || 12) * 100 + (x.d || 28);
  dates.sort((a, b) => key(a) - key(b));
  return dates.find((d) => !PREVIEW.test(d.place)) || dates[0] || null;
}

// A list of names: wiki links and bullets, without credits in brackets.
export function names(src) {
  const t = plain(src).replace(/\([^)]*\)/g, ' ');
  const out = [];
  for (const part of t.split(/\n|,|;| · |\/| and | & /)) {
    const n = part.replace(/^(?:see below|starring|directed by)\s*:?/i, '').replace(/\s+/g, ' ').trim().replace(/[.:]$/, '');
    if (n && n.length < 40 && !/["“:]/.test(n) && /[A-Za-zÀ-ÿ]/.test(n) && !/^(see|jr|sr|uncredited|various|narrat)/i.test(n)) out.push(n);
  }
  return [...new Set(out)];
}
