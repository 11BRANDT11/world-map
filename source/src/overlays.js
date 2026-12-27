// Pictures laid over the ground: height colors, sea level, density glow, city lights, places colored by a number, outlines.
import { C, RAD, phone, clamp, once, pixels, at, json } from './util.js';
import { D, US, WR, geo, loadUS, loadWR, loadState, statesIn, shades, shade } from './facts.js';
const web = new C.WebMercatorTilingScheme(), S = 256;
const provider = (draw, max, o = {}) => ({ tileWidth: S, tileHeight: S, maximumLevel: max, minimumLevel: 0, tilingScheme: web, rectangle: web.rectangle, tileDiscardPolicy: undefined, errorEvent: new C.Event(), hasAlphaChannel: true, proxy: undefined, ready: true, credit: undefined, getTileCredits: () => undefined, pickFeatures: () => undefined, requestImage: draw, ...o });
const blank = (n = S) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
const latAt = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / RAD, lngAt = (x, z) => x / 2 ** z * 360 - 180;

/* ---------- height colors and sea level ---------- */
const mixC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LAND = [[92, 125, 84], [140, 156, 97, 0, 250], [204, 181, 117, 250, 900], [181, 128, 84, 900, 2200], [128, 89, 79, 2200, 3800], [247, 245, 242, 3900, 5400]];
const land = Array.from({ length: 700 }, (_, i) => LAND.slice(1).reduce((c, s) => mixC(c, s, smooth(s[3], s[4], i * 10 - 500)), LAND[0]));
const deep = Array.from({ length: 700 }, (_, i) => mixC(mixC([97, 173, 178], [41, 107, 133], smooth(0, 300, i * 10)), [13, 33, 56], smooth(300, 6500, i * 10)));
const relief = once(() => pixels('relief.png').then(p => { // near: the same, taken from the lowest neighbor, so the real heights decide where a shore ends and not these big squares
  const { w, h, d } = p, n = p.near = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 255; for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = -1; i < 2; i++) m = Math.min(m, d[(j * w + (x + i + w) % w) * 4 + 2]); n[y * w + x] = m; } return D.relief = p; })); // third channel: how far the sea must rise before it can reach a spot, plus 150
export const loadRelief = relief, baseHeight = (lat, lng) => D.relief ? Math.max(0, at(D.relief, lat, lng) * 256 + at(D.relief, lat, lng, 1) - 12000) : 0;
export const reliefLayer = (rawHeights, topo, sea) => provider(async (x, y, z) => {
  const c = blank(), [a] = await Promise.all([rawHeights(z, x, y).catch(() => null), relief().catch(() => null)]); if (!a) return c; const g = c.getContext('2d'), im = g.createImageData(S, S), o = im.data, R = D.relief, m = 40075016 * Math.cos(latAt(y + .5, z) * RAD) / 2 ** z / S, lift = clamp(m / 260, 1, 24) / m / 2;
  for (let j = 0, i = 0; j < S; j++) { const la = latAt(y + (j + .5) / S, z), row = Math.min(R.h - 1, Math.floor((90 - la) / 180 * R.h)) * R.w;
    for (let k = 0; k < S; k++, i++) {
      const e = a[i], lo = lngAt(x + (k + .5) / S, z), cell = row + Math.floor((lo + 180) / 360 * R.w) % R.w, reach = R.near[cell] - 150, ocean = R.d[cell * 4 + 2] < 150 && e <= 0, wet = sea <= 0 ? ocean && e < sea : ocean || reach < sea && e < sea; let col = null, al = 255;
      if (topo) { const dx = (a[j * S + Math.min(255, k + 1)] - a[j * S + Math.max(0, k - 1)]) * lift, dy = (a[Math.min(255, j + 1) * S + k] - a[Math.max(0, j - 1) * S + k]) * lift, n = Math.sqrt(dx * dx + dy * dy + 1), l = clamp((.55 * dx + .55 * dy + .72) / n / .7, .35, 1.4), q = wet ? deep[clamp((sea - e) / 10 | 0, 0, 699)] : land[clamp((e + 500) / 10 | 0, 0, 699)], f = wet ? 1 + (l - 1) * .4 : l; col = [q[0] * f, q[1] * f, q[2] * f]; }
      else if (wet && !ocean) col = [43, 115, 140]; else if (ocean && !wet) col = [194, 168, 115]; else al = 0;
      if (!al) continue; o[i * 4] = col[0]; o[i * 4 + 1] = col[1]; o[i * 4 + 2] = col[2]; o[i * 4 + 3] = topo ? 255 : 225;
    } }
  g.putImageData(im, 0, 0); return c;
}, 14);

/* ---------- people glow and city lights ---------- */
const HEAT = [[77, 20, 97], [199, 33, 107, 0, .38], [255, 115, 82, .34, .62], [255, 242, 204, .62, .95]], heat = Array.from({ length: 256 }, (_, i) => { const t = i / 255, u = clamp((t - .12) / .78, 0, 1), c = HEAT.slice(1).reduce((c, s) => mixC(c, s, smooth(s[3], s[4], u)), HEAT[0]); return [...c, smooth(.08, .24, t) * 225]; });
export const glowLayer = () => provider(async (x, y, z) => {
  const c = blank(), p = D.dens ||= await pixels('density.png'), g = c.getContext('2d'), im = g.createImageData(S, S), o = im.data, W = p.w;
  for (let j = 0, i = 0; j < S; j++) { const v = clamp((90 - latAt(y + (j + .5) / S, z)) / 180 * p.h - .5, 0, p.h - 1.001), r = v | 0, fv = v - r; for (let k = 0; k < S; k++, i++) { const u = (lngAt(x + (k + .5) / S, z) + 180) / 360 * W - .5, q = Math.floor(u), fu = u - q, a = (q + W) % W, b = (q + 1) % W, d = p.d; const h = heat[((d[(r * W + a) * 4] * (1 - fu) + d[(r * W + b) * 4] * fu) * (1 - fv) + (d[((r + 1) * W + a) * 4] * (1 - fu) + d[((r + 1) * W + b) * 4] * fu) * fv) | 0]; o[i * 4] = h[0]; o[i * 4 + 1] = h[1]; o[i * 4 + 2] = h[2]; o[i * 4 + 3] = h[3]; } }
  g.putImageData(im, 0, 0); return c;
}, 8);
export const nightLayer = () => { const p = new C.UrlTemplateImageryProvider({ url: 'data/lights/{z}/{x}/{y}.webp', tilingScheme: new C.GeographicTilingScheme(), maximumLevel: 3, tileWidth: 512, tileHeight: 512, hasAlphaChannel: true, credit: 'City lights 2012: NASA and NOAA' }), go = p.requestImage.bind(p); p.requestImage = (...a) => go(...a)?.catch(() => blank(1)); return p; }; // empty ocean tiles are left out

/* ---------- borders drawn from the map's own data ---------- */
const my = lat => { const s = Math.sin(clamp(lat, -85.05, 85.05) * RAD); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
function trace(g, i, x, y, z, k) { // false when this place is outside the tile
  const G = geo(i), b = i.bb, n = 2 ** z, W = lngAt(x, z), E = lngAt(x + 1, z), N = latAt(y, z), So = latAt(y + 1, z); if (b[0] > E || b[2] < W || b[1] > N || b[3] < So) return false; g.beginPath(); const tiny = .35;
  for (const r of G) { let px = 1e9, py = 1e9; for (let q = 0; q < r.length; q += 2) { const X = ((r[q] + 180) / 360 * n - x) * k, Y = (my(r[q + 1]) * n - y) * k; if (q && q < r.length - 2 && Math.abs(X - px) < tiny && Math.abs(Y - py) < tiny) continue; g[q ? 'lineTo' : 'moveTo'](X, Y); px = X; py = Y; } g.closePath(); } return true;
}
const near = async (x, y, z) => { await loadUS(); const l = statesIn(lngAt(x, z), latAt(y + 1, z), lngAt(x + 1, z), latAt(y, z)); await Promise.all(l.map(s => loadState(s).catch(() => 0))); return l.flatMap(s => US.places[s] || []); };
const P2 = phone ? 256 : 512;
export const paintLayer = k => { const m = shades(k); return provider(async (x, y, z) => {
  const c = blank(P2), g = c.getContext('2d'); await loadUS(); if (m.world) await loadWR(); g.lineWidth = .8; g.lineJoin = 'round';
  const fill = (i, v) => { if (!Number.isFinite(v) || v === null || !trace(g, i, x, y, z, P2)) return; g.fillStyle = g.strokeStyle = shade(m, v); g.fill('evenodd'); g.stroke(); };
  if (m.world) for (const i of WR.all) fill(i, m.world(i)); for (const i of US.counties) fill(i, m.f(i)); if (!m.nation && z >= 9) { g.lineWidth = 1.5; for (const i of await near(x, y, z)) { const v = m.f(i); if (!Number.isFinite(v) || !trace(g, i, x, y, z, P2)) continue; g.fillStyle = shade(m, v); g.strokeStyle = 'rgba(20,12,24,.55)'; g.fill('evenodd'); g.stroke(); } } return c;
}, 14, { tileWidth: P2, tileHeight: P2 }); };
export const cityLimits = () => provider(async (x, y, z) => { const c = blank(512); if (z < 9) return c; const g = c.getContext('2d'); g.strokeStyle = 'rgba(255,208,184,.85)'; g.lineWidth = z > 12 ? 2 : 1.3; g.lineJoin = 'round'; for (const i of await near(x, y, z)) if (trace(g, i, x, y, z, 512)) g.stroke(); return c; }, 16, { tileWidth: 512, tileHeight: 512 });
// the place whose card is open, and a circle
export const markLayer = (list, ring) => provider(async (x, y, z) => {
  const c = blank(512), g = c.getContext('2d'); g.lineJoin = 'round'; for (const i of list) if (trace(g, i, x, y, z, 512)) { if (list.length > 1) { g.fillStyle = list.strong ? 'rgba(255,190,70,.55)' : 'rgba(255,125,92,.2)'; g.fill('evenodd'); } else { g.strokeStyle = 'rgba(255,125,92,.9)'; g.lineWidth = 2; g.stroke(); } }
  if (ring) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); const n = 2 ** z; let last = null; for (const [la, lo] of ring) { const X = ((lo + 180) / 360 * n - x) * 512, Y = (my(la) * n - y) * 512; g[last !== null && Math.abs(lo - last) < 180 ? 'lineTo' : 'moveTo'](X, Y); last = lo; } g.stroke(); } return c;
}, 14, { tileWidth: 512, tileHeight: 512 });
export function ringAround({ lat, lng, km }) { const a = km / 6371, p = lat * RAD, o = []; for (let i = 0; i <= 360; i++) { const b = i * RAD, la = Math.asin(Math.sin(p) * Math.cos(a) + Math.cos(p) * Math.sin(a) * Math.cos(b)), lo = lng * RAD + Math.atan2(Math.sin(b) * Math.sin(a) * Math.cos(p), Math.cos(a) - Math.sin(p) * Math.sin(la)); o.push([la / RAD, ((lo / RAD + 540) % 360) - 180]); } return o; }
