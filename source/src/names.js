// Names on the map: countries, states, counties, cities, towns, peaks, cameras and pins. Drawn flat on the screen, biggest first, never on top of each other.
import { C, KM, plain, rough, clamp, phone } from './util.js';
import { D, US, inYear, time } from './facts.js';
const FONT = { c: '400 18px Marcellus,Georgia,serif', s: '500 14px "Alegreya Sans",sans-serif', u: '500 13px "Alegreya Sans",sans-serif', y: '600 15px "Alegreya Sans",sans-serif', p: '500 14px "Alegreya Sans",sans-serif', cam: '600 14px "Alegreya Sans",sans-serif', pin: '700 17px "Alegreya Sans",sans-serif' };
const INK = { c: '#ffe2b0', s: '#ffe2b0', u: '#bfe6ff', y: '#fff', p: '#ffe0a8', cam: '#9fe8d4', pin: '#fff' }, SWITCH = { c: 'countrynames', s: 'statenames', u: 'countynames', y: 'citynames', p: 'peaknames', cam: 'cams' };
let base = [], far = [], towns = null, close = [], widths = new Map(); export const names = { boxes: [], pins: [] };
const N = (t, k, lat, lng, r, min, max, x) => ({ t, k, lat, lng, r, min: min * KM, max: max * KM, ...x });
export function buildNames() {
  base = [
    ...D.cams.map(c => N('Camera: ' + c[0], 'cam', c[1], c[2], 7.4, 0, c[6] || .3, { cam: c })),
    ...D.countries.filter(c => c.pop).map(c => N(c.name, 'c', c.lat, c.lng, Math.log10(c.area + 1) * 1.1 + Math.log10(c.pop) * .55, c.area > 2e6 ? .3 : .12, c.area > 3e6 ? 9 : c.area > 7e5 ? 3.4 : c.area > 1e5 ? 1.2 : .5, { country: c })),
    ...D.cities.map(c => N(c.name, 'y', c.lat, c.lng, 3.5 + (c.pop > 0 ? Math.log10(c.pop) * .75 : 0) + c.cap * .6, .0012, c.now?.[10] > 1.2e7 ? 1.6 : c.pop > 8e6 ? .95 : c.pop > 2e6 || c.cap ? .5 : c.pop > 5e5 ? .3 : .15, { city: c })),
    ...D.peaks.filter(p => p.elev > 0).map(p => N(`${p.name}, ${Math.round(p.elev).toLocaleString('en-US')} m`, 'p', p.lat, p.lng, 3 + p.elev / 1500, 0, p.elev > 6500 ? .45 : .16)),
    ...D.states.filter(a => a[0] !== 'Antarctica').map(a => N(a[0], 's', a[1], a[2], 5 + Math.log2(a[3] + .1) * .5, .01, clamp(a[3] * .11, .05, .7), { state: a })),
  ].sort((a, b) => b.r - a.r);
}
const reach = p => p > 5e5 ? .3 : p > 1e5 ? .2 : p > 4e4 ? .13 : p > 1.5e4 ? .075 : p > 4000 ? .045 : p > 1000 ? .028 : .016;
export function addCounties() { if (US.counties && !far.length) far = US.counties.map(i => { const z = clamp(Math.sqrt(i.s[0]) / 60, .4, 3); return N(i.name.replace(/ (County|Parish|Borough|Municipio|Census Area|Planning Region)$/, ''), 'u', i.lat, i.lng, 2 + z, .004, clamp(z * .13, .05, .16), { us: i }); }); }
export function addTowns(us, world) { // every US city and town, and the towns of every other country
  const big = new Map(); for (const c of D.cities) { const k = plain(c.name); big.set(k, [...(big.get(k) || []), c]); } const dup = (k, la, lo) => big.get(k)?.some(c => Math.abs(c.lat - la) < .4 && Math.abs(c.lng - lo) < .4), l = [];
  for (const a of us) if (!a.county && a.pop > 0 && !dup(a.k, a.lat, a.lng)) l.push(N(a.name, 'y', a.lat, a.lng, 3 + Math.log10(Math.max(a.pop, 100)) * .75, 0, reach(a.pop), { ref: a, pop: a.pop })); for (const t of world) if (!dup(t[0], t[2], t[3])) l.push(N(t[1], 'y', t[2], t[3], 3 + Math.log10(Math.max(t[4], 100)) * .75, 0, reach(t[4]), { town: t, pop: t[4] })); towns = l;
}
export const wantsTowns = () => !towns;
export function pickNames(where, L, ground) { // the few hundred that could show from here
  const km = where.km, span = km < 3000 ? clamp(km / 55, .02, 80) * 1.6 : 999, cos = Math.max(.1, Math.cos(where.lat * Math.PI / 180)), on = n => L[SWITCH[n.k]] && !names.pins.some(p => p.t === n.t && Math.abs(p.lat - n.lat) < .3 && Math.abs(p.lng - n.lng) < .3) && km < n.max && km > n.min && Math.abs(n.lat - where.lat) < span && Math.abs((n.lng - where.lng + 540) % 360 - 180) * cos < span;
  close = [...base.filter(on), ...far.filter(on), ...(L.citynames && towns && km < 1950 ? towns.filter(on).sort((a, b) => b.r - a.r).slice(0, 220) : [])].sort((a, b) => b.r - a.r).slice(0, 420); for (const n of [...close, ...names.pins]) n.c = C.Cartesian3.fromDegrees(n.lng, n.lat, ground(n.lat, n.lng) + 2 + km * 2, undefined, n.c);
}
const win = new C.Cartesian2(), v = new C.Cartesian3();
export function drawNames(pen, scene, W, H, where, L, taken) {
  const eye = scene.camera.positionWC, len = C.Cartesian3.magnitude(eye), top = Math.sqrt(Math.max(0, len * len - 6.36e6 ** 2)), most = phone ? 20 : 44, boxes = names.boxes = [], far = Math.min(top + 2e5, where.km < 3000 ? where.km * 6500 + 3000 : 1e9); let n = 0;
  pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.lineJoin = 'round'; pen.strokeStyle = 'rgba(16,10,18,.85)';
  for (const m of [...names.pins, ...close]) { if (n >= most) break; if (!m.c || where.km > m.max || C.Cartesian3.distance(eye, m.c) > far || C.Cartesian3.dot(C.Cartesian3.subtract(m.c, eye, v), scene.camera.directionWC) < 0 || C.Cartesian3.dot(m.c, v) > -C.Cartesian3.magnitude(v) * 6.37e6 * .03) continue; const p = C.SceneTransforms.worldToWindowCoordinates(scene, m.c, win); if (!p || p.x < 4 || p.y < 4 || p.x > W - 4 || p.y > H - 4) continue;
    const t = m.city?.now && L.people ? `${m.t}, ${rough(inYear(m.city.now))}` : m.pop && where.km < 1000 && L.people && time.year === 2025 ? `${m.t}, ${rough(m.pop)}` : m.t, f = FONT[m.k], key = f + t; pen.font = f; let w = widths.get(key); if (!w) { if (widths.size > 4000) widths.clear(); widths.set(key, w = pen.measureText(t).width); }
    const x = p.x, y = p.y, hw = w / 2 + 6, hh = 12; if (taken.some(q => Math.abs(q[0] - x) < q[2] + hw && Math.abs(q[1] - y) < q[3] + hh)) continue; taken.push([x, y, hw, hh]); boxes.push([x, y, hw, hh, m]); n++; pen.lineWidth = 4; pen.globalAlpha = 1;
    pen.strokeText(t, x, y); pen.fillStyle = INK[m.k]; pen.fillText(t, x, y); if (m.k === 'pin') { pen.beginPath(); pen.arc(x, y + 16, 4, 0, 7); pen.fillStyle = '#ff7d5c'; pen.stroke(); pen.fill(); } }
}
