// Street-level world map. Free sources need no key; a Cesium ion key (kept only in this browser) adds sharper worldwide photos and Google 3D.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader as Pbf } from 'pbf';
import { C, $, RAD, KM, el, num, short, plain, json, clamp, mix, phone } from './util.js';
import { D, US, WR, opts, time, inYear, Y0, Y1, NOW, MEASURE, NATION, ECON, loadEcon, traders, shades, legend, loadUS as loadCensus, loadState, loadWR, loadCells, peopleNear, showCountry, showCity, showUS, showRef, showRegion, showTown, begin, closeCard, cardOpen, refreshCard, tapped, rank, regionAt } from './facts.js';
import { Beams, beamLook } from './beams.js';
import { reliefLayer, loadRelief, baseHeight, glowLayer, nightLayer, paintLayer, cityLimits, markLayer, ringAround } from './overlays.js';
import { TOUR } from './tour.js';
import { names, buildNames, addCounties, addTowns, wantsTowns, pickNames, drawNames } from './names.js';

/* ---------- 1 settings ---------- */
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } } };
let key = store.get('ion') || '', safe = !key || store.get('safe') !== '0';
const START = { photo: true, streets: true, buildings: true, sights: true, google: false, people: true, split: false, density: false, height: false, lights: false, charts: true, cams: true, trade: false, borders: true, states: true, counties: true, cityborders: false, countrynames: true, statenames: true, countynames: true, citynames: true, peaknames: true }, L = { ...START };
const NAMES = {
  layers: { photo: 'Photo', streets: 'Streets', buildings: '3D buildings', sights: 'Landmarks', people: 'People towers', density: 'Density glow', height: 'Height colors', lights: 'City lights at night', charts: 'Charts', cams: 'Public cameras', trade: 'Trade lines', google: 'Google 3D cities' },
  lines: { borders: 'Countries', states: 'States', counties: 'Counties', cityborders: 'US city limits' },
  labels: { countrynames: 'Countries', statenames: 'States', countynames: 'US counties', citynames: 'Cities and towns', peaknames: 'Peaks' },
};
let mountains = 1, sea = 0, color = '', tall = 1, ring = null, picked = [];

/* ---------- 2 viewer ---------- */
C.Ion.defaultAccessToken = key || '';
const viewer = new C.Viewer('globe', { baseLayer: false, animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false, creditContainer: 'credits', requestRenderMode: true, maximumRenderTimeChange: Infinity, contextOptions: { webgl: { preserveDrawingBuffer: false } } });
const { scene, camera } = viewer, globe = scene.globe;
viewer.resolutionScale = Math.min(devicePixelRatio, 1.5); globe.depthTestAgainstTerrain = true; globe.baseColor = C.Color.fromCssColorString('#12202b'); globe.maximumScreenSpaceError = 1.6; scene.fog.density = 1.2e-4;
viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
scene.screenSpaceCameraController.minimumZoomDistance = 25;
const sun = scene.light = new C.DirectionalLight({ direction: new C.Cartesian3(1, 0, 0), intensity: 2.1 }), sunV = new C.Cartesian3(-.55, .5, -.67), M3 = new C.Matrix3();
scene.preRender.addEventListener(() => { C.Matrix4.getMatrix3(C.Transforms.eastNorthUpToFixedFrame(camera.positionWC), M3); C.Matrix3.multiplyByVector(M3, sunV, sun.direction); C.Cartesian3.normalize(sun.direction, sun.direction); }); // light always from the southeast, so building sides stay readable
const redraw = () => scene.requestRender();

/* ---------- 3 ground heights: open Terrain Tiles on AWS ---------- */
const pics = new Map();
function heights(z, x, y) {
  const k = z + '/' + x + '/' + y; if (pics.has(k)) { const p = pics.get(k); pics.delete(k); pics.set(k, p); return p; }
  const p = fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${k}.png`).then(r => { if (!r.ok) throw Error('height ' + r.status); return r.blob(); }).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(b => {
    const c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, 256, 256).data, o = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) o[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; return o;
  });
  p.catch(() => pics.delete(k)); pics.set(k, p); if (pics.size > 260) pics.delete(pics.keys().next().value); return p;
}
const dry = v => v < -430 ? -430 : v; // the sea floor is left out, so the coast stays where it is
const sampleH = (a, u, v) => { const x = clamp(u * 256 - .5, 0, 254.999), y = clamp(v * 256 - .5, 0, 254.999), i = x | 0, j = y | 0, f = x - i, g = y - j, q = j * 256 + i; return (dry(a[q]) * (1 - f) + dry(a[q + 1]) * f) * (1 - g) + (dry(a[q + 256]) * (1 - f) + dry(a[q + 257]) * f) * g; };
const merc = (lat, lng, z) => { const n = 2 ** z, s = Math.sin(lat * RAD); return [(lng + 180) / 360 * n, (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
const unmerc = (x, y, z) => { const n = 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) / RAD, x / n * 360 - 180]; };
const TZ = 14;
const freeGround = new C.CustomHeightmapTerrainProvider({
  width: 33, height: 33, tilingScheme: new C.WebMercatorTilingScheme(), credit: 'Heights: Terrain Tiles on AWS (Mapzen, SRTM, USGS and others)',
  async callback(x, y, z) {
    const o = new Float32Array(33 * 33); if (z < 1) return o; const s = Math.max(0, z - TZ), k = 2 ** s, a = await heights(z - s, x >> s, y >> s).catch(() => null); if (!a) return o;
    const u0 = (x % k) / k, v0 = (y % k) / k; for (let j = 0; j < 33; j++) for (let i = 0; i < 33; i++) o[j * 33 + i] = Math.max(0, sampleH(a, u0 + i / 32 / k, v0 + j / 32 / k)); return o;
  },
});
async function heightAt(lat, lng) {
  if (viewer.terrainProvider !== freeGround) { try { const p = [C.Cartographic.fromDegrees(lng, lat)]; await C.sampleTerrainMostDetailed(viewer.terrainProvider, p); return p[0].height || 0; } catch { /* use the free heights */ } }
  if (Math.abs(lat) > 85) return 0; const [x, y] = merc(lat, lng, 12), a = await heights(12, x | 0, y | 0).catch(() => null); return a ? Math.max(0, sampleH(a, x % 1, y % 1)) : 0;
}

/* ---------- 4 photos ---------- */
const US_BOX = C.Rectangle.fromDegrees(-125, 24.4, -66.9, 49.4);
const sentinel = () => new C.UrlTemplateImageryProvider({ url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', maximumLevel: 14, credit: new C.Credit('<a href="https://cloudless.eox.at" target="_blank" rel="noopener">Sentinel-2 cloudless by EOX (contains modified Copernicus Sentinel data 2016)</a>', true) });
function usgs() {
  const p = new C.UrlTemplateImageryProvider({ url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', maximumLevel: 19, rectangle: US_BOX, credit: new C.Credit('US photos: U.S. Geological Survey, National Geospatial Program', true) });
  const near = p.requestImage.bind(p), R = 20037508.342789244;
  p.requestImage = (x, y, z, q) => { // the fast service stops at level 16; closer than that comes from the sharper, slower one
    if (z <= 16) return near(x, y, z, q); const s = 2 * R / 2 ** z;
    return C.ImageryProvider.loadImage(p, new C.Resource({ url: `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=${-R + x * s},${R - (y + 1) * s},${-R + (x + 1) * s},${R - y * s}&bboxSR=3857&imageSR=3857&size=256,256&format=jpg&f=image`, request: q }));
  };
  p.errorEvent.addEventListener(() => {}); return p;
}

let scans = []; // fresh 10 m photos of a few ancient sites, added when you get near one (free photos only)
async function pickScans(w) {
  if (key && !safe || w.km > 90) return; for (const s of scans) { const [a, b, c, d] = s[1]; if (s.on || w.lng < a || w.lng > c || w.lat < b || w.lat > d) continue; s.on = true;
    try { const p = await C.SingleTileImageryProvider.fromUrl(`data/scans/${s[0]}.jpg`, { rectangle: C.Rectangle.fromDegrees(a, b, c, d), credit: `Site photo: modified Copernicus Sentinel-2 data ${s[2].slice(0, 4)}` }), y = s.on === true && layer(p, 1); if (!y) return; y.show = L.photo; tint(where.km); redraw(); } catch (e) { console.warn('scan', e); s.on = false; } }
}

/* ---------- 5 streets, borders and names from OpenStreetMap, by OpenFreeMap ---------- */
let mvtUrl; const tiles = new Map();
const mvt = async (z, x, y) => {
  const k = z + '/' + x + '/' + y; if (tiles.has(k)) return tiles.get(k);
  const p = (mvtUrl ||= fetch('https://tiles.openfreemap.org/planet').then(r => r.json()).then(j => j.tiles[0]).catch(e => { mvtUrl = null; throw e; })).then(u => fetch(u.replace('{z}', z).replace('{x}', x).replace('{y}', y))).then(r => r.ok ? r.arrayBuffer() : new ArrayBuffer(0)).then(b => b.byteLength ? new VectorTile(new Pbf(b)) : { layers: {} });
  p.catch(() => tiles.delete(k)); tiles.set(k, p); if (tiles.size > 160) tiles.delete(tiles.keys().next().value); return p;
};
const ROAD = { motorway: [3.4, '#ffb36b', 5], trunk: [3, '#ffc98a', 6], primary: [2.6, '#ffe2b0', 8], secondary: [2.1, '#fff3da', 10], tertiary: [1.8, '#ffffff', 12], minor: [1.3, '#ffffff', 13], service: [.8, '#ffffff', 15], rail: [.9, '#b9a9c9', 12], path: [.6, '#d8f0c0', 16] };
const eachLine = (f, k, go) => { for (const l of f.loadGeometry()) if (l.length > 1) go(l.map(p => [p.x * k, p.y * k])); };
const PX = 512;
const drawn = () => ({
  tileWidth: PX, tileHeight: PX, maximumLevel: 19, minimumLevel: 0, tilingScheme: new C.WebMercatorTilingScheme(), rectangle: new C.WebMercatorTilingScheme().rectangle, tileDiscardPolicy: undefined, errorEvent: new C.Event(), hasAlphaChannel: true, proxy: undefined, ready: true,
  credit: new C.Credit('<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', true),
  getTileCredits: () => undefined, pickFeatures: () => undefined,
  requestImage(x, y, z) { return drawStreets(x, y, z); },
});
async function drawStreets(x, y, z) {
  const c = document.createElement('canvas'); c.width = c.height = PX; if (z < 2) return c;
  const s = Math.max(0, z - 14), n = 2 ** s, X = x >> s, Y = y >> s, t = await mvt(z - s, X, Y).catch(() => null); if (!t) return c;
  const g = c.getContext('2d'), k = PX * n / 4096, ox = (x % n) * PX, oy = (y % n) * PX, near = 2 ** (z - 16); g.translate(-ox, -oy); g.lineJoin = g.lineCap = 'round';
  const draw = (f, w, col) => { g.beginPath(); eachLine(f, k, l => { let a = 1e9, b = 1e9, d = -1e9, e = -1e9; for (const p of l) { if (p[0] < a) a = p[0]; if (p[0] > d) d = p[0]; if (p[1] < b) b = p[1]; if (p[1] > e) e = p[1]; } if (d < ox - 20 || a > ox + PX + 20 || e < oy - 20 || b > oy + PX + 20) return; l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); }); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  const bd = t.layers.boundary; if (bd) for (let i = 0; i < bd.length; i++) { const f = bd.feature(i), p = f.properties; if (p.maritime || p.admin_level > (z < 5 ? 2 : z < 9 ? 4 : 6) || !L[p.admin_level <= 2 ? 'borders' : p.admin_level <= 4 ? 'states' : 'counties']) continue; draw(f, p.admin_level === 2 ? 2.6 : p.admin_level === 4 ? 1.7 : 1.1, p.admin_level === 2 ? 'rgba(255,236,205,.95)' : p.admin_level === 4 ? 'rgba(255,226,176,.75)' : 'rgba(191,230,255,.6)'); }
  const ro = t.layers.transportation; if (ro && z >= 6 && L.streets) { const l = []; for (let i = 0; i < ro.length; i++) { const f = ro.feature(i), r = ROAD[f.properties.class]; if (r && z >= r[2]) l.push([r, f]); } l.sort((a, b) => a[0][0] - b[0][0]); g.globalAlpha = z > 15 ? .5 : .75; for (const [r, f] of l) draw(f, r[0] * clamp(near ** .35, .5, 1.7), r[1]); g.globalAlpha = 1; }
  return c;
}

/* ---------- 5b street names: drawn flat on the screen along each street, so they are never cut off or doubled ---------- */
const signs = new Map(), signBoard = document.createElement('canvas'), pen = signBoard.getContext('2d'), SIGN = '600 14px "Alegreya Sans",sans-serif', widths = new Map(), REACH = [45, 110, 240, 480]; signBoard.id = 'signs'; $('globe').append(signBoard);
const OLD = /\b(KV ?\d+|QV ?\d+|tombs?|pyramids?|temple|shrine|cathedral|basilica|sphinx|obelisk)\b/i, LANDMARK = new Set(['attraction', 'ruins', 'monument', 'castle', 'museum', 'archaeological_site', 'temple']);
// highways go by the number people use (I-35, US 183, TX 29); other numbered roads show the number, then the name
function roadName(q) {
  const n = q['name:en'] || q['name:latin'] || q.name || '', big = q.class === 'motorway' || q.class === 'trunk'; let r = String(q.ref || '').split(';')[0].trim(); if (!/\d/.test(r)) return n;
  const us = /^US:([A-Z]{2})\b/.exec(q.route_1_network || '') || /^(US|I|TX|RM|FM|SH|[A-Z]{2}) \d/.test(r) && !/^CR/.test(r); if (q.network === 'us-interstate') r = 'I-' + r; else if (q.network === 'us-highway') r = 'US ' + r; else if (q.network === 'us-state' && /^\d/.test(r)) r = (us?.[1] && us[1] !== 'US' ? us[1] : 'Hwy') + ' ' + r; else r = r.replace(/^I (?=\d)/, 'I-');
  if (big) return r; if (!n) return r; return us || /^us-/.test(q.network || '') ? `${r}, ${n}` : n;
}
async function addSigns(id, X, Y) {
  signs.set(id, []); try {
    const t = await mvt(14, X, Y), ly = t.layers.transportation_name, out = []; if (!ly) return; const [la, lo] = unmerc(X + .5, Y + .5, 14), a = await heights(14, X, Y).catch(() => null), off = viewer.terrainProvider !== freeGround && a ? (await heightAt(la, lo)) - Math.max(0, sampleH(a, .5, .5)) : 0, unit = 40075016 * Math.cos(la * RAD) / 2 ** 14 / 4096; // meters in one step of the tile's own grid
    const spot = p => { const [b, c] = unmerc(X + p[0] / 4096, Y + p[1] / 4096, 14); return C.Cartesian3.fromDegrees(c, b, ((a ? Math.max(0, sampleH(a, clamp(p[0] / 4096, 0, 1), clamp(p[1] / 4096, 0, 1))) : 0) + off) * mountains + 1); };
    for (let i = 0; i < ly.length; i++) { const f = ly.feature(i), q = f.properties, n = roadName(q), r = ROAD[q.class]; if (!n || !r) continue;
      eachLine(f, 1, l => { const cum = [0]; for (let j = 1; j < l.length; j++) cum.push(cum[j - 1] + Math.hypot(l[j][0] - l[j - 1][0], l[j][1] - l[j - 1][1]) * unit); const len = cum[cum.length - 1]; if (len < 40) return;
        const at = d => { let j = 1; while (j < cum.length - 1 && cum[j] < d) j++; const u = (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1); return [l[j - 1][0] + (l[j][0] - l[j - 1][0]) * u, l[j - 1][1] + (l[j][1] - l[j - 1][1]) * u]; };
        const many = Math.max(1, Math.round(len / 230)); for (let m = 0; m < many; m++) { const d = (m + .5) * len / many, c = at(d); if (c[0] < 0 || c[1] < 0 || c[0] >= 4096 || c[1] >= 4096) continue; const ends = [];
          for (const h of REACH) { const e = Math.min(h, d, len - d), x = at(d - e), y = at(d + e); if (Math.hypot(y[0] - x[0], y[1] - x[1]) * unit < 1.9 * e) break; ends.push([spot(x), spot(y)]); if (e < h) break; } if (ends.length) out.push({ n, r: r[0], c: spot(c), ends, on: false }); } }); }
    const poi = t.layers.poi; for (let i = 0; poi && i < poi.length; i++) { const f = poi.feature(i), q = f.properties, n = q['name:en'] || q['name:latin'] || q.name, g = f.loadGeometry()[0][0]; if (!n || n.length > 44 || !(LANDMARK.has(q.subclass) || OLD.test(n) && /cemetery|grave|worship|christian|buddhist|hindu|muslim|jewish|tomb|artwork/.test(q.class + ' ' + q.subclass)) || g.x < 0 || g.y < 0 || g.x >= 4096 || g.y >= 4096) continue; out.push({ n, r: (q.subclass === 'attraction' ? 3 : 2.4) + 2 / (q.rank || 50), c: spot([g.x, g.y]), mark: true, on: false }); }
    if (signs.has(id)) { signs.set(id, out); redraw(); }
  } catch (e) { console.warn('street names', e); signs.delete(id); }
}
function pickSigns(w) {
  if (!L.streets && !L.sights || w.km > 9) return; const h = camera.positionCartographic, want = new Map(), add = (lat, lng, R) => { const [x, y] = merc(lat, lng, 14); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) want.set(`${(x | 0) + i}/${(y | 0) + j}`, [(x | 0) + i, (y | 0) + j]); }; add(w.lat, w.lng, 1); add(h.latitude / RAD, h.longitude / RAD, 0);
  for (const k of signs.keys()) if (!want.has(k)) signs.delete(k); for (const [k, [x, y]] of want) if (!signs.has(k)) addSigns(k, x, y);
}
const winA = new C.Cartesian2(), winB = new C.Cartesian2(), winC = new C.Cartesian2();
scene.postRender.addEventListener(() => {
  const W = scene.canvas.clientWidth, H = scene.canvas.clientHeight, f = Math.min(devicePixelRatio, 2), show = (L.streets || L.sights) && where.km < 9 && !googleOn() && signs.size;
  if (signBoard.width !== Math.round(W * f) || signBoard.height !== Math.round(H * f)) { signBoard.width = Math.round(W * f); signBoard.height = Math.round(H * f); } pen.setTransform(f, 0, 0, f, 0, 0); pen.clearRect(0, 0, W, H); const boxes = [], last = new Map(); drawNames(pen, scene, W, H, where, L, boxes); if (!show) return;
  const eye = camera.positionWC, dir = camera.directionWC, far = (where.km * 2600 + 350) ** 2, least = where.km < 1.7 ? 0 : where.km < 4 ? 1.8 : 2.6, seen = [], P = C.SceneTransforms.worldToWindowCoordinates; pen.font = SIGN; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.lineJoin = 'round'; pen.lineWidth = 3.6; pen.strokeStyle = 'rgba(16,10,18,.88)';
  for (const l of signs.values()) for (const s of l) { if (s.mark ? !L.sights || where.km > 3 : !L.streets || s.r < least) continue; const x = s.c.x - eye.x, y = s.c.y - eye.y, z = s.c.z - eye.z, d = x * x + y * y + z * z; if (d > far || x * dir.x + y * dir.y + z * dir.z < 0) { s.on = false; continue; } const p = P(scene, s.c, winC); if (!p || p.x < 0 || p.y < 0 || p.x > W || p.y > H) { s.on = false; continue; }
    let w = widths.get(s.n); if (!w) widths.set(s.n, w = pen.measureText(s.n).width + 8); let r = s.mark ? 0 : null; if (!s.mark) for (const e of s.ends) { const a = P(scene, e[0], winA), b = P(scene, e[1], winB); if (a && b && Math.hypot(b.x - a.x, b.y - a.y) >= w) { r = Math.atan2(b.y - a.y, b.x - a.x); break; } } if (r === null) { s.on = false; continue; }
    if (r > Math.PI / 2) r -= Math.PI; else if (r < -Math.PI / 2) r += Math.PI; seen.push([s, p.x, p.y, r, w, s.r + (s.on ? 5 : 0) - Math.sqrt(d / far)]); }
  seen.sort((a, b) => b[5] - a[5]); let n = 0;
  for (const [s, x, y, r, w] of seen) { s.on = false; if (n > 70) continue; const hw = Math.abs(Math.cos(r)) * w / 2 + Math.abs(Math.sin(r)) * 9 + 6, hh = Math.abs(Math.sin(r)) * w / 2 + Math.abs(Math.cos(r)) * 9 + 5; if (boxes.some(q => Math.abs(q[0] - x) < q[2] + hw && Math.abs(q[1] - y) < q[3] + hh)) continue; const mates = last.get(s.n); if (mates?.some(q => Math.hypot(q[0] - x, q[1] - y) < 340)) continue;
    s.on = true; n++; boxes.push([x, y, hw, hh]); if (mates) mates.push([x, y]); else last.set(s.n, [[x, y]]); pen.save(); pen.translate(x, y); if (s.mark) { pen.beginPath(); pen.arc(0, 0, 3.2, 0, 7); pen.stroke(); pen.fillStyle = '#ff8a6b'; pen.fill(); pen.translate(0, -13); } pen.rotate(r); pen.strokeText(s.n, 0, 0); pen.fillStyle = s.mark ? '#ffd0c2' : s.r >= 2.6 ? '#ffe2b0' : '#fff'; pen.fillText(s.n, 0, 0); pen.restore(); }
});

/* ---------- 6 buildings: real footprints and heights from OpenStreetMap ---------- */
const built = new Map();
// the map data has footprints and heights but no shapes, so tall blocks in these spots are drawn as pyramids: [south, west, north, east]
const PYRAMIDS = [[29.967, 31.124, 29.983, 31.14], [29.785, 31.19, 29.812, 31.215], [29.865, 31.21, 29.88, 31.225], [19.685, -98.852, 19.702, -98.838]];
function pyramid(ring, low, high, color) {
  const pts = ring.slice(0, -1), la = pts.reduce((a, p) => a + p[0], 0) / pts.length, lo = pts.reduce((a, p) => a + p[1], 0) / pts.length, top = C.Cartesian3.fromDegrees(lo, la, high), up = C.Cartesian3.normalize(top, new C.Cartesian3()), P = [], N = [];
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], a = C.Cartesian3.fromDegrees(p[1], p[0], low), b = C.Cartesian3.fromDegrees(q[1], q[0], low), n = C.Cartesian3.cross(C.Cartesian3.subtract(b, a, new C.Cartesian3()), C.Cartesian3.subtract(top, a, new C.Cartesian3()), new C.Cartesian3()); C.Cartesian3.normalize(n, n); const flip = C.Cartesian3.dot(n, up) < 0; if (flip) C.Cartesian3.negate(n, n); for (const v of flip ? [b, a, top] : [a, b, top]) { P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); } });
  return new C.GeometryInstance({ geometry: new C.Geometry({ attributes: { position: new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: new Float64Array(P) }), normal: new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: new Float32Array(N) }) }, primitiveType: C.PrimitiveType.TRIANGLES, boundingSphere: C.BoundingSphere.fromVertices(P) }), attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(color) } });
}
async function addBuildings(id, X, Y) {
  built.set(id, 'busy'); try {
    const t = await mvt(14, X, Y), ly = t.layers.building, inst = [], pyr = [], [la, lo] = unmerc(X + .5, Y + .5, 14); if (ly) {
      const [hx, hy] = merc(la, lo, 14), a = await heights(14, hx | 0, hy | 0).catch(() => null), keyed = viewer.terrainProvider !== freeGround, off = keyed && a ? (await heightAt(la, lo)) - Math.max(0, sampleH(a, .5, .5)) : 0;
      for (let i = 0; i < ly.length; i++) { const f = ly.feature(i), p = f.properties; if (p.hide_3d) continue; const h = Math.max(3, +p.render_height || 5), m = +p.render_min_height || 0;
        for (const poly of VectorTile && classify(f.loadGeometry())) { const o = poly[0]; if (o.length < 4 || o[0].x < 0 || o[0].y < 0 || o[0].x >= 4096 || o[0].y >= 4096) continue; const ring = r => { const q = []; for (let j = 0; j < r.length - 1; j++) { const [b, c] = unmerc(X + r[j].x / 4096, Y + r[j].y / 4096, 14); q.push(c, b); } return C.Cartesian3.fromDegreesArray(q); };
          const base = ((a ? Math.max(0, sampleH(a, o[0].x / 4096, o[0].y / 4096)) : 0) + off) * mountains, k = .9 + ((i * 7919) % 17) / 100; if (h >= 15 && PYRAMIDS.length) { const q = o.map(v => unmerc(X + v.x / 4096, Y + v.y / 4096, 14)), z = PYRAMIDS.some(b => q[0][0] > b[0] && q[0][1] > b[1] && q[0][0] < b[2] && q[0][1] < b[3]); if (z) { pyr.push(pyramid(q, base - 4, base + h, new C.Color(.74, .62, .44, 1))); continue; } } inst.push(new C.GeometryInstance({ geometry: new C.PolygonGeometry({ polygonHierarchy: new C.PolygonHierarchy(ring(o), poly.slice(1).filter(r => r.length > 3).map(r => new C.PolygonHierarchy(ring(r)))), height: base + m - (m ? 0 : 3), extrudedHeight: base + h, vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT }), attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(new C.Color(.6 * k, .55 * k, .5 * k, 1)) } })); } } }
    if (!built.has(id)) return; if (!inst.length && !pyr.length) { built.set(id, null); return; }
    const pr = scene.primitives.add(new C.PrimitiveCollection()); for (const [g, solid] of [[inst, true], [pyr, false]]) if (g.length) pr.add(new C.Primitive({ geometryInstances: g, appearance: new C.PerInstanceColorAppearance({ translucent: false, closed: solid }), asynchronous: solid, releaseGeometryInstances: true, allowPicking: false })); pr.show = L.buildings && !googleOn(); built.set(id, pr); wake(4000);
  } catch (e) { console.warn('buildings', e); built.delete(id); }
}
function classify(rings) { const out = []; let cur; for (const r of rings) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j].x - r[i].x) * (r[i].y + r[j].y); if (s > 0) { cur = [r]; out.push(cur); } else if (cur) cur.push(r); } return out; }
let where = { lat: 0, lng: 0, km: 1e4 };
function look() { // the spot in the middle of the view and how far away it is
  const c = camera.positionCartographic, r = camera.getPickRay(new C.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2)), p = r && globe.pick(r, scene) || camera.pickEllipsoid(new C.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2));
  if (p) { const q = C.Cartographic.fromCartesian(p); where = { lat: q.latitude / RAD, lng: q.longitude / RAD, km: C.Cartesian3.distance(camera.positionWC, p) / 1000 }; } else where = { lat: c.latitude / RAD, lng: c.longitude / RAD, km: c.height / 1000 }; return where;
}
function pickBuildings() {
  const w = look(); pickScans(w); pickSigns(w); pickData(w); const h = camera.positionCartographic, up = h.height - Math.max(0, globe.getHeight(h) || 0); if (!L.buildings || googleOn() || up > 7000 || w.km > 14) { if (up > 20000) for (const [k, p] of built) { if (p && p !== 'busy') scene.primitives.remove(p); built.delete(k); } return; }
  const want = new Map(), add = (lat, lng, R) => { const [x, y] = merc(lat, lng, 14); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) want.set(`${(x | 0) + i}/${(y | 0) + j}`, [(x | 0) + i, (y | 0) + j, Math.hypot(i, j)]); }; add(w.lat, w.lng, 1); add(h.latitude / RAD, h.longitude / RAD, 0);
  for (const [k, p] of built) if (!want.has(k) && built.size > 16 && p !== 'busy') { if (p) scene.primitives.remove(p); built.delete(k); }
  let n = [...built.values()].filter(v => v === 'busy').length; for (const [k, [x, y]] of [...want].sort((a, b) => a[1][2] - b[1][2])) if (!built.has(k) && n++ < 2) addBuildings(k, x, y);
}
const dropBuildings = () => { for (const p of built.values()) if (p && p !== 'busy') scene.primitives.remove(p); built.clear(); };

/* ---------- 7 which sources are on ---------- */
// ground pictures from bottom to top: 0 photo, 1 close-up photos, 2 height colors and sea, 3 people glow, 4 colored places, 5 city lights, 6 streets and borders, 8 US city limits, 9 outline and circle
function layer(p, order) { const il = viewer.imageryLayers; let i = 0; while (i < il.length && il.get(i).order <= order) i++; const l = il.addImageryProvider(p, i); l.order = order; return l; }
const over = {}; // the extra layers: { key, l }. A new key draws that layer again
function put(order, key, make, alpha = 1) { const o = over[order]; if (o?.key !== key) { if (o) viewer.imageryLayers.remove(o.l); delete over[order]; if (key) over[order] = { key, l: layer(make(), order) }; } if (over[order]) over[order].l.alpha = alpha; }
const rawHeights = (z, x, y) => heights(z, x, y); let paintSet = 0, seaDrawn = 0;
function overlays() {
  put(2, L.height || seaDrawn ? `${L.height}${seaDrawn}` : '', () => reliefLayer(rawHeights, L.height, seaDrawn), L.height && L.photo ? .62 : 1); put(3, L.density ? 'on' : '', glowLayer); put(4, color ? color + paintSet : '', () => paintLayer(color)); put(5, L.lights ? 'on' : '', nightLayer);
  put(6, L.streets || L.borders || L.states || L.counties ? `${L.streets}${L.borders}${L.states}${L.counties}` : '', drawn); put(8, L.cityborders ? 'on' : '', cityLimits); put(9, picked.length || ring ? `${picked.map(i => i.name + i.lat).join()}${ring?.[0]}` : '', () => markLayer(picked, ring)); tint(where.km); redraw();
}
let google = null, gBusy = false, setupId = 0; const googleOn = () => !!(key && !safe && L.google && google);
async function sources() {
  const me = ++setupId, il = viewer.imageryLayers, ion = key && !safe; il.removeAll(); for (const k in over) delete over[k]; for (const s of scans) s.on = false; dropBuildings(); $('safe').setAttribute('aria-pressed', safe); $('mode').textContent = safe ? 'Free-to-use pictures only. Leave the credits at the bottom showing in your video.' : 'Sharpest pictures. For looking and learning, not for videos.';
  viewer.terrainProvider = freeGround;
  let photo = null; if (ion) try { photo = [await C.IonImageryProvider.fromAssetId(2)]; } catch (e) { say('Cesium did not accept the key, or its photo is not available. Showing the free photos.'); console.warn(e); }
  if (me !== setupId) return; for (const p of photo || [sentinel(), usgs()]) { const l = layer(p, 0); l.show = L.photo; l.world = !photo && p.url?.includes('eox'); if (l.world) l.contrast = 1.08; } overlays();
  if (ion) try { const t = await C.createWorldTerrainAsync({ requestVertexNormals: true }); if (me === setupId) { viewer.terrainProvider = t; dropBuildings(); signs.clear(); } } catch (e) { console.warn(e); }
  await showGoogle(); redraw();
}
// the world photo turns yellow-green over deserts, and photos step back when a layer on top has something to say
function tint(km) {
  const f = clamp(.6 + (km - 60) / 1200, .6, 1), il = viewer.imageryLayers, dim = L.lights ? .2 : L.density ? .62 : 1, grey = L.lights ? .5 : L.density ? .4 : 1;
  for (let i = 0; i < il.length; i++) { const l = il.get(i); if (l.order > 2) continue; l.saturation = (l.world ? .8 - .2 * f : 1) * grey; l.hue = l.world ? -.13 * f : 0; l.brightness = (l.world ? .82 - .06 * f : 1) * dim; } if (over[4]) over[4].l.alpha = km > 60 ? .68 : km > 8 ? .5 : .32; if (over[6]) over[6].l.alpha = L.lights ? .35 : 1;
}
async function showGoogle() {
  const on = !!(key && !safe && L.google); if (on && !google && !gBusy) { gBusy = true; try { google = scene.primitives.add(await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true }, { showCreditsOnScreen: true })); } catch (e) { say('Google 3D is not available with this key.'); console.warn(e); L.google = false; } gBusy = false; }
  if (google) google.show = googleOn(); globe.show = !googleOn(); for (const p of built.values()) if (p && p !== 'busy') p.show = L.buildings && !googleOn(); marks(); redraw();
}
const LINES = Object.keys(NAMES.lines), LABELS = Object.keys(NAMES.labels);
function setLayers(o) {
  o = { ...o }; const all = (keys, v) => Object.fromEntries(keys.map(k => [k, !!v && START[k]])); if ('lines' in o) o = { ...all(LINES, o.lines), ...o }; if ('names' in o) o = { ...all(LABELS, o.names), ...o }; if ('satellite' in o) o.photo ??= o.satellite; if ('places' in o) o = { citynames: o.places, countrynames: o.places, ...o };
  for (const k in o) if (k in L) L[k] = !!o[k]; if (L.google && (!key || safe) && 'google' in o) { if (!key) { L.google = false; say('Google 3D needs your free Cesium key. Paste it under Settings.'); } else { safe = false; store.set('safe', '0'); sources(); } }
  for (let i = 0; i < viewer.imageryLayers.length; i++) { const l = viewer.imageryLayers.get(i); if (l.order < 2) l.show = L.photo; } if ('trade' in o) { if (L.trade && !trader) say('Tap a country to see who it trades with.'); loadEcon().then(drawTrade).catch(() => say('The trade numbers did not load.')); } if ('charts' in o) { opts.charts = L.charts; refreshCard(); } overlays(); showGoogle(); marks(); wake(600); pickData(where);
}
function marks() {
  for (const b of document.querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', L[b.dataset.k]); $('together').setAttribute('aria-pressed', !L.split); $('apart').setAttribute('aria-pressed', L.split);
  $('bare').textContent = [...LINES, ...LABELS].some(k => L[k]) ? 'Hide all lines and names' : 'Bring back lines and names';
}

/* ---------- 7b people towers, years and the other sliders ---------- */
const group = scene.primitives.add(new C.PrimitiveCollection()); let world = null, playing = null, grow = 0;
const FINE = { index: null, busy: new Set(), got: new Map(), packs: new Map() };
const loadWorld = () => loadCells().then(l => { if (world) return; world = group.add(new Beams(l, .0017 * KM * 1000)); setYear(time.year); }).catch(e => { console.warn('people', e); });
const fineYear = m => { const f = (time.year - Y0) / 5, i = Math.min(Math.floor(f), (Y1 - Y0) / 5 - 1), t = f - i, b = m.b; m.set(r => mix(b[r.o + i], b[r.o + i + 1], t) * 25 / 9 / 12900 * .35); m.year = time.year; };
async function loadFine(id) { // 3 km squares in 20 degree tiles, 14 numbers each: place, then people (in 25s) for each year
  FINE.busy.add(id); try {
    await loadRelief().catch(() => 0); const [p, from, n] = FINE.index[id]; if (!FINE.packs.has(p)) { FINE.packs.set(p, fetch(`data/fine/${p}.bin`).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); })); if (FINE.packs.size > 4) FINE.packs.delete(FINE.packs.keys().next().value); } const b = new Uint16Array((await FINE.packs.get(p).catch(e => { FINE.packs.delete(p); throw e; })).slice(from, from + n)), rows = [];
    for (let k = 0; k < b.length; k += 14) if (!phone || b[k + 12] > 200) { const lat = b[k] / 300 - 90, lng = b[k + 1] / 180 - 180; rows.push({ lat, lng, h: baseHeight(lat, lng) * mountains, o: k + 2 }); }
    const m = group.add(new Beams(rows, .00021 * KM * 1000)); m.b = b; fineYear(m); FINE.got.set(id, m); if (FINE.got.size > (phone ? 5 : 9)) { const [old, x] = FINE.got.entries().next().value; group.remove(x); FINE.got.delete(old); }
  } catch (e) { console.warn('towers', id, e); delete FINE.index[id]; } finally { FINE.busy.delete(id); pickTowers(where); redraw(); }
}
function pickTowers(w) {
  const near = L.people && L.split && w.km < 3950; if (near && !FINE.index) { FINE.index = {}; json('fine/tiles.json').then(l => { FINE.index = l; pickTowers(where); }).catch(() => { FINE.index = null; }); }
  const reach = 6 + w.km / KM * 40, want = near ? Object.keys(FINE.index).map(id => { const [r, c] = id.split('-').map(Number); return { id, d: Math.max(0, Math.abs(r * 20 - 80 - w.lat) - 10, (Math.abs((c * 20 - 170 - w.lng + 540) % 360 - 180) - 10) * Math.cos(w.lat * RAD)) }; }).filter(a => a.d < reach).sort((a, b) => a.d - b.d).slice(0, phone ? 3 : 6) : [];
  for (const { id } of want) { const m = FINE.got.get(id); if (m) { FINE.got.delete(id); FINE.got.set(id, m); if (m.year !== time.year) fineYear(m); } else if (!FINE.busy.has(id)) loadFine(id); } const split = near && want.length && FINE.got.has(want[0].id); for (const m of FINE.got.values()) m.show = split; if (world) world.show = !split;
}
scene.preRender.addEventListener(() => { // towers keep their size on the screen: they shrink toward the ground as you come closer
  const c = camera.positionCartographic, g = where.km < 400 ? Math.max(0, globe.getHeight(c) || 0) : 0, up = Math.max(20, c.height - g), d = Math.min(up / Math.max(.17, Math.sin(-camera.pitch)), up * 6) / 1000 / KM, to = L.people && !googleOn() ? 1 : 0; if (grow !== to) { grow = Math.abs(to - grow) < .02 ? to : mix(grow, to, .16); wake(100); }
  beamLook.tall = grow * tall * .34 * Math.min(d / 1.5, 1) * mix(1.7, 1, clamp((d - .1) / .9, 0, 1)) * KM * 1000; beamLook.near = d * .035 * KM * 1000;
});
function setYear(y) {
  time.year = clamp(y, Y0, Y1); const n = Math.round(time.year); world?.set(r => inYear(r.v) / 1770 / 12900); for (const m of FINE.got.values()) if (m.show) fineYear(m); $('year').value = n; $('yearv').textContent = n + (n > NOW ? ', forecast' : n === NOW ? ', now' : ''); const t = $('when'); t.hidden = n === NOW && !playing;
  t.replaceChildren(el('b', '', String(n)), el('span', '', D.world ? short(inYear(D.world.years)) + (n > NOW ? ' people, forecast' : ' people') : '')); if (!playing) refreshCard(true); redraw();
}
function playYears(o) { if (!o) { if (playing) awake = 0; playing = null; $('play').textContent = 'Play years'; setYear(time.year); return; } if (!L.people) setLayers({ people: true }); playing = { from: o.from, to: o.to, secs: o.secs, at: performance.now() }; $('play').textContent = 'Stop'; setYear(o.from); wake(o.secs * 1000 + 300); }
scene.preRender.addEventListener(() => { if (!playing) return; const k = Math.min(1, (performance.now() - playing.at) / playing.secs / 1000); setYear(mix(playing.from, playing.to, k)); if (k === 1) playYears(null); });
function setTall(v) { tall = v; $('tall').value = v; $('tallv').textContent = v === 1 ? 'normal' : v + ' times'; redraw(); }
let seaT, exT; function setSea(v) { sea = v; $('sea').value = v; $('seav').textContent = v === 0 ? 'today' : v < 0 ? `${-v} m lower${v <= -115 ? ', ice age' : ''}` : `${v} m higher${v >= 65 ? ', all ice melted' : ''}`; clearTimeout(seaT); seaT = setTimeout(() => { seaDrawn = sea; overlays(); }, 200); }
function setMountains(v) { mountains = v; $('ex').value = v; $('exv').textContent = v === 1 ? 'real' : v === 0 ? 'flat' : v + ' times real'; scene.verticalExaggeration = v; redraw(); clearTimeout(exT); exT = setTimeout(() => { dropBuildings(); signs.clear(); for (const m of FINE.got.values()) group.remove(m); FINE.got.clear(); pickBuildings(); }, 300); }
function setColor(k) { color = shades(k) ? k : ''; $('paint').value = color; overlays(); if (!color) { legend(null); return; } loadCensus().then(() => { if (color === k) legend(shades(k)); }).catch(() => say('Those numbers did not load. Try again.')); }
opts.pick = i => { picked = !i ? [] : i.raw ? [i] : i.state ? US.counties.filter(c => c.st === i.st) : i.id && i.area ? (i.name === 'United States' ? US.counties || [] : WR.of[i.name] || []) : []; overlays(); };
opts.changed = () => { addCounties(); pickData(where); redraw(); };
function pickData(w) { // what to load and name around the spot in view
  if (!D.names) return; pickTowers(w); if (w.km < 1950 && L.citynames && wantsTowns()) { addTowns([], []); loadUS().then(async u => { addTowns(u, []); addTowns(u, await loadTowns()); pickData(where); redraw(); }).catch(e => console.warn('towns', e)); }
  if (w.km < 1100 && L.countynames && !US.counties && w.lng < -64 && w.lat > 17) loadCensus().catch(() => 0); const c = new C.Cartographic(); pickNames(w, L, (la, lo) => { C.Cartographic.fromDegrees(lo, la, 0, c); return Math.max(0, globe.getHeight(c) || 0) * mountains; });
}

/* ---------- 8 moving ---------- */
let orbit = null, touring = 0, awake = 0; const wake = ms => { awake = Math.max(awake, performance.now() + ms); redraw(); };
async function fly({ lat, lng, km = 3, tilt, turn, secs }) {
  stopZoom(); stopOrbit(); km = clamp(km, .06, 22000); tilt = clamp(tilt ?? (km > 3000 ? 0 : km > 300 ? 25 : 50), 0, 85); const h = km < 500 ? await heightAt(lat, lng) : 0, hd = turn ?? 0;
  return new Promise(done => camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(lng, lat, h), 1), { offset: new C.HeadingPitchRange(hd * RAD, (tilt - 90) * RAD, km * 1000), duration: secs ?? undefined, complete: () => { wake(1500); done(); }, cancel: done }));
}
function startOrbit() { stopZoom(); const w = look(), c = C.Cartesian3.fromDegrees(w.lng, w.lat, globe.getHeight(C.Cartographic.fromDegrees(w.lng, w.lat)) || 0); orbit = { c, h: camera.heading, p: Math.min(camera.pitch, -.12), r: w.km * 1000 }; $('orbit').setAttribute('aria-pressed', true); wake(1e9); }
function stopOrbit() { if (!orbit) return; orbit = null; camera.lookAtTransform(C.Matrix4.IDENTITY); $('orbit').setAttribute('aria-pressed', false); awake = performance.now() + 500; }
let lastT = performance.now(); scene.preRender.addEventListener(() => { const t = performance.now(), d = Math.min(.1, (t - lastT) / 1000); lastT = t; if (orbit) { orbit.h += d * .1; camera.lookAt(orbit.c, new C.HeadingPitchRange(orbit.h, orbit.p, orbit.r)); } });
setInterval(() => { if (performance.now() < awake) return; pickBuildings(); tell(); }, 600); (function beat() { if (performance.now() < awake) redraw(); requestAnimationFrame(beat); })(); setInterval(() => { if (orbit) pickBuildings(); }, 900);
globe.tileLoadProgressEvent.addEventListener(n => { $('busy').hidden = n < 3; });
// zooming out: small smooth steps, away from the middle of the screen, leveling out to straight above, and no farther than the whole globe
let zoom = null, zoomLast = 0; const zoomed = new C.HeadingPitchRange(), ctl = scene.screenSpaceCameraController, allZooms = ctl.zoomEventTypes, noPinch = allZooms.filter(t => t !== C.CameraEventType.PINCH);
const globeKm = () => { const f = camera.frustum, half = Math.atan(Math.tan(f.fovy / 2) * Math.min(1, f.aspectRatio)); return 1.12 * 6378 / Math.sin(half) - 6378; };
function zoomStart() { // where the camera is now, seen from the spot it looks at
  if (zoom) return zoom; stopOrbit(); camera.cancelFlight(); const r = camera.getPickRay(new C.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2)), up = Math.max(50, camera.positionCartographic.height);
  let c = globe.pick(r, scene) || camera.pickEllipsoid(new C.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2)); if (!c || C.Cartesian3.distance(c, camera.positionWC) > up * 12) c = C.Ray.getPoint(r, up * 4); // looking at the sky or far off
  const v = C.Matrix4.multiplyByPoint(C.Matrix4.inverseTransformation(C.Transforms.eastNorthUpToFixedFrame(c), new C.Matrix4()), camera.positionWC, new C.Cartesian3()), km = C.Cartesian3.magnitude(v) / 1000, side = Math.hypot(v.x, v.y), tilt = Math.atan2(side, v.z);
  zoomLast = performance.now(); return zoom = { c, turn: tilt > .01 ? Math.atan2(-v.x, -v.y) : camera.heading, km, tilt, km0: km, tilt0: tilt, goal: km };
}
function zoomOut(f, from) { const z = zoomStart(), top = Math.max(z.km0, globeKm()); z.goal = clamp((from ?? z.goal) * f, z.km, Math.min(top, from ? top : z.km * 2.5)); awake = Math.max(awake, performance.now() + 1500); redraw(); }
function stopZoom() { zoom = null; }
scene.preRender.addEventListener(() => {
  if (!zoom) return; const z = zoom, t = performance.now(), d = Math.min(.1, (t - zoomLast) / 1000); zoomLast = t; z.km *= (z.goal / z.km) ** (1 - Math.exp(-d * 9)); if (z.goal / z.km < 1.002) z.km = z.goal;
  let tilt = z.tilt0 * (z.km0 / z.km) ** 1.2; if (tilt < .02) tilt = 0; zoomed.heading = z.turn; zoomed.pitch = tilt - Math.PI / 2; zoomed.range = z.km * 1000; camera.lookAt(z.c, zoomed); camera.lookAtTransform(C.Matrix4.IDENTITY); if (z.km === z.goal && !pinch) zoom = null; else awake = Math.max(awake, t + 300);
});
$('globe').addEventListener('wheel', e => { if (e.target !== scene.canvas) return; if (e.deltaY <= 0) { stopZoom(); return; } e.preventDefault(); e.stopPropagation(); const px = e.deltaY * (e.deltaMode ? 33 : 1); zoomOut(Math.exp(Math.min(px, 150) * (e.ctrlKey ? .01 : .0022))); }, { capture: true, passive: false });
// two fingers: closing them zooms out this way, opening them zooms in as before
const fingers = new Map(); let pinch = null; const apart = () => { const [a, b] = [...fingers.values()]; return Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])); }, endPinch = () => { pinch = null; ctl.zoomEventTypes = allZooms; ctl.enableTilt = true; };
let edge = 0; for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) $('globe').addEventListener(type, e => {
  if (e.pointerType !== 'touch') { if (type === 'pointerdown') stopZoom(); return; } if (type === 'pointerup' || type === 'pointercancel') { fingers.delete(e.pointerId); endPinch(); return; } if (type === 'pointermove' && !fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]); if (type === 'pointerdown') { stopZoom(); endPinch(); if (fingers.size === 2) edge = apart(); return; } if (fingers.size !== 2) return; const now = apart();
  if (!pinch) { edge = Math.max(edge, now); if (now < edge * .96) { stopZoom(); const z = zoomStart(); pinch = { gap: now, low: now, km: z.km }; ctl.zoomEventTypes = noPinch; ctl.enableTilt = false; } }
  else if (now > pinch.low * 1.04) { endPinch(); stopZoom(); edge = now; } else { pinch.low = Math.min(pinch.low, now); zoomOut(pinch.gap / pinch.low, pinch.km); }
}, { capture: true });
ctl.maximumZoomDistance = 2.1e7; const zoomBy = f => { if (f > 1) return zoomOut(f); const w = look(); stopZoom(); stopOrbit(); camera.zoomIn(w.km * 1000 * (1 - f)); redraw(); };

/* ---------- 9 places, numbers and cards ---------- */
const ALIAS = { usa: 'united states', us: 'united states', america: 'united states', uk: 'united kingdom', england: 'united kingdom', pyramids: 'giza', nile: 'egypt', everest: 'mount everest', karnak: 'luxor', sphinx: 'giza', 'great pyramid': 'giza', 'step pyramid': 'saqqara', tutankhamun: 'valley of the kings', 'king tut': 'valley of the kings', 'angkor wat': 'angkor', 'rapa nui': 'easter island', nemrut: 'mount nemrut', 'temple of isis': 'philae', 'temple of hathor': 'dendera', oracle: 'delphi', acropolis: 'athens', colosseum: 'rome', 'eiffel tower': 'paris' };
const SPOTS = { giza: [29.9773, 31.1325, 1.7, 62, 40, 'The pyramids of Giza'], luxor: [25.7188, 32.6573, 1.4, 60, 20, 'Karnak, Luxor'], stonehenge: [51.1789, -1.8262, .5, 55, 0, 'Stonehenge'], 'gobekli tepe': [37.2231, 38.9225, .7, 50, 0, 'Göbekli Tepe'], teotihuacan: [19.6925, -98.8438, 1.8, 60, 15, 'Teotihuacan'], 'machu picchu': [-13.1631, -72.545, 1.3, 62, 330, 'Machu Picchu'], angkor: [13.4125, 103.867, 1.8, 55, 90, 'Angkor Wat'], 'grand canyon': [36.09, -112.11, 14, 68, 0, 'Grand Canyon'], paris: [48.8584, 2.2945, 1.6, 62, 130, 'Paris'], rome: [41.8902, 12.4922, 1.2, 60, 300, 'Rome'], 'new york': [40.7484, -73.9857, 2.6, 65, 30, 'New York'], jerusalem: [31.778, 35.2354, 1.2, 60, 0, 'Jerusalem'], athens: [37.9715, 23.7257, 1, 62, 30, 'Athens'] };
const CITIES = ['paris', 'rome', 'new york', 'jerusalem', 'athens', 'grand canyon']; // the rest of the list is ancient sites
Object.assign(SPOTS, { "abu simbel": [22.3372, 31.6258, 0.7, 58, 310, "Abu Simbel"], "valley of the kings": [25.7402, 32.6014, 1.6, 60, 0, "Valley of the Kings"], dendera: [26.142, 32.6702, 0.8, 55, 0, "Dendera, temple of Hathor"], abydos: [26.1848, 31.919, 0.8, 55, 0, "Abydos, temple of Seti"], edfu: [24.9778, 32.8734, 0.6, 55, 0, "Edfu, temple of Horus"], philae: [24.025, 32.8845, 0.7, 55, 0, "Philae, temple of Isis"], saqqara: [29.8713, 31.2165, 1.2, 60, 0, "Saqqara, the step pyramid"], petra: [30.3285, 35.4444, 1.8, 62, 0, "Petra"], delphi: [38.4824, 22.501, 0.9, 62, 0, "Delphi"], eleusis: [38.0411, 23.5385, 0.6, 55, 0, "Eleusis"], knossos: [35.298, 25.1631, 0.6, 55, 0, "Knossos"], ephesus: [37.9395, 27.341, 1.2, 60, 120, "Ephesus"], "mount nemrut": [37.9807, 38.7408, 1.6, 66, 0, "Mount Nemrut"], derinkuyu: [38.3735, 34.7351, 0.7, 50, 0, "Derinkuyu, the underground city"], baalbek: [34.0069, 36.2039, 0.7, 55, 0, "Baalbek"], babylon: [32.5363, 44.4209, 1.8, 55, 0, "Babylon"], ur: [30.9627, 46.1031, 0.8, 55, 0, "Ur, the great ziggurat"], persepolis: [29.9352, 52.8916, 0.9, 60, 60, "Persepolis"], pompeii: [40.7497, 14.4869, 1.5, 60, 340, "Pompeii"], ggantija: [36.0472, 14.269, 0.5, 50, 0, "Ġgantija temples, Malta"], newgrange: [53.6947, -6.4755, 0.6, 58, 330, "Newgrange"], avebury: [51.4286, -1.8543, 1, 52, 0, "Avebury stone circle"], "chichen itza": [20.6843, -88.5678, 1, 58, 0, "Chichén Itzá"], tikal: [17.2221, -89.6237, 1.2, 60, 0, "Tikal"], palenque: [17.484, -92.0463, 0.9, 60, 180, "Palenque"], tiwanaku: [-16.5546, -68.6735, 1.2, 55, 0, "Tiwanaku"], sacsayhuaman: [-13.5098, -71.9817, 1, 60, 180, "Sacsayhuamán"], "easter island": [-27.1258, -109.2769, 1.5, 62, 0, "Easter Island, Ahu Tongariki"], cahokia: [38.6605, -90.0621, 1.2, 58, 0, "Cahokia Mounds"], "serpent mound": [39.0253, -83.4303, 0.5, 45, 0, "Serpent Mound"], borobudur: [-7.6079, 110.2038, 0.9, 58, 0, "Borobudur"], "mohenjo daro": [27.3294, 68.1386, 1.2, 55, 0, "Mohenjo-daro"], lalibela: [12.0319, 39.0411, 0.7, 55, 0, "Lalibela"], "great zimbabwe": [-20.2674, 30.9338, 1, 55, 0, "Great Zimbabwe"] });
const STATES = {}; let usIdx = null;
async function loadPlaces() {
  const [c, n, ci, cams, st, pk] = await Promise.all([json('countries.json'), json('nations.json'), json('cities.json'), json('cams.json'), json('us-states.json'), json('peaks.json')]); scans = await json('scans.json').catch(() => []); const [sn, wd] = await Promise.all([json('statenames.json'), json('world.json')]), EASY = { 'Russian Federation': 'Russia', 'Dem. Rep. Korea': 'North Korea', 'Republic of Korea': 'South Korea', 'Lao PDR': 'Laos' };
  Object.assign(D, { countries: c.map(a => ({ ...a, name: EASY[a.name] || a.name })), nat: n, cities: ci, cams, peaks: pk }); for (const s of st) STATES[s[0]] = s;
  D.big = ci.filter(a => a.now).sort((a, b) => b.now[10] - a.now[10]); D.big.forEach((a, i) => { a.place = i + 1; }); Object.assign(D, { states: sn, world: wd, names: true }); buildNames(); marks(); pickData(look()); redraw(); loadWorld();
  $('cams').append(new Option('Pick a camera', '')); cams.forEach((a, i) => $('cams').append(new Option(a[0], i)));
}
const loadUS = () => usIdx ||= json('us-index.json').then(l => l.map(a => ({ name: a[0], st: a[1], lat: a[2], lng: a[3], pop: a[4], county: !!a[5], k: plain(a[0]) }))).catch(e => { usIdx = null; throw e; });
let towns = null; const loadTowns = () => towns ||= json('world-towns.json').then(o => { const nm = new Intl.DisplayNames('en', { type: 'region' }), l = []; for (const cc in o) { const c = nm.of(cc) || cc, ck = plain(c); for (const t of o[cc].split(';')) { const [n, la, lo, p] = t.split('|'); l.push([plain(n), n, +la, +lo, +p, c, ck, cc.toLowerCase()]); } } return l; }).catch(e => { towns = null; throw e; });
// "Georgetown Texas" and "Georgetown TX" mean the same as "Georgetown, Texas"
function splitPlace(q) {
  if (q.includes(',')) return q.split(',').map(a => a.trim()); const w = q.trim().split(/\s+/); for (const k of [3, 2, 1]) { if (w.length <= k) continue; const t = plain(w.slice(-k).join(' ')); if (Object.values(STATES).some(s => plain(s[1]) === t || k === 1 && w.length > 1 && t.length === 2 && plain(s[2] || '') === t) || D.countries.some(c => plain(c.name) === t)) return [w.slice(0, -k).join(' '), w.slice(-k).join(' ')]; } return [q];
}
// the middle of a city's borders can be empty land, so go to where the street map puts its name: downtown
async function downtown(p) {
  const [x, y] = merc(p.lat, p.lng, 11), X = x - .5 | 0, Y = y - .5 | 0, all = Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => mvt(11, X + i, Y + j).then(t => { const l = t.layers.place, o = []; for (let k = 0; l && k < l.length; k++) { const f = l.feature(k), q = f.properties; if (/city|town|village|hamlet/.test(q.class) && plain(q['name:en'] || q.name || '') === plain(p.name)) { const g = f.loadGeometry()[0][0], [la, lo] = unmerc(X + i + g.x / 4096, Y + j + g.y / 4096, 11); o.push({ dLat: la, dLng: lo }); } } return o; }))), late = new Promise(r => setTimeout(r, 2500, []));
  return (await Promise.race([all, late])).flat()[0] || {};
}
async function find(q) {
  let n = plain(q); n = ALIAS[n] || n; if (!n) return null; if (n === 'world') return { lat: 20, lng: 10, km: 19000, name: 'World' };
  const sp = SPOTS[n]; if (sp) return { lat: sp[0], lng: sp[1], km: sp[2], tilt: sp[3], turn: sp[4], name: sp[5], city: D.cities.find(c => c.now && plain(c.name) === n) };
  const hit = (l, f) => l.find(a => plain(f(a)) === n), co = hit(D.countries, a => a.name); if (co) return { lat: co.lat, lng: co.lng, km: clamp((co.span || 1) * 160, 40, 9000), name: co.name, country: co };
  const us = await loadUS().catch(() => []); const parts = splitPlace(q), st = parts[1] && Object.entries(STATES).find(([, s]) => plain(s[1]) === plain(parts[1]) || plain(s[2] || '') === plain(parts[1])), nn = plain(parts[0]);
  const s = Object.entries(STATES).find(([, a]) => plain(a[1]) === n); if (s && n !== 'georgia') return { lat: s[1][3], lng: s[1][4], km: s[1][5], name: s[1][1], usState: s[0] };
  if (n === 'himalaya' || n === 'himalayas') return { lat: 27.9, lng: 85.5, km: 420, tilt: 66, name: 'Himalaya' };
  const big = !st && hit(D.cities.filter(a => a.now), a => a.name); if (big && big.now[10] > 1.5e6) return { lat: big.lat, lng: big.lng, km: 9, name: big.name, city: big };
  const all = us.filter(a => a.k === nn && (!st || a.st === st[0])), p = all.find(a => a.st === '48' && !st) || all[0], land = parts[1] && plain(parts[1]), abroad = st ? null : (await loadTowns().catch(() => [])).reduce((m, t) => t[0] === nn && (!land || t[6] === land || t[7] === land) && t[4] > (m?.[4] || 0) ? t : m, null);
  const pr = !st && D.states.find(a => plain(a[0]) === nn && !/^United States/.test(a[4]) && (!land || plain(a[4]) === land)); const province = () => pr && ({ lat: pr[1], lng: pr[2], km: clamp(pr[3] * 211, 90, 5000), name: pr[0], region: pr }); if (pr && !(p?.pop > 3e4) && !(abroad?.[4] > 1e5)) return province();
  if (abroad && (land || !p || abroad[4] > 1e5 && abroad[4] > 3 * p.pop)) return { lat: abroad[2], lng: abroad[3], km: clamp(Math.sqrt(abroad[4]) / 25, 1.8, 12), name: abroad[1], note: `${short(abroad[4])} people`, town: { name: abroad[1], pop: abroad[4], where: abroad[5] } }; if ((p && !land || p && st) && !p.county && !p.mid) { p.mid = true; Object.assign(p, await downtown(p).catch(() => ({}))); }
  if (p && !land || p && st) return { lat: p.dLat ?? p.lat, lng: p.dLng ?? p.lng, km: p.county ? 70 : clamp(Math.sqrt(p.pop) / 25, 2.5, 25), name: p.name, us: p };
  if (big) return { lat: big.lat, lng: big.lng, km: 9, name: big.name, city: big }; const any = !st && !land && hit(D.cities, a => a.name); if (any) return { lat: any.lat, lng: any.lng, km: 9, name: any.name, note: any.pop ? short(any.pop) + ' people' : any.country || '', small: any.pop ? any.country : '' };   if (pr) return province(); const pk = hit(D.peaks, a => a.name); if (pk) return { lat: pk.lat, lng: pk.lng, km: 14, tilt: 68, name: pk.name, note: num(pk.elev) + ' m high' };
  if (key) try { const g = new C.IonGeocoderService({ scene }), r = await g.geocode(q, C.GeocodeType.SEARCH); if (r[0]) { const d = r[0].destination, w = d instanceof C.Rectangle, c = w ? C.Rectangle.center(d) : C.Cartographic.fromCartesian(d); return { lat: c.latitude / RAD, lng: c.longitude / RAD, km: w ? clamp(Math.max(C.Rectangle.computeHeight(d), .6 * C.Rectangle.computeWidth(d)) * 6371 * 1.5, .35, 9000) : .6, name: r[0].displayName }; } } catch (e) { console.warn(e); }
  return null;
}
function cardFor(t, big, note, extra = []) { const c = begin(t); if (big) c.append(el('div', 'big', big)); if (note) c.append(el('p', 'note', note)); c.append(...extra); }
async function show(f) {
  if (f.country) return showCountry(f.country); if (f.city) return showCity(f.city); if (f.town) return showTown(f.town); if (f.usState) { await loadCensus(); return showUS(US.st[f.usState]); } if (f.us) return showRef(f.us);
  if (f.region) { await loadWR(); const i = WR.all.find(i => plain(i.name) === plain(f.name) && Math.abs(i.lat - f.lat) < 3) || regionAt(f.lat, f.lng); if (i) showRegion(i); return; } if (f.note) cardFor(f.name, f.note, f.small || ''); else closeCard();
}
const flag = f => { flagged = f.country || f.region || f.usState || f.km > 1500 ? null : { t: f.name, k: 'pin', lat: f.lat, lng: f.lng, max: Math.max(400, f.km * 8) }; setPins(); }; let flagged = null, pins = [], tradePins = [];
const setPins = () => { names.pins = [...pins, ...(tradePins.length ? tradePins : flagged ? [flagged] : [])]; pickData(where); redraw(); };
function showCam(i, go = true) { const a = D.cams[i]; if (!a) return; if (go) fly({ lat: a[1], lng: a[2], km: 3 }); const l = el('a', 'watch', 'Watch on the owner\'s site'); l.href = a[4]; l.target = '_blank'; l.rel = 'noopener'; cardFor(a[0], null, `${a[3]}. ${a[5]}`, [l]); }

/* ---------- 10 commands, also from the address bar and from Claude ---------- */
let sayT; function say(t, s = 7) { $('say').textContent = t; $('say').hidden = !t; clearTimeout(sayT); if (t) sayT = setTimeout(() => { $('say').hidden = true; }, s * 1000); }
const fin = (v, a, b) => Number.isFinite(+v) && v !== null && v !== '' ? clamp(+v, a, b) : undefined;
const setClean = on => { document.body.classList.toggle('clean', on); $('clean').textContent = on ? 'Show panels' : 'Hide panels'; };
async function run(c) { // every way of moving the map ends here
  if (typeof c === 'string') c = { go: c }; if (c.tour !== undefined) { if (c.tour === false) endTour(); else await tourStop(Number.isFinite(+c.tour) && c.tour !== true ? +c.tour - 1 : 0); return state(); } const me = c.inTour ? touring : ++touring; if (c.steps) { for (const s of c.steps) { if (me !== touring) return 'stopped'; await run({ ...s, inTour: 1 }); await new Promise(r => setTimeout(r, (s.wait ?? 5) * 1000)); } return 'tour done'; }
  let extra = {}; if (c.reset) { closeCard(); trader = null; ring = null; pins = []; flagged = null; setPins(); setSea(0); setMountains(1); setTall(1); playYears(null); setYear(NOW); setColor(''); setLayers(START); c = { lat: 20, lng: 10, km: 19000, tilt: 0, turn: 0, ...c }; }
  if (c.safe !== undefined && !!c.safe !== safe) { if (!c.safe && !key) say('The sharper pictures need your free Cesium key. Paste it under Settings.'); else { safe = !!c.safe; store.set('safe', safe ? '1' : '0'); await sources(); } }
  if (c.layers) setLayers(c.layers); if (c.only) setLayers({ height: false, lights: false, people: false, density: false, ...Object.fromEntries([].concat(c.only).map(k => [k, true])) }); if (c.sea != null) setSea(fin(c.sea, -130, 70) ?? 0); if (c.mountains != null) setMountains(fin(c.mountains, 0, 10) ?? 1); if (fin(c.towers, .2, 4) != null) setTall(fin(c.towers, .2, 4));
  if (fin(c.year, Y0, Y1) != null) { playYears(null); setYear(fin(c.year, Y0, Y1)); } if (c.play != null) playYears(c.play && { from: fin(c.play.from, Y0, Y1) ?? Y0, to: fin(c.play.to, Y0, Y1) ?? NOW, secs: fin(c.play.secs, 2, 60) ?? 12 }); if (c.color !== undefined) setColor(c.color || '');
  if (c.clear) { if (L.trade) setLayers({ trade: false }); trader = null; ring = null; pins = []; flagged = null; setPins(); closeCard(); overlays(); } if (Array.isArray(c.pins)) { pins = c.pins.slice(0, 40).filter(p => fin(p.lat, -90, 90) != null && fin(p.lng, -180, 180) != null).map(p => ({ t: String(p.name || '').slice(0, 60), k: 'pin', lat: +p.lat, lng: +p.lng })); setPins(); }
  if (c.circle && fin(c.circle.km, 1, 20000)) { const o = { lat: +c.circle.lat, lng: +c.circle.lng, km: +c.circle.km }; ring = ringAround(o); overlays(); await loadCells().catch(() => 0); extra = { inside_circle: Math.round(peopleNear(o.lat, o.lng, o.km)) }; }
  if (c.clean !== undefined) setClean(!!c.clean); if (c.hide) closeCard(); if (c.say) say(c.say, c.sayFor); if (c.camera) { const i = D.cams.findIndex(a => plain(a[0]).includes(plain(c.camera))); if (i < 0) extra.camera = 'none called that'; else showCam(i); }
  if (c.trade === false) setLayers({ trade: false }); else if (c.trade) { const o = typeof c.trade === 'string' ? (await find(c.trade))?.country : trader; if (!o) { say(typeof c.trade === 'string' ? `I have no trade numbers for "${c.trade}".` : 'Tap a country to see who it trades with.'); extra.trade = 'none'; } else { await loadEcon().catch(() => 0); trader = o; flagged = null; setLayers({ trade: true }); if (!c.go && c.lat == null) c = { ...c, lat: o.lat, lng: o.lng, km: c.km || 13000, tilt: c.tilt ?? 0, turn: 0 }; const e = D.econ[o.name] || {}; if (!e.to && !e.from) say(`There is no list of trade partners for ${o.name}.`); extra.trade = { country: o.name, sells: e.sell, buys: e.buy, to: e.to, from: e.from }; } }
  let f = null; if (c.go) { const slow = setTimeout(() => say(`Looking for ${c.go}`), 400); f = await find(c.go).finally(() => { clearTimeout(slow); if ($('say').textContent.startsWith('Looking for ')) say(''); }); if (!f) { say(`I could not find "${c.go}".`); return 'not found'; } flag(f); if (c.show !== false && !c.hide) show(f).catch(e => { console.warn(e); say('The numbers for that place did not load.'); }); }
  if (typeof c.show === 'string' && c.show !== c.go) { const o = await find(c.show); if (o) await show(o); else extra.show = 'no card for ' + c.show; }
  if (c.lat != null || f) await fly({ ...f, ...Object.fromEntries(['lat', 'lng', 'km', 'tilt', 'turn', 'secs'].filter(k => Number.isFinite(c[k])).map(k => [k, c[k]])) }); else if (c.km || c.tilt != null || c.turn != null) { const w = look(); await fly({ lat: w.lat, lng: w.lng, km: c.km ?? w.km, tilt: c.tilt ?? camera.pitch / RAD + 90, turn: c.turn ?? camera.heading / RAD, secs: c.secs }); }
  if (c.orbit === true) startOrbit(); else if (c.orbit === false) stopOrbit(); return { ...state(), ...extra };
}
const state = () => ({ ...Object.fromEntries(Object.entries(look()).map(([k, v]) => [k, +v.toFixed(5)])), tilt: Math.round(camera.pitch / RAD + 90), turn: Math.round(camera.heading / RAD), year: Math.round(time.year), color, sea, mountains, towers: tall, card: cardOpen(), tour: stopAt + 1, safe, key: !!key, layers: { ...L }, loading: globe.tilesLoaded ? 0 : 1, buildings: [...built.values()].filter(v => v && v !== 'busy').length });
window.worldmap = { run, state, ask: q => ask(q) };
let told = ''; function tell() { tint(where.km); const w = where, s = `#${w.lat.toFixed(5)},${w.lng.toFixed(5)},${w.km.toFixed(w.km < 10 ? 2 : 0)},${Math.round(camera.pitch / RAD + 90)},${Math.round(camera.heading / RAD)}`; $('scale').textContent = w.km < 1 ? `${num(w.km * 1000)} m away` : `${w.km < 10 ? w.km.toFixed(1) : num(w.km)} km away`; if (s !== told) { told = s; history.replaceState(null, '', s); } }

/* ---------- 10a trade lines: gold arcs to the places a country sells to, blue-green ones from the places it buys from ---------- */
const arcs = scene.primitives.add(new C.PolylineCollection()); let trader = null;
const glowing = (hex, a) => C.Material.fromType('PolylineGlow', { color: C.Color.fromCssColorString(hex).withAlpha(a), glowPower: .28, taperPower: 1 });
function arc(a, b, side) { // up over the globe and a little to one side, so selling and buying do not lie on top of each other
  const A = C.Cartesian3.normalize(C.Cartesian3.fromDegrees(a.lng, a.lat), new C.Cartesian3()), B = C.Cartesian3.normalize(C.Cartesian3.fromDegrees(b.lng, b.lat), new C.Cartesian3()), w = Math.max(.001, Math.acos(clamp(C.Cartesian3.dot(A, B), -1, 1))), N = C.Cartesian3.normalize(C.Cartesian3.cross(A, B, new C.Cartesian3()), new C.Cartesian3()), P = [];
  for (let i = 0; i <= 64; i++) { const t = i / 64, k = Math.sin(Math.PI * t), u = Math.sin((1 - t) * w) / Math.sin(w), v = Math.sin(t * w) / Math.sin(w), q = new C.Cartesian3(A.x * u + B.x * v + N.x * side * k * w * .07, A.y * u + B.y * v + N.y * side * k * w * .07, A.z * u + B.z * v + N.z * side * k * w * .07); C.Cartesian3.normalize(q, q); P.push(C.Cartesian3.multiplyByScalar(q, 6.378e6 + 9e3 + k * Math.min(w, 1.8) * 9e5, q)); } return P;
}
function drawTrade() {
  arcs.removeAll(); tradePins = []; $('tradekey').hidden = true; const e = L.trade && trader && D.econ[trader.name]; if (e && (e.to || e.from)) {
    const by = new Map(), at = n => D.countries.find(c => c.name === n); for (const [k, l] of [['to', e.to], ['from', e.from]]) for (const [n, v] of l || []) { const c = at(n); if (!c || c === trader) continue; if (!by.has(c)) by.set(c, {}); by.get(c)[k] = v; arcs.add({ positions: k === 'to' ? arc(trader, c, 1) : arc(c, trader, 1), width: 5 + Math.sqrt(v) * 2.1, material: glowing(k === 'to' ? '#ffb64f' : '#5fe3d0', .85) }); }
    tradePins = [{ t: trader.name, k: 'pin', lat: trader.lat, lng: trader.lng }, ...[...by].sort(([, a], [, b]) => Math.max(b.to || 0, b.from || 0) - Math.max(a.to || 0, a.from || 0)).map(([c, v]) => ({ t: `${c.name}, ${[v.to && `buys ${+v.to}%`, v.from && `sells ${+v.from}%`].filter(Boolean).join(', ')}`, k: 'pin', lat: c.lat, lng: c.lng }))];
    const [a, b, d] = $('tradekey').children; a.textContent = `Where ${trader.name}'s trade goes${e.y?.to ? ', ' + e.y.to : ''}`; b.lastChild.textContent = 'Gold: sells to, % of all it sells'; d.lastChild.textContent = 'Green: buys from, % of all it buys'; $('tradekey').hidden = false;
  } setPins();
}
opts.trade = c => { trader = c; if (L.trade) loadEcon().then(drawTrade).catch(() => 0); };
opts.lines = c => run({ trade: c.name });

/* ---------- 10c the guided tour: one stop at a time, Next and Back ---------- */
let stopAt = -1, before = null;
async function tourStop(i) {
  i = clamp(i, 0, TOUR.length - 1); const s = TOUR[i], b = $('tour'); before ||= { ...L }; stopAt = i; document.body.classList.add('touring'); $('answer').textContent = ''; say('');
  $('tourn').textContent = `Stop ${i + 1} of ${TOUR.length}`; $('tourt').textContent = s.title; $('tourx').textContent = s.text; $('toura').textContent = s.ask; $('tourback').disabled = i === 0; $('tournext').textContent = i === TOUR.length - 1 ? 'Finish' : 'Next';
  $('tours').replaceChildren(...(s.src || []).map(([t, u]) => { const a = el('a', '', t); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; })); b.hidden = false; b.scrollTop = 0; await run({ ...s.map, km: s.map.km * (!narrow.matches || s.map.km < 100 ? 1 : s.map.km > 10000 ? .8 : 1.25), secs: innerWidth && matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 3.5 });
}
function endTour() { if (stopAt < 0) return; stopAt = -1; $('tour').hidden = true; document.body.classList.remove('touring'); const was = before; before = null; run({ clear: true, color: '', sea: 0, mountains: 1, layers: was }); }
$('tournext').onclick = () => stopAt === TOUR.length - 1 ? endTour() : tourStop(stopAt + 1); $('tourback').onclick = () => tourStop(stopAt - 1); $('tourend').onclick = endTour;

/* ---------- 10b plain questions in the search box, answered from the map's own numbers ---------- */
const WORDS = [['trade lines?|trade routes?', 'trade'], ['people|population|crowds?|towers?', 'people'], ['density|glow', 'density'], ['heights?|elevation|topography', 'height'], ['city lights|lights|night', 'lights'], ['photos?|satellite', 'photo'], ['streets?|roads?', 'streets'], ['buildings?', 'buildings'], ['landmarks?', 'sights'], ['cameras?', 'cams'], ['charts?', 'charts'], ['lines|borders', 'lines'], ['names|labels', 'names'], ['counties|county lines', 'counties'], ['city limits', 'cityborders'], ['peaks?', 'peaknames']];
const TOPICS = [['(sells?|exports?) (the )?most|(main|top|biggest) (exports?|goods|products)|trade goods|goods', 'kind'], ['econom(y|ies|ic) (growth|growing|grew)|(fast(est)?|quickly) growing econom(y|ies)', 'boom'], ['farm ?(workers|jobs)|farmers', 'farmjobs'], ['farm(ing|s)?|agriculture', 'farm'], ['industry|industrial|factories|manufacturing', 'industry'], ['services', 'services'], ['military|army|armies|defen[cs]e', 'army'], ['debts?', 'debt'], ['inflation|cost of living|rising prices', 'prices'], ['inequality|income gap|unequal|equal', 'gap'], ['literacy|can read|read and write|literate', 'read'], ['remittances|sent home', 'sent'], ['natural resources|oil money', 'rents'], ['exporters?|exports?', 'exp'], ['importers?|imports?', 'imp'], ['gdp|econom(y|ies)', 'gdp'], ['household income', 'income'], ['income|rich(est)?|money|wealth(iest|y)?|earn', 'earn'], ['life expectancy|live (the )?longest|lifespan', 'life'], ['poor(est)?|poverty', 'poorest'], ['children per|births?|fertility|babies per', 'children'], ['infants?|babies', 'infants'], ['kids|young(est)?', 'kids'], ['old(est)?|elder(s|ly)?|seniors?', 'elders'], ['urban|live in cities', 'cities'], ['jobless|unemploy(ed|ment)|out of work', 'jobless'], ['internet|online', 'online'], ['electric(ity)?|power', 'electric'], ['clean water|water', 'water'], ['forests?|trees', 'forest'], ['carbon|co2|pollution', 'carbon'], ['growth|growing|grew', 'growth'], ['crowd(ed|ing)|dens(e|est|ity)|packed', 'crowding'], ['home (value|price)s?|house prices?', 'home'], ['rent', 'rent'], ['own(ers?|ership)?', 'own'], ['median age|middle age|age', 'age'], ['college|educated|education|degrees?', 'college'], ['commutes?', 'commute'], ['immigrants?|born (outside|abroad)', 'abroad'], ['(homes|houses) built', 'built']];
const has = (q, w) => new RegExp(`\\b(${w})\\b`).test(q);
async function peopleIn(q, y) { // how many people lived somewhere in a year, as far as the data goes
  const f = await find(q); if (!f) return null; const between = h => { const i = h.findIndex(a => a[0] >= y); if (i < 0 || y < h[0][0]) return null; const [b, v] = h[i], [a, u] = h[Math.max(0, i - 1)]; return b === a ? v : mix(u, v, (y - a) / (b - a)); }; let v = null, name = f.name;
  if (f.country) v = f.country.hist && between(f.country.hist); else if (f.city) { v = y >= Y0 && y <= Y1 ? inYear(f.city.now, y) : null; name += ', counting everyone within 40 km,'; } else if (f.usState) { await loadCensus(); v = US.st[f.usState].hist?.[y - 2000]; } else if (f.us) { await (f.us.county ? loadCensus() : loadState(f.us.st)); v = (f.us.county ? US.counties : US.places[f.us.st]).find(a => a.name === f.us.name && a.st === f.us.st)?.hist?.[y - 2000]; }
  else if (f.region) { await loadWR(); const i = WR.all.find(i => plain(i.name) === plain(f.name) && Math.abs(i.lat - f.lat) < 3); v = i && y >= Y0 && y <= Y1 ? inYear(i.five, y) : null; } return [name, v];
}
let asked = 0; const paintWorld = k => { setColor(k); return run({ km: 19000, tilt: 0 }); };
// "what does Egypt sell", "who exports coffee", "who does Japan trade with", "economy of Peru"
async function askTrade(n, text, tell, mine) {
  if (state50(n)) return false; const w = n.replace(/^(please |can you |could you |hey |ether |tell me |show me )+/, '');
  const who = /^(?:who|what countries|which countries|countries that|which country|what country|where)(?: (?:all|else|in the world))? (?:is |are |does |do )?(sells?|exports?|buys?|imports?|grows?|grown|farms|produces?|mines?|mined|has|have)(?: the)?(?: most| biggest)? (.+?)(?: from| the most| most)?$/.exec(w);
  if (who && !/^(the |a )?(most|highest|lowest|biggest|largest|best|worst|fastest)\b/.test(who[2]) && !/\b(people|population|income|debt|inflation|gdp|economy)\b/.test(who[2])) {
    const how = /^(sell|export)/.test(who[1]) ? 'sell' : /^(buy|import)/.test(who[1]) ? 'buy' : /^(grow|farm|produce)/.test(who[1]) ? 'grow' : 'dig', thing = who[2].replace(/^(the|a|any) /, ''); let l = await traders(thing, how), k = how; if (!l.length && how === 'grow') { l = await traders(thing, k = 'sell'); } if (!l.length && how === 'dig') l = await traders(thing, k = 'sell'); if (!mine()) return true;
    if (!l.length) { tell(`No country has ${thing} on that list. I only have the top five goods each country ${how === 'buy' ? 'buys' : 'sells'}, the top ten crops and the main resources.`); return true; }
    const t = { sell: `Countries where ${thing} is one of the top five things they sell`, buy: `Countries where ${thing} is one of the top five things they buy`, grow: `Countries where ${thing} is a top ten crop`, dig: `Countries with ${thing} in the ground or on the land` }[k]; closeCard(); setColor(''); await loadWR(); await loadCensus().catch(() => 0); picked = l.flatMap(c => c.name === 'United States' ? US.counties || [] : WR.of[c.name] || []); picked.strong = true; overlays();
    tell(`${t}: ${l.length}\n${l.slice(0, 20).map(c => c.name).join(', ')}${l.length > 20 ? `, and ${l.length - 20} more` : ''}.\n${k === 'dig' ? 'Countries that live most off their natural resources, in dollars, come first.' : 'Where it ranks higher on the list comes first.'} This is not a ranking by amount${k === 'sell' || k === 'buy' ? ', and a big trader is missing if five other goods bring in more' : ''}.`); await run({ km: 19000, tilt: 0 }); return true;
  }
  if (!/\b(trades?|trading|sells?|exports?|buys?|imports?|econom(y|ies)|goods|makes?|grows?|mines?|partners?|gdp|crops|resources|products|religions?|languages?)\b/.test(n) || /^(color|colour|paint|top|hide|turn)\b/.test(n) || /\btrade lines?$/.test(w)) return false;
  const c = [...D.countries].sort((a, b) => b.name.length - a.name.length).find(c => has(n, plain(c.name))) || (/\b(usa?|america)\b/.test(n) && D.countries.find(c => c.name === 'United States')) || (/\b(uk|britain|england)\b/.test(n) && D.countries.find(c => c.name === 'United Kingdom')); if (!c) return false;
  await loadEcon(); if (!mine()) return true; const e = D.econ[c.name] || {}, l = v => v?.join(', '), p = v => v?.map(a => `${a[0]} ${+a[1]}%`).join(', '), y = k => e.y?.[k] ? ` (${e.y[k]})` : '', T = { sell: e.sell && `sells the most: ${l(e.sell)}${y('sell')}`, buy: e.buy && `buys the most: ${l(e.buy)}${y('buy')}`, to: e.to && `sells to: ${p(e.to)}${y('to')}`, from: e.from && `buys from: ${p(e.from)}${y('from')}`, grow: e.grow && `grows: ${l(e.grow)}`, dig: e.dig && `has: ${e.dig}`, make: e.make && `makes: ${e.make}`, rel: e.rel && `religions: ${e.rel}`, lang: e.lang && `languages: ${e.lang}` };
  const want = /religio/.test(n) ? ['rel'] : /language/.test(n) ? ['lang'] : /\bwho\b|\bwith\b|partner|\bwhere\b/.test(n) ? ['to', 'from'] : /\b(sells?|exports?)\b/.test(n) && !/\b(buys?|imports?)\b/.test(n) ? ['sell', 'to'] : /\b(buys?|imports?)\b/.test(n) && !/\b(sells?|exports?)\b/.test(n) ? ['buy', 'from'] : /\b(grows?|crops)\b/.test(n) ? ['grow'] : /\b(mines?|resources)\b/.test(n) ? ['dig'] : /\bmakes?\b/.test(n) ? ['make'] : ['sell', 'buy', 'to', 'from'], out = want.map(k => T[k]).filter(Boolean);
  tell(out.length ? c.name + '\n' + out.map(t => t[0].toUpperCase() + t.slice(1)).join('\n') : `I have no list like that for ${c.name}.`); if (!/^(rel|lang)$/.test(want[0])) opts.jump = c.name;
  if (want.includes('to')) { await showCountry(c); await run({ trade: c.name, km: 12000 }); } else await run({ go: c.name }); return true;
}
const state50 = n => { const s = Object.values(STATES).find(s => has(n, plain(s[1]))); return s && !/^georgia$/i.test(s[1]); };
async function ask(text) {
  const mine = ++asked;
  const A = $('answer'), n = plain(text), y = +(/\b(19[789]\d|20[0-3]\d)\b/.exec(n)?.[1] || 0), tell = t => { A.textContent = t; }, state = Object.entries(STATES).find(([, s]) => has(n, plain(s[1]))); tell('');
  if (/^(start over|reset|whole world)$/.test(n)) return run({ reset: true }); if (/\btour\b/.test(n)) return /\b(stop|end|close|quit)\b/.test(n) ? endTour() : tourStop(0); if (/^(stop|pause)\b/.test(n)) { playYears(null); stopOrbit(); touring++; return; } if (/\bplay\b.*\byears?\b|\bover time\b|\bthrough the years\b/.test(n)) return run({ play: { from: Y0, to: NOW, secs: 12 } });
  const topic = TOPICS.find(([w]) => has(n, w))?.[1], many = /\b(top|most|least|rank|biggest|largest|highest|lowest|longest|poorest|richest|oldest|youngest|which|where)\b/.test(n) && /\b(countr(y|ies)|count(y|ies)|cit(y|ies)|towns?|places?|econom(y|ies)|exporters?|importers?|arm(y|ies)|militar(y|ies))\b/.test(n);
  if (await askTrade(n, text, tell, () => mine === asked)) return;
  if (many && topic === 'kind') return paintWorld('kind');
  if (many) { // "top 10 countries by income", "poorest counties in Texas"
    const kind = /\bcount(y|ies)\b/.test(n) ? 'county' : /\b(cit(y|ies)|towns?)\b/.test(n) && !/countr/.test(n) ? 'city' : 'country', swap = { earn: 'income', poorest: 'poverty', kids: 'age', elders: 'age' }, by = kind === 'country' ? { growth: 'growing', crowding: 'density' }[topic] || topic || (/\b(area|size)\b/.test(n) ? 'area' : /\b(high|height|mountain)/.test(n) ? 'height' : 'people') : swap[topic] || topic || 'people', lowest = /\b(lowest|least|smallest|cheapest|fewest)\b/.test(n) || kind !== 'country' && topic === 'kids', limit = +(/\btop (\d+)\b/.exec(n)?.[1] || 10);
    if (kind === 'city' && !state) { if (topic && topic !== 'people') { tell('Name a US state too, like "richest cities in Texas".'); return; } tell('Biggest cities, people within 40 km of the center, 2025\n' + D.big.slice(0, clamp(limit, 1, 25)).map((c, i) => `${i + 1}. ${c.name}, ${short(c.now[10])}`).join('\n')); return run({ reset: false, layers: { people: true, split: false }, km: 19000 }); }
    const l = await rank({ by, kind, state: state?.[0], lowest, limit }).catch(() => null); if (l) { tell(`${l.title}${kind === 'country' ? '' : `, ${kind === 'city' ? 'cities' : 'counties'}${state ? ' in ' + state[1][1] : ''}`}, ${lowest ? 'lowest' : 'highest'} first\n` + l.rows.map((r, i) => `${i + 1}. ${r[0]}, ${r[1]}`).join('\n')); const paint = { density: 'crowding', growing: 'growth' }[by] || by; if (shades(paint)) setColor(paint); return run(state ? { go: state[1][1], show: false } : kind === 'county' ? { lat: 38.5, lng: -97, km: 4600, tilt: 0 } : { km: 19000, tilt: 0 }); }
  }
  if (/^(color|colour|show|paint|map)\b/.test(n) && topic && !/^show (me )?(the )?(people|density|height)/.test(n)) { if (/\bcolou?r|paint|by\b/.test(n) || !WORDS.some(([w]) => has(n, w))) { const us = state || /\b(us|usa|america|counties|texas)\b/.test(n), k = us && { earn: 'income', poorest: 'poverty' }[topic] || topic; setColor(k); if (state) run({ go: state[1][1], show: false }); else if (!shades(k).world) run({ lat: 38.5, lng: -97, km: 4600, tilt: 0 }); return; } }
  const turn = /^(show|turn on|switch on|bring back|add)\b/.test(n) ? true : /^(hide|turn off|switch off|remove)\b/.test(n) ? false : null, what = turn !== null && WORDS.find(([w]) => has(n, w)); if (what && n.split(' ').length < 7) { setLayers({ [what[1]]: turn }); if (y) run({ year: y }); return; } if (turn === false && /colou?r/.test(n)) return setColor('');
  if (y && n.replace(/\b(19|20)\d\d\b/, '').replace(/\b(show|me|the|year|in|go|to|people|world)\b/g, '').trim() === '') return run({ year: y, layers: { people: true } }); const sm = /\bsea\b.*?(\d+) ?(m|meters?|ft|feet)?\b(.*)/.exec(n); if (sm) return run({ sea: (/lower|down|below/.test(n) ? -1 : 1) * sm[1] * (/^f/.test(sm[2] || '') ? .3048 : 1) }); if (/ice age/.test(n)) return run({ sea: -120, layers: { height: true } });
  // "how many people live in Japan", "population of Waco in 1990", "take me to Petra"
  const place = text.trim().replace(/[?!.]+$/, '').replace(/^(please |can you |could you |hey |ether,? )+/i, '').replace(/^(how many people (live|lived|are|were) (in|there in)|how (big|large|crowded|populated) (is|was)|what('s| is| was) the population (of|in)|population (of|in)|tell me about|take me to|go to|fly to|zoom (in )?(to|on|in on)|show me|show|where is|where's|find|what is|open)\s+/i, '').replace(/\s+(in|during|by)?\s*(19|20)\d\d$/i, '').replace(/^the /i, '');
  if (y) peopleIn(place, y).then(v => { if (v !== null && mine === asked) tell(v[1] ? `${v[0]} had about ${short(v[1])} people in ${y}${y > NOW ? ' (forecast)' : ''}.` : `I don't have a count for ${v[0]} in ${y}. The towers show ${y}.`); }).catch(e => console.warn(e));
  const r = await run({ go: place, ...(y ? { year: y } : {}) }); if (r === 'not found') { say(''); if (mine === asked) tell(`I could not find "${place}". I know places, years and the map's own numbers: try "Petra", "population of Japan in 1990", "top 10 countries by income" or "color by life expectancy". For bigger questions, ask me in our chat.`); }
}
{ const R = window.SpeechRecognition || window.webkitSpeechRecognition, m = $('mic'); if (R) { m.hidden = false; let on = null; m.onclick = () => { if (on) return on.stop(); const r = on = new R(); r.lang = 'en-US'; r.interimResults = true; let t = ''; m.classList.add('on'); m.textContent = 'Done'; r.onresult = e => { t = [...e.results].map(a => a[0].transcript).join(' '); $('q').value = t; }; r.onerror = e => { if (e.error !== 'aborted' && e.error !== 'no-speech') say('The microphone is not available here. You can type instead.'); }; r.onend = () => { on = null; m.classList.remove('on'); m.textContent = 'Talk'; if (t) { $('q').value = ''; ask(t); } }; r.start(); }; } }

/* ---------- 11 buttons ---------- */
const button = (box, text, fn) => { const b = el('button', '', text); b.type = 'button'; b.onclick = fn; $(box).append(b); return b; };
for (const box in NAMES) for (const k in NAMES[box]) button(box, NAMES[box][k], () => { setLayers({ [k]: !L[k] }); if (k === 'cityborders' && L[k] && where.km > 300) say('Zoom in on a US city to see its limits.'); }).dataset.k = k; marks();
$('together').onclick = () => setLayers({ people: true, split: false }); $('apart').onclick = () => { setLayers({ people: true, split: true }); if (where.km > 3950) say('Zoom in to see cities split up.'); }; $('bare').onclick = () => { const any = [...LINES, ...LABELS].some(k => L[k]); setLayers({ lines: !any, names: !any }); };
$('ex').oninput = e => setMountains(+e.target.value); $('sea').oninput = e => setSea(+e.target.value); $('tall').oninput = e => setTall(+e.target.value); $('year').oninput = e => { const y = +e.target.value; playYears(null); if (!L.people) setLayers({ people: true }); setYear(y); }; $('play').onclick = () => playYears(playing ? null : { from: Y0, to: NOW, secs: 12 }); setMountains(1); setSea(0); setTall(1); setYear(NOW);
$('paint').append(new Option('Nothing', '')); for (const [t, o, q] of [['Whole world, by region', MEASURE, m => m.world], ['Every country, economy and trade', ECON, () => 1], ['Every country, daily life', NATION, () => 1], ['US cities and counties', MEASURE, m => !m.world]]) { const g = el('optgroup'); g.label = t; for (const k in o) if (q(o[k])) g.append(new Option(o[k].t, k)); $('paint').append(g); }
$('paint').onchange = e => { setColor(e.target.value); const w = where; if (color && !shades(color).world && !(w.km < 6400 && w.lng < -60 && w.lng > -170 && w.lat > 15)) run({ go: 'Texas' }); };
button('views', 'Take the tour', () => { $('side').classList.toggle('shut', narrow.matches); tourStop(0); }).className = 'first'; button('views', 'Egypt and the Nile', () => run({ go: 'Egypt', layers: { people: true, split: true }, km: 1500, tilt: 42 })); button('views', 'Texas', () => run({ go: 'Texas', layers: { people: true } })); button('views', 'Georgetown', () => run({ go: 'Georgetown, Texas' })); button('views', 'Pyramids of Giza', () => run({ go: 'Giza' }));
button('views', 'Himalaya', () => run({ go: 'Himalaya', hide: true, layers: { height: true, people: false }, mountains: 2 })); button('views', 'Half of humanity', () => { run({ clear: true, year: 2025, lat: 29, lng: 101, km: 15000, tilt: 0, circle: { lat: 29, lng: 101, km: 3417 }, layers: { people: true } }); say('About half of everyone alive lives inside this circle, 3,400 km from the middle to the edge.', 10); });
button('views', 'Ice age coasts', () => { run({ hide: true, sea: -120, lat: 53, lng: 2, km: 2600, tilt: 20, layers: { height: true, people: false } }); say('Sea 120 m lower. Britain is joined to Europe by land now under the North Sea.', 10); }); button('views', 'Whole world, start over', () => run({ reset: true }));
const narrow = matchMedia('(max-width:760px)'), putBar = () => { if (narrow.matches) $('side').insertBefore($('bar'), $('more')); else $('side').after($('bar')); }; narrow.onchange = putBar; putBar(); new ResizeObserver(() => { $('credits').style.bottom = narrow.matches ? $('side').offsetHeight + 6 + 'px' : ''; }).observe($('side')); // the credits sit just above the panel on a phone
$('ask').onsubmit = e => { e.preventDefault(); const q = $('q').value.trim(); if (q) ask(q); $('q').blur(); if (innerWidth < 760) $('side').classList.add('shut'); };
$('safe').onclick = () => run({ safe: !safe }); $('in').onclick = () => zoomBy(.5); $('out').onclick = () => zoomBy(1.6); $('orbit').onclick = () => orbit ? stopOrbit() : startOrbit(); $('clean').onclick = () => setClean(!document.body.classList.contains('clean')); addEventListener('keydown', e => { if (e.key === 'Escape') { setClean(false); closeCard(); } });
// the same spot at about the same size in Google Maps, as a plain link: no key, nothing loaded from Google here
function googleUrl() { const w = look(), z = clamp(Math.round(Math.log2(156543 * Math.max(.1, Math.cos(w.lat * RAD)) * Math.max(innerWidth, innerHeight) / (1155 * w.km))), 2, 20); return `https://www.google.com/maps/@?api=1&map_action=map&center=${w.lat.toFixed(6)}%2C${w.lng.toFixed(6)}&zoom=${z}&basemap=satellite`; }
$('gmaps').onclick = () => window.open(googleUrl(), '_blank', 'noopener');
$('tilt').onclick = () => { const w = look(), t = camera.pitch / RAD + 90; fly({ ...w, tilt: t < 20 ? 45 : t < 55 ? 68 : 0, turn: camera.heading / RAD, secs: 1.2 }); }; $('north').onclick = () => { const w = look(); fly({ ...w, tilt: camera.pitch / RAD + 90, turn: 0, secs: 1 }); };
$('more').onclick = () => { const s = $('side').classList.toggle('shut'); $('more').setAttribute('aria-expanded', !s); }; $('cams').onchange = e => { if (e.target.value !== '') showCam(+e.target.value); e.target.value = ''; };
{ const a = el('optgroup'), b = el('optgroup'); a.label = 'Ancient sites'; b.label = 'Cities and nature'; for (const [k, s] of Object.entries(SPOTS).sort((x, y) => x[1][5].localeCompare(y[1][5]))) (CITIES.includes(k) ? b : a).append(new Option(s[5], k)); $('spots').append(a, b); } $('spots').onchange = e => { if (e.target.value) run({ go: e.target.value }); e.target.value = ''; };
const keyed = () => { $('keystate').textContent = key ? 'Your Cesium key is saved in this browser only.' : 'Optional. A free Cesium key adds sharper photos worldwide and Google 3D cities.'; $('forget').hidden = !key; }; keyed();
$('keyform').onsubmit = e => { e.preventDefault(); const v = $('key').value.trim(); if (!v) return; key = v; store.set('ion', v); $('key').value = ''; C.Ion.defaultAccessToken = v; safe = false; store.set('safe', '0'); keyed(); sources(); }; $('forget').onclick = () => { key = ''; store.set('ion', null); C.Ion.defaultAccessToken = ''; safe = true; L.google = false; if (google) { scene.primitives.remove(google); google = null; } keyed(); sources(); };
const hand = new C.ScreenSpaceEventHandler(scene.canvas); hand.setInputAction(() => stopOrbit(), C.ScreenSpaceEventType.LEFT_DOWN);
hand.setInputAction(({ position: { x, y } }) => { // a name first, then the ground under the finger
  const m = names.boxes.find(b => Math.abs(b[0] - x) < b[2] + 3 && Math.abs(b[1] - y) < b[3] + 6)?.[4], oops = e => { console.warn(e); say('The numbers for that place did not load.'); }; if (m?.cam) return showCam(D.cams.indexOf(m.cam), false); if (m?.us) return showUS(m.us); if (m?.ref) return showRef(m.ref).catch(oops); if (m?.town) return showTown({ name: m.t, pop: m.town[4], where: m.town[5] }); if (m?.country) return showCountry(m.country);
  if (m?.city?.now) return showCity(m.city); if (m?.state) { const us = /^United States/.test(m.state[4]) && Object.entries(STATES).find(([, a]) => a[1] === m.t); return show(us ? { usState: us[0] } : { region: m.state, name: m.t, lat: m.lat, lng: m.lng }).catch(oops); } if (m && !m.city || where.km < 3 || googleOn()) return;
  const r = camera.getPickRay(new C.Cartesian2(x, y)), p = r && globe.pick(r, scene) || camera.pickEllipsoid(new C.Cartesian2(x, y)); if (!p) { closeCard(); return; } const q = C.Cartographic.fromCartesian(p); q.height = mountains ? q.height / mountains : 0; loadRelief().catch(() => 0).then(async () => { const lat = q.latitude / RAD, lng = q.longitude / RAD, [tx, ty] = merc(clamp(lat, -85, 85), lng, 8), a = await heights(8, tx | 0, ty | 0).catch(() => null), h = q.height > 1 || !a ? q.height : a[Math.min(255, ty % 1 * 256 | 0) * 256 + Math.min(255, tx % 1 * 256 | 0)]; return tapped({ lat, lng, h }, where.km, L.people); }).catch(oops);
}, C.ScreenSpaceEventType.LEFT_CLICK); scene.canvas.addEventListener('wheel', stopOrbit, { passive: true }); scene.canvas.addEventListener('pointerdown', () => { touring++; });
addEventListener('hashchange', () => { if (location.hash !== told) fromHash(); });
/* ---------- 11 letting Claude move the map from a chat ----------
   Opening the site once with the owner's private link (#link=<mailbox>/<code>) saves it in this browser. From then on the page listens to that
   one slot in the owner's own Firebase mailbox: a move comes in, the map does it and writes back where it is. The code is not in this public file. */
let line = null, lastId = store.get('linkid');
function listen() {
  const slot = store.get('link'); line?.close(); line = null; $('linked').hidden = !slot; if (!slot) return; const [box, code] = slot.split('/'), url = `https://${box}.firebaseio.com/${code}.json`; let first = true;
  const l = line = new EventSource(url), status = t => { $('linkstate').textContent = t; }; status('Connecting to Claude'); l.onerror = () => { status('Connecting to Claude'); first = true; if (l.readyState === 2) setTimeout(() => { if (line === l) listen(); }, 15000); };
  l.addEventListener('cancel', () => { l.close(); status('This link no longer works. Ask Claude for a new one.'); });
  l.addEventListener('put', async e => {
    status('Claude can move this map.'); const waiting = first; first = false; let m; try { m = JSON.parse(JSON.parse(e.data).data); } catch { return; } if (!m?.id || !m.run || typeof m.run !== 'object' || m.id === lastId || waiting && Math.abs(Date.now() - m.at) > 150000) return;
    lastId = m.id; store.set('linkid', m.id); const back = await run(m.run).catch(err => { console.warn('link', err); return 'That move failed.'; }); fetch(url, { method: 'PUT', body: JSON.stringify(JSON.stringify({ re: m.id, map: back }).slice(0, 3900)) }).catch(() => 0);
  });
}
$('unlink').onclick = () => { store.set('link', null); listen(); say('Disconnected. Open your private link again to reconnect.'); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && line && line.readyState !== 1) listen(); }); addEventListener('online', listen);
function fromHash() { const a = decodeURIComponent(location.hash.slice(1)); if (!a) return false; const pair = /^link=([\w-]+\/[\w-]{20,64})$/.exec(a); if (pair) { store.set('link', pair[1]); history.replaceState(null, '', location.pathname); told = ''; listen(); say('Connected. Claude can move this map now.'); return true; } const v = a.split(',').map(Number); if (v.length >= 2 && v.every(Number.isFinite)) { fly({ lat: v[0], lng: v[1], km: v[2] || 3, tilt: v[3] ?? 50, turn: v[4] || 0, secs: 0 }); return true; } run({ go: a }); return true; }

camera.setView({ destination: C.Cartesian3.fromDegrees(10, 20, 1.9e7) });
(async () => { const hash = location.hash; await Promise.all([document.fonts.load('600 12px "Alegreya Sans"').catch(() => 0), sources().catch(e => { console.error(e); say('Some map pictures did not load. Check your connection.'); })]); $('load').remove(); await loadPlaces().catch(e => { console.error(e); say('Place names did not load.'); }); if (hash) { location.hash = hash; fromHash(); } if (!line) listen(); window.worldmap.ready = true; })();
