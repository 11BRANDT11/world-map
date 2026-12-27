// Small helpers shared by every part of the map.
export const C = window.Cesium, $ = id => document.getElementById(id), RAD = Math.PI / 180, KM = 6371;
export const el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; };
export const num = v => Math.round(v).toLocaleString('en-US'), short = v => v >= 1e9 ? (v / 1e9).toFixed(2) + ' billion' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' million' : num(v);
export const rough = n => short(n < 1000 ? n : n < 1e4 ? Math.round(n / 100) * 100 : n < 1e6 ? Math.round(n / 1000) * 1000 : n);
export const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const get = f => fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r; }), json = f => get(f).then(r => r.json());
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, wait = ms => new Promise(r => setTimeout(r, ms));
export const phone = Math.min(screen.width, screen.height) < 760;
// load something once; a failed load can be tried again
export const once = f => { let p = null; return () => p ||= f().catch(e => { p = null; throw e; }); };
export async function pixels(f) {
  const b = await createImageBitmap(await (await get(f)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return { w: b.width, h: b.height, d: x.getImageData(0, 0, b.width, b.height).data };
}
export const at = (p, lat, lng, ch = 0) => p.d[(Math.min(p.h - 1, Math.max(0, Math.floor((90 - lat) / 180 * p.h))) * p.w + ((Math.floor((lng + 180) / 360 * p.w) % p.w) + p.w) % p.w) * 4 + ch];
