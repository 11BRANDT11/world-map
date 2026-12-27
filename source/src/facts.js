// The numbers behind the map: countries, states, provinces, counties, cities and towns, and the cards that show them.
import { $, RAD, KM, el, num, short, rough, plain, json, get, clamp, mix, wait, phone, once, pixels, at } from './util.js';

/* ---------- years: a number every 5 years, straight lines between ---------- */
export const Y0 = 1975, Y1 = 2030, NOW = 2025, time = { year: NOW };
const step5 = (y = time.year) => { const f = (y - Y0) / 5, i = Math.min(Math.floor(f), (Y1 - Y0) / 5 - 1); return [i, f - i]; };
export const inYear = (v, y) => { const [i, t] = step5(y); return mix(v[i], v[i + 1], t); };

export const D = { countries: [], cities: [], cams: [], peaks: [], states: [], nat: {}, econ: {} }, US = { st: null, counties: null, places: {}, busy: new Set() }, WR = { all: null, of: {} };
export const opts = { charts: true, jump: '', trade() {}, lines() {}, changed() {}, pick() {} }; // changed: new borders arrived. pick(thing): outline this on the map.

/* ---------- borders: packed as steps of 1/10000 degree ---------- */
export function geo(i) {
  if (i.geo) return i.geo; const b = i.bb = [999, 999, -999, -999];
  return i.geo = i.raw.map(r => { const o = new Float32Array(r.length); let x = 0, y = 0; for (let k = 0; k < r.length; k += 2) { x += r[k]; y += r[k + 1]; const a = o[k] = x / 1e4, c = o[k + 1] = y / 1e4; if (a < b[0]) b[0] = a; if (c < b[1]) b[1] = c; if (a > b[2]) b[2] = a; if (c > b[3]) b[3] = c; } return o; });
}
function holds(i, lat, lng) {
  const g = geo(i), b = i.bb; if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) return false; let on = false;
  for (const r of g) for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) if ((r[k + 1] > lat) !== (r[j + 1] > lat) && lng < (r[j] - r[k]) * (lat - r[k + 1]) / (r[j + 1] - r[k + 1]) + r[k]) on = !on;
  return on;
}
export const countyAt = (lat, lng) => US.counties?.find(i => holds(i, lat, lng)), regionAt = (lat, lng) => WR.all?.find(i => holds(i, lat, lng));
export const placeAt = (lat, lng) => { let best = null; for (const s in US.places) for (const i of US.places[s]) if (holds(i, lat, lng) && (!best || i.s[0] < best.s[0])) best = i; return best; };

/* ---------- loading ---------- */
const thing = (a, st, county) => ({ name: a[0], kind: a[1], lat: a[2], lng: a[3], pop: a[4], hist: a[5], s: a[6], raw: a[7], st, county, co: a[8] });
export const loadUS = once(() => Promise.all([json('us/states.json'), json('us/counties.json')]).then(([s, c]) => {
  for (const k in s) Object.assign(s[k], { st: k, state: true }); US.st = s; US.counties = c.map(a => Object.assign(thing([a[1], '', ...a.slice(2)], a[0].slice(0, 2), true), { id: a[0] })); US.byId = Object.fromEntries(US.counties.map(i => [i.id, i]));
  for (const k in MEASURE) { const m = MEASURE[k]; if (m.cuts) continue; const v = US.counties.map(m.f).filter(Number.isFinite).sort((a, b) => a - b); m.cuts = [.1, .3, .5, .7, .9].map(q => v[Math.floor(q * v.length)]); } opts.changed();
}));
const stateP = {};
export async function loadState(st) { // every city and town of one state
  await loadUS(); if (!US.st[st] || st === 'US') return; return stateP[st] ||= json(`us/${st}.json`).then(l => { US.places[st] = l.map(a => thing(a, st, false)); const old = Object.keys(US.places).filter(s => s !== st && s !== '48'); if (old.length > (phone ? 3 : 9)) { delete US.places[old[0]]; delete stateP[old[0]]; } opts.changed(); }).catch(e => { delete stateP[st]; throw e; });
}
export const statesIn = (W, S, E, N) => US.st ? Object.keys(US.st).filter(k => { const b = US.st[k].box; return b && b[0] < E && b[2] > W && b[1] < N && b[3] > S; }) : [];
export const loadWR = once(() => json('regions.json').then(l => {
  WR.all = l.map(a => ({ name: a[0], kind: a[1], lat: a[2], lng: a[3], pop: a[4], five: a[5], s: [a[6]], raw: a[7], country: a[8], region: true })); for (const i of WR.all) (WR.of[i.country] ||= []).push(i); for (const k in WR.of) WR.of[k].sort((a, b) => b.pop - a.pop); opts.changed();
}));
export const loadCells = once(async () => { // everyone on Earth: 45 km cells plus one entry for each big city
  const a = new Int32Array(await (await get('people.bin')).arrayBuffer()), l = []; for (let i = 0; i < a.length; i += 15) l.push({ lat: a[i] / 100, lng: a[i + 1] / 100, h: a[i + 2], v: a.subarray(i + 3, i + 15) });
  for (const c of D.big) l.push({ lat: c.lat, lng: c.lng, v: c.now, city: c }); return D.cells = l;
});
const loadIds = once(() => pixels('ids.png').then(p => { D.ids = p; })), loadDens = once(() => pixels('density.png').then(p => { D.dens = p; }));
const countryAt = (lat, lng) => { const n = at(D.ids, lat, lng) * 256 + at(D.ids, lat, lng, 1); return D.countries.find(c => c.id === n); };
export function peopleNear(lat, lng, km, y) {
  const q = Math.cos(lat * RAD), x = q * Math.cos(lng * RAD), z = q * Math.sin(lng * RAD), w = Math.sin(lat * RAD), lim = Math.cos(Math.min(Math.PI, km / KM)); let s = 0;
  for (const c of D.cells || []) { const p = Math.cos(c.lat * RAD); if (p * Math.cos(c.lng * RAD) * x + Math.sin(c.lat * RAD) * w + p * Math.sin(c.lng * RAD) * z >= lim) s += inYear(c.v, y); } return s;
}

/* ---------- what the map can be colored by ---------- */
const STAT = ['area', 'age', 'income', 'home', 'rent', 'college', 'poverty', 'commute', 'own', 'abroad', 'built', 'ages', 'groups'];
const cash = cap => v => v > cap ? `over $${num(cap)}` : '$' + num(v), pct = v => (v < 10 ? +v.toFixed(1) : Math.round(v)) + '%', one = v => v.toFixed(1);
const grew = (h, a = 20, b = 25) => h && h[a] && h[b] ? (h[b] / h[a] - 1) * 100 : null, stat = k => i => i.s[STAT.indexOf(k)];
export const MEASURE = {
  growth: { world: i => i.five[9] > 500 ? (i.pop / i.five[9] - 1) * 100 : null, t: 'Growth since 2020', f: i => grew(i.hist), show: v => (v > 0 ? '+' : '') + v.toFixed(1) + '%', cuts: [-2, 0, 2, 5, 10] },
  crowding: { world: i => i.pop / i.s[0], t: 'People per square km', f: i => i.pop / i.s[0], show: num, cuts: [5, 20, 60, 150, 400] },
  income: { t: 'Household income (middle)', f: stat('income'), show: cash(250000) }, home: { t: 'Home value (middle)', f: stat('home'), show: cash(2000000) },
  rent: { t: 'Monthly rent (middle)', f: stat('rent'), show: cash(3500) }, own: { t: 'Own their home', f: stat('own'), show: pct },
  age: { t: 'Middle age', f: stat('age'), show: one }, college: { t: 'College degree, age 25 and up', f: stat('college'), show: pct },
  poverty: { t: 'Below the poverty line', f: stat('poverty'), show: pct }, commute: { t: 'Average trip to work', f: stat('commute'), show: v => Math.round(v) + ' min' },
  abroad: { t: 'Born outside the US', f: stat('abroad'), show: pct }, built: { t: 'Homes built around', f: stat('built'), show: String },
};
const usa = i => i.st ? (US.st[i.st]?.name === 'Puerto Rico' ? 'Puerto Rico' : 'United States') : i.country || i.name, nv = k => i => D.nat[usa(i)]?.[k]?.[0] ?? null;
export const NATION = Object.fromEntries([
  ['earn', 'Income per person', v => '$' + num(v), [5000, 12000, 25000, 40000, 60000]], ['life', 'Life expectancy', v => one(v) + ' years', [60, 66, 72, 76, 80]],
  ['poorest', 'Live on under $3 a day', pct, [1, 5, 15, 30, 50]], ['children', 'Children per woman', one, [1.5, 2.1, 3, 4, 5]], ['infants', 'Babies who die before age 1, per 1,000', one, [5, 10, 20, 35, 50]],
  ['kids', 'Under age 15', pct, [15, 20, 27, 35, 42]], ['elders', 'Age 65 and up', pct, [3, 6, 10, 16, 21]], ['cities', 'Live in cities and towns', pct, [30, 45, 60, 75, 88]],
  ['jobless', 'Out of work and looking', pct, [2.5, 4, 6, 9, 14]], ['online', 'Use the internet', pct, [30, 50, 70, 82, 92]], ['electric', 'Have electricity', pct, [40, 60, 80, 95, 99.5]],
  ['water', 'Have basic clean water', pct, [55, 70, 82, 92, 98]], ['forest', 'Land that is forest', pct, [3, 12, 25, 40, 60]], ['carbon', 'Tons of CO2 per person a year', one, [.5, 1.5, 3.5, 6, 11]],
].map(([k, t, show, cuts]) => [k, { nation: k, t, show, cuts, f: nv(k), world: nv(k) }]));
// money, trade and work. Kinds are named by what a country's top export is.
export const dollars = v => { const [d, w] = v >= 1e12 ? [1e12, ' trillion'] : v >= 1e9 ? [1e9, ' billion'] : [1e6, ' million'], n = v / d; return '$' + (n < 100 && d > 1e6 ? n.toFixed(1) : num(n)) + w; };
const tick = v => '$' + (v >= 1e12 ? v / 1e12 + 'T' : v / 1e9 + 'B');
export const KINDS = [['Oil, gas and coal', '#7d5bc4'], ['Gold and gems', '#ffd84d'], ['Metals and ores', '#a9b7c9'], ['Food, farm and wood', '#69bd55'], ['Clothes and cloth', '#ff8db5'], ['Electronics and machines', '#45c1ec'], ['Cars, ships and planes', '#f2703a'], ['Medicine and chemicals', '#f4efe2'], ['Other goods', '#9a8069']];
export const ECON = Object.fromEntries([
  ['kind', 'What it sells the most', v => KINDS[v][0], [], { kinds: KINDS }], ['gdp', 'Size of the economy', dollars, [1e10, 5e10, 2e11, 1e12, 4e12], { tick }], ['boom', 'Economy grew in a year', pct, [0, 1.5, 3, 4.5, 6]], ['prices', 'Prices went up in a year', pct, [1.5, 3, 5, 10, 25]],
  ['exp', 'Sells to other countries', dollars, [1e9, 1e10, 5e10, 2e11, 1e12], { tick }], ['imp', 'Buys from other countries', dollars, [1e9, 1e10, 5e10, 2e11, 1e12], { tick }], ['sells', 'Exports compared with the economy', pct, [15, 25, 40, 60, 90]],
  ['farm', 'Economy from farming', pct, [1, 3, 8, 15, 25]], ['industry', 'Economy from industry', pct, [12, 20, 27, 35, 45]], ['services', 'Economy from services', pct, [35, 45, 53, 60, 70]], ['farmjobs', 'Workers who farm', pct, [2, 8, 20, 40, 60]],
  ['rents', 'Economy from oil, gas, coal, minerals and wood', pct, [.5, 2, 6, 15, 30]], ['debt', 'Government debt compared with the economy', pct, [20, 35, 50, 70, 100]], ['sent', 'Money sent home from abroad, share of the economy', pct, [.3, 1, 4, 9, 18]],
  ['army', 'Economy spent on the military', pct, [.7, 1.2, 1.8, 2.5, 4]], ['gap', 'Income gap, 0 is equal, 100 is one person has it all', one, [28, 32, 36, 41, 47]], ['read', 'Adults who can read', pct, [50, 70, 85, 94, 98]],
].map(([k, t, show, cuts, more]) => [k, { nation: k, t, show, cuts, f: nv(k), world: nv(k), ...more }]));
export const loadEcon = once(() => json('econ.json').then(o => { D.econ = o; }));
export const shades = k => MEASURE[k] || NATION[k] || ECON[k], RAMP = ['#35205c', '#7a2a7c', '#c03a6e', '#ee6d50', '#f8ae5b', '#fdeaa7'];
export const shade = (m, v) => { if (m.kinds) return m.kinds[v][1]; let k = 0; while (k < 5 && v >= m.cuts[k]) k++; return RAMP[k]; };
const tidy = (m, v) => m.tick ? m.tick(v) : m.show(1e4).startsWith('$') && v >= 1e4 ? '$' + Math.round(v / 1000) + 'k' : m === MEASURE.growth ? v + '%' : m === NATION.life ? v : m.show(v);
export function legend(m) {
  const l = $('legend'); l.hidden = !m; if (!m) return; const row = el('div', 'ramp'); if (!m.kinds) RAMP.forEach((h, k) => { const d = el('div'), sw = el('i'); sw.style.background = h; d.append(sw, k ? tidy(m, m.cuts[k - 1]) : 'less'); row.append(d); });
  if (m.kinds) { row.className = 'kinds'; row.replaceChildren(...m.kinds.map(([t, h]) => { const d = el('div'), sw = el('i'); sw.style.background = h; d.append(sw, t); return d; })); }
  l.replaceChildren(el('b', '', m.t), el('span', '', m.nation ? 'by country' : m.world ? 'by US county and city, and by state or province elsewhere' : 'by county, and by city up close. US only'), row);
}

/* ---------- cards ---------- */
const card = $('card'); let open = null;
export const cardOpen = () => card.hidden ? '' : open?.name || '', closeCard = () => { card.hidden = true; open = null; opts.pick(null); };
export function begin(title, about) { const x = el('button', '', 'Close'); x.id = 'close'; x.onclick = closeCard; card.replaceChildren(x, el('h2', '', title)); if (about) card.append(el('p', 'note', about)); card.hidden = false; card.scrollTop = 0; open = { name: title }; opts.pick(null); return card; }
const headline = (v, note) => { const b = el('div', 'big', v), n = el('p', 'note', note); n.style.marginTop = 0; card.append(b, n); };
const fact = (f, v, t, c) => { const d = el('div'); d.append(el('b', '', v), t); if (c) d.append(el('em', '', c)); f.append(d); };
const bar = (t, v, most, say) => { const r = el('div', 'row'), w = el('span'), b = el('i'); b.style.width = v / most * 100 + '%'; w.append(b); r.append(el('span', '', t), w, el('b', '', say)); return r; };
const bars = (title, names, v) => v && opts.charts ? [el('h3', '', title), ...v.map((p, i) => bar(names[i], p, Math.max(...v), pct(p)))] : [];
function growth(h, say = short) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), W = 276, H = 110, m = Math.max(...h.map(a => a[1])), n = h.length, bw = W / n; s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `From ${say(h[0][1])} in ${h[0][0]} to ${say(h[n - 1][1])} in ${h[n - 1][0]}`);
  h.forEach(([, v], i) => { const r = document.createElementNS(NS, 'rect'), q = v / m * 74; for (const [k, a] of Object.entries({ x: i * bw + 1, y: 92 - q, width: bw - 2, height: q, fill: '#ff7d5c' })) r.setAttribute(k, a); s.append(r); });
  const t = (x, y, a, text) => { const e = document.createElementNS(NS, 'text'); for (const [k, v] of Object.entries({ x, y, 'text-anchor': a, fill: '#f7ecdc', 'font-size': 13 })) e.setAttribute(k, v); e.textContent = text; s.append(e); };
  t(0, 107, 'start', h[0][0]); t(W, 107, 'end', h[n - 1][0]); t(0, Math.max(12, 88 - Math.max(...h.slice(0, Math.ceil(n * .4)).map(a => a[1])) / m * 74), 'start', say(h[0][1])); t(W, 12, 'end', say(h[n - 1][1])); return s;
}
const chart = (title, h, say) => opts.charts && h.length > 2 ? [el('h3', '', title), growth(h, say)] : [];
const five = v => v.slice(0, 11).map((n, i) => [Y0 + i * 5, n]);
const BANDS = ['Below 200 m', '200 to 500 m', '500 to 1,000', '1,000 to 1,500', '1,500 to 2,000', '2,000 to 3,000', 'Above 3,000 m'];
const natRank = (c, k) => { const l = D.countries.filter(a => a.pop >= 1e6 && D.nat[a.name]?.[k]).sort((a, b) => D.nat[b.name][k][0] - D.nat[a.name][k][0]), i = l.indexOf(c); return i < 0 ? '' : `, number ${i + 1} of ${l.length}`; };
const upper = t => t[0].toUpperCase() + t.slice(1);
// what a country sells, buys, grows, mines and makes, and who with
function economy(c, box, jumps) {
  const o = D.nat[c.name] || {}, e = D.econ[c.name] || {}, y = e.y || {}, w = D.nat.World, head = t => { const h = el('h3', '', t), b = el('button', '', t); b.type = 'button'; b.onclick = () => { card.scrollTop += h.getBoundingClientRect().top - card.getBoundingClientRect().top - 8; }; jumps.append(b); box.append(h); return b; }, line = (t, v) => { if (!v) return; const p = el('p', 'line'); p.append(el('b', '', t), ' ' + v); box.append(p); }, year = k => y[k] ? ` (${y[k]})` : '';
  if (!o.gdp && !e.sell && !e.make && !e.about) return; const top = head('Economy and trade'), g = el('div', 'facts'); if (e.about) box.append(el('p', '', upper(e.about) + '.'));
  for (const k in ECON) { const v = o[k], m = ECON[k]; if (v && k !== 'kind' && k !== 'read') fact(g, m.show(v[0]), m.t + (v[1] < 2022 ? ` (${v[1]})` : ''), [w[k] && !/^(gdp|exp|imp)$/.test(k) ? `World ${m.show(w[k][0])}` : '', /^(gdp|exp)$/.test(k) && c.pop >= 1e6 ? natRank(c, k).replace(', n', 'N') : ''].join('')); } if (g.childNodes.length) box.append(g);
  if (o.gdps?.length > 5) box.append(...chart(`Size of the economy, ${o.gdps[0][0]} to ${o.gdps.at(-1)[0]}`, o.gdps, dollars));
  const list = l => l && upper(l.join(', ')) + '.'; line(`Sells the most${year('sell')}`, list(e.sell)); line(`Buys the most${year('buy')}`, list(e.buy)); line('Grows', list(e.grow)); line('Has in the ground and on the land', e.dig && upper(e.dig) + '.'); line('Makes', e.make && upper(e.make) + '.');
  for (const [t, l, k] of [['Sells to', e.to, 'to'], ['Buys from', e.from, 'from']]) if (l?.length) box.append(el('h3', '', t + year(k)), ...l.map(([n, v]) => bar(n, v, l[0][1], pct(v))));
  if (e.to || e.from) { const b = el('button', 'go', 'Show its trade on the map'); b.type = 'button'; b.onclick = () => opts.lines(c); box.append(b); }
  box.append(el('p', 'note', 'World Bank for the numbers. CIA World Factbook, final edition, for the goods and partners, listed by value, largest first. The CIA stopped updating it in February 2026. An income gap or debt figure can be a few years older.'));
  if (e.cap || e.lang || e.rel) { head('Worth knowing'); line('Capital', e.cap); line('Government', e.gov && upper(e.gov)); line('Money', e.money); line('Languages', e.lang); line('Religions', e.rel); line('Peoples', e.eth); if (o.read) line('Can read', `${pct(o.read[0])} of adults${o.read[1] < 2022 ? ` (${o.read[1]})` : ''}`); box.append(el('p', 'note', 'CIA World Factbook, final edition, and World Bank. Census and survey years differ by country.')); }
  if (opts.jump === c.name) { opts.jump = ''; top.click(); }
}
export async function showCountry(c, p) {
  if (p) await Promise.all([loadIds(), loadDens()]).catch(e => console.warn(e)); begin(c ? c.name : 'Open water'); const mine = open = { name: c ? c.name : 'open water', again: () => showCountry(c, p) };
  if (c) {
    if (c.pop) headline(short(c.pop), `people in ${c.year}${c.src ? ' (Natural Earth estimate)' : ''}`); const jumps = el('div', 'jumps'), f = el('div', 'facts'); card.append(jumps); if (c.pop) fact(f, num(c.pop / c.area), 'people per square km'); if (c.mean != null) fact(f, num(c.mean) + ' m', 'average height');
    if (c.land95) fact(f, (c.land95 < 1 ? 'under 1' : num(c.land95)) + '%', 'of the land holds 95% of the people'); fact(f, num(c.area), 'square km, about'); card.append(f);
    if (c.hist?.length > 2) card.append(...chart(`People, ${c.hist[0][0]} to ${c.hist.at(-1)[0]}`, c.hist)); if (c.bands && opts.charts) card.append(el('h3', '', 'How high up people live'), ...c.bands.map((b, i) => b < .05 ? '' : bar(BANDS[i], b, Math.max(...c.bands), (b < 1 ? b.toFixed(1) : Math.round(b)) + '%')));
    const o = D.nat[c.name], w = D.nat.World; if (o) {
      const g = el('div', 'facts'); for (const k in NATION) { const v = o[k], m = NATION[k]; if (v) fact(g, m.show(v[0]), m.t + (v[1] < 2022 ? ` (${v[1]})` : ''), `World ${m.show(w[k][0])}${/earn|life/.test(k) && c.pop >= 1e6 ? natRank(c, k) : ''}`); }
      card.append(el('h3', '', 'What life is like'), g); if (o.lives?.length > 5) card.append(...chart(`Life expectancy, ${o.lives[0][0]} to ${o.lives.at(-1)[0]}`, o.lives, v => v.toFixed(0))); card.append(el('p', 'note', 'World Bank, newest year for each number, mostly 2022 to 2025. Income per person is the whole economy shared out evenly and adjusted for local prices, not a typical paycheck.'));
    } else if (c.pop > 1e5) card.append(el('p', 'note', 'The World Bank has no life and income numbers for this place.'));
    const econ = el('div'); card.append(econ); loadEcon().then(() => { if (open === mine) economy(c, econ, jumps); }).catch(e => console.warn(e)); opts.trade(c);
    const slot = el('div'), us = c.name === 'United States'; card.append(slot); (us ? loadUS() : loadWR()).then(() => { if (open !== mine) return; opts.pick(c); const l = us ? Object.entries(US.st).filter(([k, a]) => k !== 'US' && a.pop).map(e => e[1]).sort((a, b) => b.pop - a.pop) : WR.of[c.name]; if (l?.length > 2) { const all = l.reduce((a, b) => a + b.pop, 0); slot.append(el('h3', '', 'Where most people live'), ...l.slice(0, 6).map(a => bar(a.name, a.pop, l[0].pop, pct(a.pop / all * 100)))); } }).catch(e => console.warn(e));
  }
  if (p) { const d = D.dens ? 10 ** (at(D.dens, p.lat, p.lng) / 51) - 1 : null; card.append(el('h3', '', 'The spot you tapped'), el('p', '', `${c ? num(p.h) + ' m above sea level' : p.h < 0 ? num(-p.h) + ' m deep' : 'Sea level'}${c && d != null ? `. About ${d < 1 ? 'nobody' : num(d) + ' people per square km'} in the area around it` : ''}.`), el('p', 'note', `${Math.abs(p.lat).toFixed(3)}° ${p.lat < 0 ? 'S' : 'N'}, ${Math.abs(p.lng).toFixed(3)}° ${p.lng < 0 ? 'W' : 'E'}`)); }
}
export function showCity(c) {
  begin(c.name); headline(short(inYear(c.now)), `people within 40 km of the center in ${Math.round(time.year)}${time.year > NOW ? ' (forecast)' : ''}. Number ${c.place} of the ${D.big.length} big cities here.`); open = { name: c.name, again: () => showCity(c), yearly: true };
  card.append(...chart('People, 1975 to 2025', five(c.now)), el('p', 'note', 'Every city is counted with the same size circle so they compare fairly. A city that spreads wider than that, like New York, has more people in its full metro area. European Commission GHS-POP.'));
}
const usTitle = i => i.state ? 'State' : i.county ? `County in ${US.st[i.st].name}` : `${{ CDP: 'Community', '': 'City' }[i.kind] || i.kind[0].toUpperCase() + i.kind.slice(1)} in ${US.byId[i.co] ? US.byId[i.co].name + ', ' : ''}${US.st[i.st].name}`;
export function showUS(i) {
  begin(i.name, usTitle(i)); const st = US.st[i.st], now = i.hist ? i.hist[25] : i.pop; headline(num(now), i.hist ? 'people in 2025' : 'people, 2020 to 2024 survey'); open = { name: i.state ? i.name : `${i.name}, ${st.name}`, again: () => showUS(i) }; opts.pick(i);
  if (i.hist) {
    const g = grew(i.hist), a = i.hist[0], peers = i.state ? null : i.county ? US.counties.filter(c => c.st === i.st) : US.places[i.st]?.filter(c => c.hist), k = peers ? [...peers].sort((p, q) => q.pop - p.pop).indexOf(i) + 1 : 0;
    const line = el('p', '', [g == null ? '' : `${g >= 0 ? 'Up' : 'Down'} ${Math.abs(g).toFixed(1)}% since 2020.`, a && now > a * 2 ? `${(now / a).toFixed(1)} times its size in 2000.` : '', k ? `Number ${k} in ${st.name} by size.` : ''].filter(Boolean).join(' ')); line.style.marginTop = '8px'; const h = i.hist.map((v, k) => [2000 + k, v]).filter(p => p[1]); card.append(line, ...chart(`People, ${h[0]?.[0]} to 2025`, h));
  }
  const f = el('div', 'facts'), vs = i.state ? US.st.US : st; for (const k of ['income', 'home', 'rent', 'age', 'college', 'own', 'commute', 'poverty', 'abroad', 'crowding']) { const m = MEASURE[k], v = m.f(i), w = m.f(vs); if (Number.isFinite(v)) fact(f, m.show(v), m.t, Number.isFinite(w) ? `${i.state ? 'US' : vs.name} ${m.show(w)}` : ''); }
  card.append(f, ...bars('Ages', ['Under 18', '18 to 34', '35 to 64', '65 and up'], i.s[11]), ...bars('Who lives here', ['White', 'Hispanic', 'Black', 'Asian', 'Other or mixed'], i.s[12]));
  const big = !i.state && !i.county && D.big?.find(c => c.name === i.name && Math.abs(c.lat - i.lat) < .4 && Math.abs(c.lng - i.lng) < .4); if (big) card.append(el('p', 'note', `This counts only inside the city limits. Within 40 km of the center there are ${short(big.now[10])} people, which is what the tower shows.`));
  card.append(el('p', 'note', 'US Census Bureau. Income, homes and the rest are averages of surveys from 2020 to 2024, and are rougher for small towns.'));
}
export async function showRef(r) { // r = a line of the US list: name, state number, lat, lng, county or not
  await (r.county ? loadUS() : loadState(r.st)); const i = (r.county ? US.counties : US.places[r.st])?.find(a => a.name === r.name && a.st === r.st && Math.abs(a.lat - r.lat) < .02 && Math.abs(a.lng - r.lng) < .02); if (i) showUS(i);
}
export function showRegion(i) {
  const l = WR.of[i.country], all = l.reduce((a, b) => a + b.pop, 0), area = l.reduce((a, b) => a + b.s[0], 0), g = i.five[9] ? (i.pop / i.five[9] - 1) * 100 : null, f = el('div', 'facts'); begin(i.name, `${i.kind} in ${i.country}`); headline(short(i.pop), 'people in 2025, estimated'); open = { name: `${i.name}, ${i.country}`, again: () => showRegion(i) }; opts.pick(i);
  if (g != null && i.pop > 1000) card.append(el('p', '', `${g >= 0 ? 'Up' : 'Down'} ${Math.abs(g).toFixed(1)}% since 2020. Number ${l.indexOf(i) + 1} of ${l.length} in ${i.country} by people.`)); if (i.five[0] > 100) card.append(...chart('People, 1975 to 2025', five(i.five)));
  fact(f, num(i.pop / i.s[0]), 'people per square km', `${i.country} ${num(all / area)}`); fact(f, pct(i.pop / all * 100), `of the people in ${i.country}`); fact(f, num(i.s[0]), 'square km'); fact(f, pct(i.s[0] / area * 100), 'of its land'); card.append(f);
  if (opts.charts && l.length > 2) card.append(el('h3', '', 'Most people live in'), ...l.slice(0, 6).map(a => bar(a.name, a.pop, l[0].pop, pct(a.pop / all * 100))));
  card.append(el('p', 'note', 'European Commission GHS-POP, a model built from censuses and satellite views of buildings, added up inside each border. It can miss by a lot where the last census is old.' + (i.name === 'Qena and Luxor' ? ' The source is wrong around Luxor after 2005, so I used Egypt\'s own growth from there.' : '')));
}
export const showTown = t => { begin(t.name, t.where); headline(short(t.pop), 'people'); open = { name: t.name }; card.append(el('p', 'note', 'GeoNames.')); };
export const refreshCard = yearly => { if (!card.hidden && open?.again && (!yearly || open.yearly)) { const s = card.scrollTop; open.again(); card.scrollTop = s; } };
// a tap on the ground: the closer you are, the smaller the place it opens
export async function tapped(p, km, people) {
  await loadIds(); const c = countryAt(p.lat, p.lng); if (people && km < 3800 && km > 250) { const y = D.big.find(c => Math.hypot(c.lat - p.lat, (c.lng - p.lng) * Math.cos(p.lat * RAD)) < .2); if (y) return showCity(y); }
  if (c && /^(United States|Puerto Rico)/.test(c.name) ? km < 3500 : false) { await loadUS(); const y = countyAt(p.lat, p.lng); if (y) { if (km > 1900) return showUS(US.st[y.st]); if (km < 450) await loadState(y.st).catch(() => 0); return showUS(km < 450 && placeAt(p.lat, p.lng) || y); } }
  else if (c && km < 3800) { await loadWR(); const r = regionAt(p.lat, p.lng); if (r) return showRegion(r); } return showCountry(c, p);
}

/* ---------- lists: "top 10 countries by income" ---------- */
const RANK = { people: ['People', c => c.pop, short], density: ['People per square km', c => c.pop / c.area, num], area: ['Square km', c => c.area, num], height: ['Average height', c => c.mean, v => num(v) + ' m'], growing: ['Growth since 2000', c => { const a = c.hist?.find(h => h[0] === 2000), b = c.hist?.at(-1); return a && b ? (b[1] / a[1] - 1) * 100 : null; }, pct] };
for (const k in ECON) if (k !== 'kind') RANK[k] = [ECON[k].t, c => ECON[k].f(c), ECON[k].show];
for (const k in NATION) RANK[k] = [NATION[k].t, c => NATION[k].f(c), NATION[k].show];
export async function rank({ by = 'people', kind = 'country', state, lowest, limit = 10 }) {
  let l, t, f, s; if (kind === 'country') { [t, f, s] = RANK[by] || []; l = D.countries.filter(c => c.pop >= 1e6); }
  else { await loadUS(); const m = by === 'people' ? { t: 'People', f: a => a.pop, show: num } : MEASURE[by]; if (!m) return null; ({ t, f, show: s } = m); if (kind === 'city') { if (!state) return null; await loadState(state); l = US.places[state].filter(a => a.pop >= 5000); } else l = US.counties.filter(a => (!state || a.st === state) && a.pop >= 5000); }
  if (!f) return null; return { title: t, rows: l.map(a => [kind === 'country' || state ? a.name : `${a.name}, ${US.st[a.st].ab}`, f(a)]).filter(a => Number.isFinite(a[1])).sort((a, b) => (b[1] - a[1]) * (lowest ? -1 : 1)).slice(0, clamp(limit, 1, 25)).map(a => { const v = kind === 'country' && ECON[by] && D.nat[a[0]][by], w = D.nat.World[by]; return [a[0], s(a[1]) + (v && v[1] < (w?.[1] || 2023) ? ` (${v[1]})` : '')]; }) };
}
export { wait };

// who sells, buys, grows or mines something: countries where it is on the list, the biggest traders first
const SAME = { oil: 'crude oil|petroleum|fuel from refined oil', petroleum: 'crude oil|petroleum|fuel from refined oil', gas: 'natural gas', cars: 'cars?|vehicles', car: 'cars?|vehicles', clothing: 'clothes|garments|clothing', chips: 'computer chips', semiconductors: 'computer chips', phones: 'phones', drugs: 'medicine', diamond: 'diamonds?', gems: 'diamonds?|precious stones|pearls|jewelry|gemstones', cocoa: 'cocoa.*', chocolate: 'cocoa.*|chocolate', planes: 'aircraft', airplanes: 'aircraft', computers: 'computers', steel: 'iron|steel|raw steel', wine: 'wine', 'rare earths': 'rare earth.*', 'rare earth': 'rare earth.*', beef: 'beef', meat: 'beef|pork|poultry|meat|.* meat', gold: 'gold' };
export async function traders(what, how) {
  await loadEcon(); const q = plain(what), re = new RegExp(`\\b(${SAME[q] || q.replace(/s$/, '') + '(s|es)?'})\\b`), l = [];
  for (const c of D.countries) { const e = D.econ[c.name]; if (!e) continue; const v = how === 'dig' ? (e.dig || '').split(/[,;]/) : e[how] || [], i = v.findIndex(t => re.test(plain(t))); if (i >= 0) l.push([c, i, how === 'dig' ? (D.nat[c.name]?.rents?.[0] || 0) * (D.nat[c.name]?.gdp?.[0] || 0) : D.nat[c.name]?.[how === 'buy' ? 'imp' : 'exp']?.[0] || 0]); }
  return l.sort((a, b) => (how === 'dig' ? 0 : a[1] - b[1]) || b[2] - a[2]).map(a => a[0]);
}
