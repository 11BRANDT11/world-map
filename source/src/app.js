// Street-level world map. Free sources need no key; a Cesium ion key (kept only in this browser) adds sharper worldwide photos and Google 3D.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader as Pbf } from 'pbf';
const C = window.Cesium, $ = id => document.getElementById(id), RAD = Math.PI / 180;
const el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; };
const num = v => Math.round(v).toLocaleString('en-US'), short = v => v >= 1e9 ? (v / 1e9).toFixed(2) + ' billion' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' million' : num(v);
const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const json = f => fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- 1 settings ---------- */
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } } };
let key = store.get('ion') || '', safe = !key || store.get('safe') !== '0';
const L = { photo: true, streets: true, buildings: true, places: true, sights: true, google: false };
const NAMES = { photo: 'Photo', streets: 'Streets', buildings: '3D buildings', places: 'City names', sights: 'Landmarks', google: 'Google 3D cities' };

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
    for (let i = 0; i < 65536; i++) o[i] = Math.max(-430, d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768); return o; // the sea stays flat at the bottom of the lowest dry land
  });
  p.catch(() => pics.delete(k)); pics.set(k, p); if (pics.size > 260) pics.delete(pics.keys().next().value); return p;
}
const sampleH = (a, u, v) => { const x = clamp(u * 256 - .5, 0, 254.999), y = clamp(v * 256 - .5, 0, 254.999), i = x | 0, j = y | 0, f = x - i, g = y - j, q = j * 256 + i; return (a[q] * (1 - f) + a[q + 1] * f) * (1 - g) + (a[q + 256] * (1 - f) + a[q + 257] * f) * g; };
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
const US = C.Rectangle.fromDegrees(-125, 24.4, -66.9, 49.4);
const sentinel = () => new C.UrlTemplateImageryProvider({ url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', maximumLevel: 14, credit: new C.Credit('<a href="https://cloudless.eox.at" target="_blank" rel="noopener">Sentinel-2 cloudless by EOX (contains modified Copernicus Sentinel data 2016)</a>', true) });
function usgs() {
  const p = new C.UrlTemplateImageryProvider({ url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', maximumLevel: 19, rectangle: US, credit: new C.Credit('US photos: U.S. Geological Survey, National Geospatial Program', true) });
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
    try { const p = await C.SingleTileImageryProvider.fromUrl(`data/scans/${s[0]}.jpg`, { rectangle: C.Rectangle.fromDegrees(a, b, c, d), credit: `Site photo: modified Copernicus Sentinel-2 data ${s[2].slice(0, 4)}` }), l = viewer.imageryLayers, i = l.indexOf(layerS); if (s.on !== true || i < 0) return; const y = l.addImageryProvider(p, i); y.show = L.photo; redraw(); } catch (e) { console.warn('scan', e); s.on = false; } }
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
const streets = {
  tileWidth: PX, tileHeight: PX, maximumLevel: 19, minimumLevel: 0, tilingScheme: new C.WebMercatorTilingScheme(), rectangle: new C.WebMercatorTilingScheme().rectangle, tileDiscardPolicy: undefined, errorEvent: new C.Event(), hasAlphaChannel: true, proxy: undefined, ready: true,
  credit: new C.Credit('<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', true),
  getTileCredits: () => undefined, pickFeatures: () => undefined,
  requestImage(x, y, z) { return drawStreets(x, y, z); },
};
async function drawStreets(x, y, z) {
  const c = document.createElement('canvas'); c.width = c.height = PX; if (z < 2) return c;
  const s = Math.max(0, z - 14), n = 2 ** s, X = x >> s, Y = y >> s, t = await mvt(z - s, X, Y).catch(() => null); if (!t) return c;
  const g = c.getContext('2d'), k = PX * n / 4096, ox = (x % n) * PX, oy = (y % n) * PX, near = 2 ** (z - 16); g.translate(-ox, -oy); g.lineJoin = g.lineCap = 'round';
  const draw = (f, w, col) => { g.beginPath(); eachLine(f, k, l => { let a = 1e9, b = 1e9, d = -1e9, e = -1e9; for (const p of l) { if (p[0] < a) a = p[0]; if (p[0] > d) d = p[0]; if (p[1] < b) b = p[1]; if (p[1] > e) e = p[1]; } if (d < ox - 20 || a > ox + PX + 20 || e < oy - 20 || b > oy + PX + 20) return; l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); }); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  const bd = t.layers.boundary; if (bd) for (let i = 0; i < bd.length; i++) { const f = bd.feature(i), p = f.properties; if (p.maritime || p.admin_level > (z < 5 ? 2 : z < 9 ? 4 : 6)) continue; draw(f, p.admin_level === 2 ? 2.6 : p.admin_level === 4 ? 1.7 : 1.1, p.admin_level === 2 ? 'rgba(255,236,205,.95)' : p.admin_level === 4 ? 'rgba(255,226,176,.75)' : 'rgba(191,230,255,.6)'); }
  const ro = t.layers.transportation; if (ro && z >= 6) { const l = []; for (let i = 0; i < ro.length; i++) { const f = ro.feature(i), r = ROAD[f.properties.class]; if (r && z >= r[2]) l.push([r, f]); } l.sort((a, b) => a[0][0] - b[0][0]); g.globalAlpha = z > 15 ? .5 : .75; for (const [r, f] of l) draw(f, r[0] * clamp(near ** .35, .5, 1.7), r[1]); g.globalAlpha = 1; }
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
    const spot = p => { const [b, c] = unmerc(X + p[0] / 4096, Y + p[1] / 4096, 14); return C.Cartesian3.fromDegrees(c, b, (a ? Math.max(0, sampleH(a, clamp(p[0] / 4096, 0, 1), clamp(p[1] / 4096, 0, 1))) : 0) + off + 1); };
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
const winA = new C.Cartesian2(), winB = new C.Cartesian2(), winC = new C.Cartesian2(); let signsShown = false;
scene.postRender.addEventListener(() => {
  const W = scene.canvas.clientWidth, H = scene.canvas.clientHeight, f = Math.min(devicePixelRatio, 2), show = (L.streets || L.sights) && where.km < 9 && !googleOn() && signs.size; if (!show && !signsShown) return; signsShown = !!show;
  if (signBoard.width !== Math.round(W * f) || signBoard.height !== Math.round(H * f)) { signBoard.width = Math.round(W * f); signBoard.height = Math.round(H * f); } pen.setTransform(f, 0, 0, f, 0, 0); pen.clearRect(0, 0, W, H); if (!show) return;
  const eye = camera.positionWC, dir = camera.directionWC, far = (where.km * 2600 + 350) ** 2, least = where.km < 1.7 ? 0 : where.km < 4 ? 1.8 : 2.6, seen = [], P = C.SceneTransforms.worldToWindowCoordinates; pen.font = SIGN; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.lineJoin = 'round'; pen.lineWidth = 3.6; pen.strokeStyle = 'rgba(16,10,18,.88)';
  for (const l of signs.values()) for (const s of l) { if (s.mark ? !L.sights || where.km > 3 : !L.streets || s.r < least) continue; const x = s.c.x - eye.x, y = s.c.y - eye.y, z = s.c.z - eye.z, d = x * x + y * y + z * z; if (d > far || x * dir.x + y * dir.y + z * dir.z < 0) { s.on = false; continue; } const p = P(scene, s.c, winC); if (!p || p.x < 0 || p.y < 0 || p.x > W || p.y > H) { s.on = false; continue; }
    let w = widths.get(s.n); if (!w) widths.set(s.n, w = pen.measureText(s.n).width + 8); let r = s.mark ? 0 : null; if (!s.mark) for (const e of s.ends) { const a = P(scene, e[0], winA), b = P(scene, e[1], winB); if (a && b && Math.hypot(b.x - a.x, b.y - a.y) >= w) { r = Math.atan2(b.y - a.y, b.x - a.x); break; } } if (r === null) { s.on = false; continue; }
    if (r > Math.PI / 2) r -= Math.PI; else if (r < -Math.PI / 2) r += Math.PI; seen.push([s, p.x, p.y, r, w, s.r + (s.on ? 5 : 0) - Math.sqrt(d / far)]); }
  seen.sort((a, b) => b[5] - a[5]); const boxes = [], last = new Map(); let n = 0;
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
          const base = (a ? Math.max(0, sampleH(a, o[0].x / 4096, o[0].y / 4096)) : 0) + off, k = .9 + ((i * 7919) % 17) / 100; if (h >= 15 && PYRAMIDS.length) { const q = o.map(v => unmerc(X + v.x / 4096, Y + v.y / 4096, 14)), z = PYRAMIDS.some(b => q[0][0] > b[0] && q[0][1] > b[1] && q[0][0] < b[2] && q[0][1] < b[3]); if (z) { pyr.push(pyramid(q, base - 4, base + h, new C.Color(.74, .62, .44, 1))); continue; } } inst.push(new C.GeometryInstance({ geometry: new C.PolygonGeometry({ polygonHierarchy: new C.PolygonHierarchy(ring(o), poly.slice(1).filter(r => r.length > 3).map(r => new C.PolygonHierarchy(ring(r)))), height: base + m - (m ? 0 : 3), extrudedHeight: base + h, vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT }), attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(new C.Color(.6 * k, .55 * k, .5 * k, 1)) } })); } } }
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
  const w = look(); pickScans(w); pickSigns(w); const h = camera.positionCartographic, up = h.height - Math.max(0, globe.getHeight(h) || 0); if (!L.buildings || googleOn() || up > 7000 || w.km > 14) { if (up > 20000) for (const [k, p] of built) { if (p && p !== 'busy') scene.primitives.remove(p); built.delete(k); } return; }
  const want = new Map(), add = (lat, lng, R) => { const [x, y] = merc(lat, lng, 14); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) want.set(`${(x | 0) + i}/${(y | 0) + j}`, [(x | 0) + i, (y | 0) + j, Math.hypot(i, j)]); }; add(w.lat, w.lng, 1); add(h.latitude / RAD, h.longitude / RAD, 0);
  for (const [k, p] of built) if (!want.has(k) && built.size > 16 && p !== 'busy') { if (p) scene.primitives.remove(p); built.delete(k); }
  let n = [...built.values()].filter(v => v === 'busy').length; for (const [k, [x, y]] of [...want].sort((a, b) => a[1][2] - b[1][2])) if (!built.has(k) && n++ < 2) addBuildings(k, x, y);
}
const dropBuildings = () => { for (const p of built.values()) if (p && p !== 'busy') scene.primitives.remove(p); built.clear(); };

/* ---------- 7 which sources are on ---------- */
let google = null, gBusy = false, setupId = 0; const googleOn = () => !!(key && !safe && L.google && google);
async function sources() {
  const me = ++setupId, il = viewer.imageryLayers, ion = key && !safe; il.removeAll(); for (const s of scans) s.on = false; dropBuildings(); $('safe').setAttribute('aria-pressed', safe); $('mode').textContent = safe ? 'Free-to-use pictures only. Leave the credits at the bottom showing in your video.' : 'Sharpest pictures. For looking and learning, not for videos.';
  viewer.terrainProvider = freeGround;
  let photo = null; if (ion) try { photo = [await C.IonImageryProvider.fromAssetId(2)]; } catch (e) { say('Cesium did not accept the key, or its photo is not available. Showing the free photos.'); console.warn(e); }
  if (me !== setupId) return; for (const p of photo || [sentinel(), usgs()]) { const l = il.addImageryProvider(p); l.show = L.photo; if (!photo && p.url?.includes('eox')) { l.brightness = .82; l.contrast = 1.08; l.saturation = .8; worldPhoto = l; tint(where.km); } } layerS = il.addImageryProvider(streets); layerS.show = L.streets;
  if (ion) try { const t = await C.createWorldTerrainAsync({ requestVertexNormals: true }); if (me === setupId) { viewer.terrainProvider = t; dropBuildings(); signs.clear(); } } catch (e) { console.warn(e); }
  await showGoogle(); redraw();
}
let layerS, worldPhoto; const tint = km => { if (!worldPhoto) return; const f = clamp(.6 + (km - 60) / 1200, .6, 1); worldPhoto.saturation = .8 - .2 * f; worldPhoto.hue = -.13 * f; worldPhoto.brightness = .82 - .06 * f; }; // the world photo turns yellow-green over deserts
async function showGoogle() {
  const on = !!(key && !safe && L.google); if (on && !google && !gBusy) { gBusy = true; try { google = scene.primitives.add(await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true }, { showCreditsOnScreen: true })); } catch (e) { say('Google 3D is not available with this key.'); console.warn(e); L.google = false; } gBusy = false; }
  if (google) google.show = googleOn(); globe.show = !googleOn(); for (const p of built.values()) if (p && p !== 'busy') p.show = L.buildings && !googleOn(); marks(); redraw();
}
function setLayers(o) {
  for (const k in o) if (k in L) L[k] = !!o[k]; if (L.google && (!key || safe) && 'google' in o) { if (!key) { L.google = false; say('Google 3D needs your free Cesium key. Paste it under Settings.'); } else { safe = false; store.set('safe', '0'); sources(); } }
  for (let i = 0; i < viewer.imageryLayers.length; i++) { const l = viewer.imageryLayers.get(i); l.show = l === layerS ? L.streets : L.photo; } showGoogle(); marks(); redraw();
}
function marks() { for (const b of document.querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', L[b.dataset.k]); if (names) names.show = L.places; }

/* ---------- 8 moving ---------- */
let orbit = null, touring = 0, awake = 0; const wake = ms => { awake = Math.max(awake, performance.now() + ms); redraw(); };
async function fly({ lat, lng, km = 3, tilt, turn, secs }) {
  stopOrbit(); km = clamp(km, .06, 22000); tilt = clamp(tilt ?? (km > 3000 ? 0 : km > 300 ? 25 : 50), 0, 85); const h = km < 500 ? await heightAt(lat, lng) : 0, hd = turn ?? 0;
  return new Promise(done => camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(lng, lat, h), 1), { offset: new C.HeadingPitchRange(hd * RAD, (tilt - 90) * RAD, km * 1000), duration: secs ?? undefined, complete: () => { wake(1500); done(); }, cancel: done }));
}
function startOrbit() { const w = look(), c = C.Cartesian3.fromDegrees(w.lng, w.lat, globe.getHeight(C.Cartographic.fromDegrees(w.lng, w.lat)) || 0); orbit = { c, h: camera.heading, p: Math.min(camera.pitch, -.12), r: w.km * 1000 }; $('orbit').setAttribute('aria-pressed', true); wake(1e9); }
function stopOrbit() { if (!orbit) return; orbit = null; camera.lookAtTransform(C.Matrix4.IDENTITY); $('orbit').setAttribute('aria-pressed', false); awake = performance.now() + 500; }
let lastT = performance.now(); scene.preRender.addEventListener(() => { const t = performance.now(), d = Math.min(.1, (t - lastT) / 1000); lastT = t; if (orbit) { orbit.h += d * .1; camera.lookAt(orbit.c, new C.HeadingPitchRange(orbit.h, orbit.p, orbit.r)); } });
setInterval(() => { if (performance.now() < awake) return; pickBuildings(); tell(); }, 600); (function beat() { if (performance.now() < awake) redraw(); requestAnimationFrame(beat); })(); setInterval(() => { if (orbit) pickBuildings(); }, 900);
globe.tileLoadProgressEvent.addEventListener(n => { $('busy').hidden = n < 3; });
const zoomBy = f => { const w = look(); stopOrbit(); const h = camera.positionCartographic.height; if (f < 1) camera.zoomIn(w.km * 1000 * (1 - f)); else camera.zoomOut(Math.min(w.km * 1000 * (f - 1), 2.5e7 - h)); redraw(); };

/* ---------- 9 places, numbers and cards ---------- */
const D = {}; let names;
const ALIAS = { usa: 'united states', us: 'united states', america: 'united states', uk: 'united kingdom', england: 'united kingdom', pyramids: 'giza', nile: 'egypt', everest: 'mount everest', karnak: 'luxor', sphinx: 'giza', 'great pyramid': 'giza', 'step pyramid': 'saqqara', tutankhamun: 'valley of the kings', 'king tut': 'valley of the kings', 'angkor wat': 'angkor', 'rapa nui': 'easter island', nemrut: 'mount nemrut', 'temple of isis': 'philae', 'temple of hathor': 'dendera', oracle: 'delphi', acropolis: 'athens', colosseum: 'rome', 'eiffel tower': 'paris' };
const SPOTS = { giza: [29.9773, 31.1325, 1.7, 62, 40, 'The pyramids of Giza'], luxor: [25.7188, 32.6573, 1.4, 60, 20, 'Karnak, Luxor'], stonehenge: [51.1789, -1.8262, .5, 55, 0, 'Stonehenge'], 'gobekli tepe': [37.2231, 38.9225, .7, 50, 0, 'Göbekli Tepe'], teotihuacan: [19.6925, -98.8438, 1.8, 60, 15, 'Teotihuacan'], 'machu picchu': [-13.1631, -72.545, 1.3, 62, 330, 'Machu Picchu'], angkor: [13.4125, 103.867, 1.8, 55, 90, 'Angkor Wat'], 'grand canyon': [36.09, -112.11, 14, 68, 0, 'Grand Canyon'], paris: [48.8584, 2.2945, 1.6, 62, 130, 'Paris'], rome: [41.8902, 12.4922, 1.2, 60, 300, 'Rome'], 'new york': [40.7484, -73.9857, 2.6, 65, 30, 'New York'], jerusalem: [31.778, 35.2354, 1.2, 60, 0, 'Jerusalem'], athens: [37.9715, 23.7257, 1, 62, 30, 'Athens'] };
const CITIES = ['paris', 'rome', 'new york', 'jerusalem', 'athens', 'grand canyon']; // the rest of the list is ancient sites
Object.assign(SPOTS, { "abu simbel": [22.3372, 31.6258, 0.7, 58, 310, "Abu Simbel"], "valley of the kings": [25.7402, 32.6014, 1.6, 60, 0, "Valley of the Kings"], dendera: [26.142, 32.6702, 0.8, 55, 0, "Dendera, temple of Hathor"], abydos: [26.1848, 31.919, 0.8, 55, 0, "Abydos, temple of Seti"], edfu: [24.9778, 32.8734, 0.6, 55, 0, "Edfu, temple of Horus"], philae: [24.025, 32.8845, 0.7, 55, 0, "Philae, temple of Isis"], saqqara: [29.8713, 31.2165, 1.2, 60, 0, "Saqqara, the step pyramid"], petra: [30.3285, 35.4444, 1.8, 62, 0, "Petra"], delphi: [38.4824, 22.501, 0.9, 62, 0, "Delphi"], eleusis: [38.0411, 23.5385, 0.6, 55, 0, "Eleusis"], knossos: [35.298, 25.1631, 0.6, 55, 0, "Knossos"], ephesus: [37.9395, 27.341, 1.2, 60, 120, "Ephesus"], "mount nemrut": [37.9807, 38.7408, 1.6, 66, 0, "Mount Nemrut"], derinkuyu: [38.3735, 34.7351, 0.7, 50, 0, "Derinkuyu, the underground city"], baalbek: [34.0069, 36.2039, 0.7, 55, 0, "Baalbek"], babylon: [32.5363, 44.4209, 1.8, 55, 0, "Babylon"], ur: [30.9627, 46.1031, 0.8, 55, 0, "Ur, the great ziggurat"], persepolis: [29.9352, 52.8916, 0.9, 60, 60, "Persepolis"], pompeii: [40.7497, 14.4869, 1.5, 60, 340, "Pompeii"], ggantija: [36.0472, 14.269, 0.5, 50, 0, "Ġgantija temples, Malta"], newgrange: [53.6947, -6.4755, 0.6, 58, 330, "Newgrange"], avebury: [51.4286, -1.8543, 1, 52, 0, "Avebury stone circle"], "chichen itza": [20.6843, -88.5678, 1, 58, 0, "Chichén Itzá"], tikal: [17.2221, -89.6237, 1.2, 60, 0, "Tikal"], palenque: [17.484, -92.0463, 0.9, 60, 180, "Palenque"], tiwanaku: [-16.5546, -68.6735, 1.2, 55, 0, "Tiwanaku"], sacsayhuaman: [-13.5098, -71.9817, 1, 60, 180, "Sacsayhuamán"], "easter island": [-27.1258, -109.2769, 1.5, 62, 0, "Easter Island, Ahu Tongariki"], cahokia: [38.6605, -90.0621, 1.2, 58, 0, "Cahokia Mounds"], "serpent mound": [39.0253, -83.4303, 0.5, 45, 0, "Serpent Mound"], borobudur: [-7.6079, 110.2038, 0.9, 58, 0, "Borobudur"], "mohenjo daro": [27.3294, 68.1386, 1.2, 55, 0, "Mohenjo-daro"], lalibela: [12.0319, 39.0411, 0.7, 55, 0, "Lalibela"], "great zimbabwe": [-20.2674, 30.9338, 1, 55, 0, "Great Zimbabwe"] });
const STATES = {}; let usIdx = null;
async function loadPlaces() {
  const [c, n, ci, cams, st, pk] = await Promise.all([json('countries.json'), json('nations.json'), json('cities.json'), json('cams.json'), json('us-states.json'), json('peaks.json')]); scans = await json('scans.json').catch(() => []); const EASY = { 'Russian Federation': 'Russia', 'Dem. Rep. Korea': 'North Korea', 'Republic of Korea': 'South Korea', 'Lao PDR': 'Laos' };
  Object.assign(D, { countries: c.map(a => ({ ...a, name: EASY[a.name] || a.name })), nat: n, cities: ci, cams, peaks: pk }); for (const s of st) STATES[s[0]] = s;
  names = scene.primitives.add(new C.LabelCollection({ scene })); const put = (t, lat, lng, size, near, far, col = '#fff') => names.add({ position: C.Cartesian3.fromDegrees(lng, lat, 0), text: t, font: `${size}px "Alegreya Sans",sans-serif`, fillColor: C.Color.fromCssColorString(col), outlineColor: C.Color.fromCssColorString('#100a12'), outlineWidth: 4, style: C.LabelStyle.FILL_AND_OUTLINE, scale: .5, distanceDisplayCondition: new C.DistanceDisplayCondition(near, far), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: 5e6, horizontalOrigin: C.HorizontalOrigin.CENTER, id: t });
  for (const a of D.countries) if (a.pop > 2e6 || a.area > 2e5) put(a.name, a.lat, a.lng, 36, 1.4e6, clamp((a.span || 3) * 1.1e6, 4e6, 2.2e7), '#ffe2b0'); D.cities.forEach((a, i) => put(a.name, a.lat, a.lng, a.cap ? 34 : 30, 6e3, a.cap ? 4.5e6 : clamp(5.5e6 - i * 9e3, 6e5, 4.5e6))); marks(); redraw();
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
  const s = Object.entries(STATES).find(([, a]) => plain(a[1]) === n); if (s && n !== 'georgia') return { lat: s[1][3], lng: s[1][4], km: s[1][5], name: s[1][1] };
  const big = !st && hit(D.cities.filter(a => a.now), a => a.name); if (big && big.now[10] > 1.5e6) return { lat: big.lat, lng: big.lng, km: 9, name: big.name, city: big };
  const all = us.filter(a => a.k === nn && (!st || a.st === st[0])), p = all.find(a => a.st === '48' && !st) || all[0], land = parts[1] && plain(parts[1]), abroad = st ? null : (await loadTowns().catch(() => [])).reduce((m, t) => t[0] === nn && (!land || t[6] === land || t[7] === land) && t[4] > (m?.[4] || 0) ? t : m, null);
  if (abroad && (land || !p || abroad[4] > 1e5 && abroad[4] > 3 * p.pop)) return { lat: abroad[2], lng: abroad[3], km: clamp(Math.sqrt(abroad[4]) / 25, 1.8, 12), name: abroad[1], note: `${short(abroad[4])} people`, small: abroad[5] + '. GeoNames.' }; if ((p && !land || p && st) && !p.county && !p.mid) { p.mid = true; Object.assign(p, await downtown(p).catch(() => ({}))); }
  if (p && !land || p && st) return { lat: p.dLat ?? p.lat, lng: p.dLng ?? p.lng, km: p.county ? 70 : clamp(Math.sqrt(p.pop) / 25, 2.5, 25), name: p.name, us: p };
  if (big) return { lat: big.lat, lng: big.lng, km: 9, name: big.name, city: big }; const any = !st && !land && hit(D.cities, a => a.name); if (any) return { lat: any.lat, lng: any.lng, km: 9, name: any.name, note: any.pop ? short(any.pop) + ' people' : any.country || '', small: any.pop ? any.country : '' }; const pk = hit(D.peaks, a => a.name); if (pk) return { lat: pk.lat, lng: pk.lng, km: 14, tilt: 68, name: pk.name, note: num(pk.elev) + ' m high' };
  if (key) try { const g = new C.IonGeocoderService({ scene }), r = await g.geocode(q, C.GeocodeType.SEARCH); if (r[0]) { const d = r[0].destination, w = d instanceof C.Rectangle, c = w ? C.Rectangle.center(d) : C.Cartographic.fromCartesian(d); return { lat: c.latitude / RAD, lng: c.longitude / RAD, km: w ? clamp(Math.max(C.Rectangle.computeHeight(d), .6 * C.Rectangle.computeWidth(d)) * 6371 * 1.5, .35, 9000) : .6, name: r[0].displayName }; } } catch (e) { console.warn(e); }
  return null;
}
const MORE = [['earn', 'Income per person', v => '$' + num(v)], ['life', 'Life expectancy', v => v.toFixed(1) + ' years'], ['children', 'Children per woman', v => v.toFixed(1)], ['kids', 'Under age 15', v => Math.round(v) + '%'], ['cities', 'Live in cities and towns', v => Math.round(v) + '%'], ['poorest', 'Live on under $3 a day', v => (v < 10 ? v.toFixed(1) : Math.round(v)) + '%'], ['online', 'Use the internet', v => Math.round(v) + '%'], ['forest', 'Land that is forest', v => Math.round(v) + '%']];
function cardFor(t, big, note, extra = []) { const c = $('card'), x = el('button', '', 'Close'); x.id = 'close'; x.onclick = () => { c.hidden = true; }; c.replaceChildren(x, el('h2', '', t)); if (big) c.append(el('div', 'big', big)); if (note) c.append(el('p', 'note', note)); c.append(...extra); c.hidden = false; c.scrollTop = 0; }
function show(f) {
  if (f.country) { const c = f.country, o = D.nat[c.name] || {}, w = D.nat.World, fx = el('div', 'facts'); for (const [k, t, s] of MORE) if (o[k]) { const d = el('div'); d.append(el('b', '', s(o[k][0])), t, el('em', '', 'World ' + s(w[k][0]))); fx.append(d); } cardFor(c.name, c.pop && short(c.pop), c.pop ? `people in ${c.year}, about ${num(c.pop / c.area)} per square km` : '', [fx, el('p', 'note', 'World Bank, newest year for each.')]); }
  else if (f.us) cardFor(f.us.name, short(f.us.pop), `people in 2025, ${STATES[f.us.st]?.[1] || ''}. US Census Bureau.`); else if (f.city) cardFor(f.name, short(f.city.now[10]), 'people within 40 km of the center in 2025. European Commission GHS-POP estimate.'); else if (f.note) cardFor(f.name, f.note, f.small || '');
}
let flagged; function flag(f) { // names the place you searched for, right on the map
  if (!names) return; if (flagged) names.remove(flagged); flagged = null; if (f.country || f.km > 1500) return; flagged = names.add({ position: C.Cartesian3.fromDegrees(f.lng, f.lat, 0), text: f.name, font: '700 38px "Alegreya Sans",sans-serif', fillColor: C.Color.WHITE, outlineColor: C.Color.fromCssColorString('#8a2a14'), outlineWidth: 8, style: C.LabelStyle.FILL_AND_OUTLINE, scale: .5, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: 5e6, horizontalOrigin: C.HorizontalOrigin.CENTER, pixelOffset: new C.Cartesian2(0, -14) }); nameReach = 0; redraw();
}
function showCam(i) { const a = D.cams[i]; if (!a) return; fly({ lat: a[1], lng: a[2], km: 3 }); const l = el('a', 'watch', 'Watch on the owner\'s site'); l.href = a[4]; l.target = '_blank'; l.rel = 'noopener'; cardFor(a[0], null, `${a[3]}. ${a[5]}`, [l]); }

/* ---------- 10 commands, also from the address bar and from Claude ---------- */
let sayT; function say(t, s = 7) { $('say').textContent = t; $('say').hidden = !t; clearTimeout(sayT); if (t) sayT = setTimeout(() => { $('say').hidden = true; }, s * 1000); }
async function run(c) {
  if (typeof c === 'string') c = { go: c }; const me = c.inTour ? touring : ++touring; if (c.steps) { for (const s of c.steps) { if (me !== touring) return 'stopped'; await run({ ...s, inTour: 1 }); await new Promise(r => setTimeout(r, (s.wait ?? 5) * 1000)); } return 'tour done'; }
  if (c.safe !== undefined && !!c.safe !== safe) { if (!c.safe && !key) say('The sharper pictures need your free Cesium key. Paste it under Settings.'); else { safe = !!c.safe; store.set('safe', safe ? '1' : '0'); await sources(); } }
  if (c.layers) setLayers(c.layers); if (c.clean !== undefined) { document.body.classList.toggle('clean', !!c.clean); $('clean').textContent = c.clean ? 'Show panels' : 'Hide panels'; } if (c.hide) $('card').hidden = true; if (c.say) say(c.say, c.sayFor); let f = null;
  if (c.go) { const slow = setTimeout(() => say(`Looking for ${c.go}`), 400); f = await find(c.go).finally(() => { clearTimeout(slow); if ($('say').textContent.startsWith('Looking for ')) say(''); }); if (f) flag(f); if (!f) { say(`I could not find "${c.go}".`); return 'not found'; } if (c.show !== false) show(f); } if (c.lat != null || f) await fly({ ...f, ...Object.fromEntries(['lat', 'lng', 'km', 'tilt', 'turn', 'secs'].filter(k => Number.isFinite(c[k])).map(k => [k, c[k]])) }); else if (c.km || c.tilt != null || c.turn != null) { const w = look(); await fly({ lat: w.lat, lng: w.lng, km: c.km ?? w.km, tilt: c.tilt ?? camera.pitch / RAD + 90, turn: c.turn ?? camera.heading / RAD, secs: c.secs }); }
  if (c.orbit === true) startOrbit(); else if (c.orbit === false) stopOrbit(); return state();
}
const state = () => ({ ...Object.fromEntries(Object.entries(look()).map(([k, v]) => [k, +v.toFixed(5)])), tilt: Math.round(camera.pitch / RAD + 90), turn: Math.round(camera.heading / RAD), safe, key: !!key, layers: { ...L }, loading: globe.tilesLoaded ? 0 : 1, buildings: [...built.values()].filter(v => v && v !== 'busy').length });
window.worldmap = { run, state };
// names may draw over the ground only as far as you can really see, so distant countries don't show through it
let nameReach = 0; function reach(km) { const d = km < 250 ? 3e4 : Math.min(5e6, 2 ** Math.ceil(Math.log2(km * 2500))); if (d === nameReach || !names?.length) return; nameReach = d; for (let i = 0; i < names.length; i++) names.get(i).disableDepthTestDistance = d; }
let told = ''; function tell() { reach(where.km); tint(where.km); const w = where, s = `#${w.lat.toFixed(5)},${w.lng.toFixed(5)},${w.km.toFixed(w.km < 10 ? 2 : 0)},${Math.round(camera.pitch / RAD + 90)},${Math.round(camera.heading / RAD)}`; $('scale').textContent = w.km < 1 ? `${num(w.km * 1000)} m away` : `${w.km < 10 ? w.km.toFixed(1) : num(w.km)} km away`; if (s !== told) { told = s; history.replaceState(null, '', s); } }

/* ---------- 11 buttons ---------- */
for (const k in NAMES) { const b = el('button', '', NAMES[k]); b.type = 'button'; b.dataset.k = k; b.onclick = () => setLayers({ [k]: !L[k] }); $('layers').append(b); } marks();
$('ask').onsubmit = e => { e.preventDefault(); const q = $('q').value.trim(); if (q) run({ go: q }); $('q').blur(); if (innerWidth < 760) $('side').classList.add('shut'); };
$('safe').onclick = () => run({ safe: !safe }); $('in').onclick = () => zoomBy(.5); $('out').onclick = () => zoomBy(2); $('orbit').onclick = () => orbit ? stopOrbit() : startOrbit(); $('clean').onclick = () => { const on = document.body.classList.toggle('clean'); $('clean').textContent = on ? 'Show panels' : 'Hide panels'; };
$('tilt').onclick = () => { const w = look(), t = camera.pitch / RAD + 90; fly({ ...w, tilt: t < 20 ? 45 : t < 55 ? 68 : 0, turn: camera.heading / RAD, secs: 1.2 }); }; $('north').onclick = () => { const w = look(); fly({ ...w, tilt: camera.pitch / RAD + 90, turn: 0, secs: 1 }); };
$('more').onclick = () => { const s = $('side').classList.toggle('shut'); $('more').setAttribute('aria-expanded', !s); }; $('cams').onchange = e => { if (e.target.value !== '') showCam(+e.target.value); e.target.value = ''; };
{ const a = el('optgroup'), b = el('optgroup'); a.label = 'Ancient sites'; b.label = 'Cities and nature'; for (const [k, s] of Object.entries(SPOTS).sort((x, y) => x[1][5].localeCompare(y[1][5]))) (CITIES.includes(k) ? b : a).append(new Option(s[5], k)); $('spots').append(a, b); } $('spots').onchange = e => { if (e.target.value) run({ go: e.target.value }); e.target.value = ''; };
const keyed = () => { $('keystate').textContent = key ? 'Your Cesium key is saved in this browser only.' : 'Optional. A free Cesium key adds sharper photos worldwide and Google 3D cities.'; $('forget').hidden = !key; }; keyed();
$('keyform').onsubmit = e => { e.preventDefault(); const v = $('key').value.trim(); if (!v) return; key = v; store.set('ion', v); $('key').value = ''; C.Ion.defaultAccessToken = v; safe = false; store.set('safe', '0'); keyed(); sources(); }; $('forget').onclick = () => { key = ''; store.set('ion', null); C.Ion.defaultAccessToken = ''; safe = true; L.google = false; if (google) { scene.primitives.remove(google); google = null; } keyed(); sources(); };
new C.ScreenSpaceEventHandler(scene.canvas).setInputAction(() => stopOrbit(), C.ScreenSpaceEventType.LEFT_DOWN); scene.canvas.addEventListener('wheel', stopOrbit, { passive: true }); scene.canvas.addEventListener('pointerdown', () => { touring++; });
addEventListener('hashchange', () => { if (location.hash !== told) fromHash(); });
function fromHash() { const a = decodeURIComponent(location.hash.slice(1)); if (!a) return false; const v = a.split(',').map(Number); if (v.length >= 2 && v.every(Number.isFinite)) { fly({ lat: v[0], lng: v[1], km: v[2] || 3, tilt: v[3] ?? 50, turn: v[4] || 0, secs: 0 }); return true; } run({ go: a }); return true; }

camera.setView({ destination: C.Cartesian3.fromDegrees(10, 20, 1.9e7) });
(async () => { const hash = location.hash; await Promise.all([document.fonts.load('600 12px "Alegreya Sans"').catch(() => 0), sources().catch(e => { console.error(e); say('Some map pictures did not load. Check your connection.'); })]); $('load').remove(); await loadPlaces().catch(e => { console.error(e); say('Place names did not load.'); }); if (hash) { location.hash = hash; fromHash(); } window.worldmap.ready = true; })();
