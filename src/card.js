import {
  addHours,
  HOUR,
  two,
  de,
  dayStart,
  hourStart,
  readNow,
  flows,
  sunAt,
  glow,
  fromEnergy,
  fromWeather,
  fromRadiation,
  openMeteoUrl,
  plausible,
  dayTotal,
  hourly,
  fromHistory,
  profile,
  today,
  readPrice,
  euros,
  smallerReserve,
  batteryText,
  readReserve,
  readDevices,
  recommend,
  deviceText,
  headline,
  compare,
  bars,
  scale,
} from './logic.js';

const VERSION = '0.1.7';
const DESIGN_W = 1280;
const DESIGN_H = 1024;
const MINUTE = 60000;
const FORECAST_EVERY = 30 * MINUTE;
const FORECAST_OLD = 6 * HOUR; // danach lieber keine Prognose als eine alte
const TODAY_EVERY = 5 * MINUTE;
const PROFILE_EVERY = 6 * HOUR;
const RESERVE_EVERY = HOUR;
const RESERVE_DAYS = 90;
const RETRY = 2 * MINUTE;
const CALM = 10 * MINUTE; // Mittel über den Überschuss, damit „Jetzt“ nicht bei jeder Wolke kippt

const P = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  dishwasher: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 8h16M8 5.500h.01M11 5.500h.01M8 17a4 4 0 0 1 8 0z"/>',
  washer: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13.500" r="4.500"/><path d="M7 6h.01M10 6h.01M8 14c1.500-1.200 2.500 1.200 4 0s2.500 1.200 4 0"/>',
  dryer: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13.500" r="4.500"/><path d="M7 6h.01M10 6h.01M10.500 15.500c-1-1.300 1-2.700 0-4M13.500 15.500c-1-1.300 1-2.700 0-4"/>',
  go: '<path d="m9 5 7 7-7 7"/>',
};
const ic = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>`;
const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
:host{display:block;position:relative;overflow:hidden;box-sizing:border-box;font-family:Inter,Roboto,system-ui,sans-serif;background:var(--bg);
  --bg:#F2F4F6;--card:#FFFFFF;--inner:#EEF1F4;--line:#D9DFE5;--text:#16202A;--muted:#55626E;--border:#B5C0CA;--accent:#F2B544;--good:#1E9E7A;--grid:#8593A0;--arrow:#FFF176}
:host([data-theme="dark"]){--bg:#0F1418;--card:#182028;--inner:#1F2933;--line:#26313B;--text:#E8EEF2;--muted:#9AA8B4;--border:#33414D;--good:#5FD4B1;--grid:#7D8B98}
*{box-sizing:border-box;margin:0}
.stage{position:absolute;left:0;top:0;width:${DESIGN_W}px;height:${DESIGN_H}px;transform-origin:0 0;padding:16px;display:grid;gap:12px;
  grid-template-columns:804px 432px;grid-template-rows:96px 496px 376px;background:var(--bg);color:var(--text);font-size:15px;line-height:1.35;font-variant-numeric:tabular-nums}
.c{background:var(--card);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
svg{font-family:inherit;display:block}
svg.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;border:0;background:none;padding:0;text-align:left;min-width:0;min-height:0}
button:focus-visible{outline:3px solid var(--text);outline-offset:2px}

.head{grid-column:1/3;flex-direction:row;align-items:center;gap:18px;padding:14px 22px}
.head .ico{width:52px;height:52px;border-radius:12px;background:var(--inner);display:grid;place-items:center;flex:none}
.head .ico svg{width:30px;height:30px}
.head .t{flex:1;min-width:0;line-height:1.3}
.head .t b{font-size:26px;font-weight:700;display:block}
.head .t span{font-size:15px;font-weight:600;display:block;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.more{height:46px;padding:0 10px 0 16px;border:1px solid var(--border);border-radius:10px;font-size:15px;font-weight:600;display:flex;align-items:center;gap:6px;flex:none;margin-right:12px}
.head .clock{text-align:right;flex:none;line-height:1.3}
.head .clock b{font-size:34px;font-weight:700;display:block;line-height:1}
.head .clock span{font-size:13px;color:var(--muted)}

h3{font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--muted);margin-bottom:12px;display:flex;flex:none}
h3 span{margin-left:auto;letter-spacing:0;text-transform:none;font-weight:600;font-size:13px}
h3 i{width:11px;height:11px;border-radius:3px;display:inline-block;margin:0 6px 0 16px}
.flow{position:relative;width:764px;height:436px}
.flow img,.flow svg{position:absolute;left:0;top:0}
.flow img{width:488px;height:436px}
.dev{flex:1;min-height:0;border-radius:10px;background:var(--inner);padding:0 18px;display:flex;align-items:center;gap:16px;margin-bottom:10px}
.dev:last-child{margin-bottom:0}
.dev svg.i{width:32px;height:32px}
.dev .n{font-size:18px;font-weight:700}.dev .s{font-size:14px;color:var(--muted);margin-top:2px}
.dev .w{margin-left:auto;text-align:right;font-size:28px;font-weight:700;line-height:1.1;white-space:nowrap}
.dev .w small{display:block;font-size:13px;font-weight:600;color:var(--muted);margin-top:2px}
.dev.now{background:var(--good);color:#0F1418}.dev.now .s,.dev.now .w small{color:inherit}
.dev.none .w{font-size:20px;color:var(--muted)}
.cmp{display:grid;grid-template-columns:64px 1fr 74px;gap:12px;align-items:center;font-weight:600}
.cmp i{height:26px;min-width:2px;border-radius:0 4px 4px 0;background:var(--accent);display:block}.cmp b{text-align:right}
.msg{font-size:24px;font-weight:700;margin-top:22px;line-height:1.25}.msg+div{color:var(--muted);margin-top:4px}
.so{margin:auto 0 10px;border-top:1px solid var(--line);padding-top:16px}
.stats{display:grid;grid-template-columns:repeat(3,1fr)}
.stats b{font-size:24px;display:block;line-height:1.15}.stats span{font-size:13px;color:var(--muted)}
.stats em{display:block;font-style:normal;font-size:15px;font-weight:600;margin-top:6px;white-space:nowrap}
.res{display:flex;justify-content:space-between;gap:10px;margin-top:10px;font-size:13px;color:var(--muted);white-space:nowrap}.res b{color:var(--text)}
#move{position:absolute;left:0;top:0;pointer-events:none;will-change:transform}
.go{fill:var(--arrow);stroke:var(--arrow);stroke-width:1.5;stroke-linejoin:round;paint-order:stroke;offset-path:var(--path);offset-rotate:auto;offset-distance:var(--at);animation:go var(--time) steps(var(--steps)) calc(var(--now,0s) + var(--wait)) infinite}
@keyframes go{0%{offset-distance:0%;opacity:0}12%{opacity:1}88%{opacity:1}100%{offset-distance:100%;opacity:0}}
.still .go{animation:none}
@media (prefers-reduced-motion:reduce){.go{animation:none}}
.empty{flex:1;display:grid;place-items:center;align-content:center;gap:8px;text-align:center;color:var(--muted);padding:12px 60px;font-size:16px}
.empty b{color:var(--text);font-size:20px}
`;

// ---------- Fluss ----------

const T = (x, y, t, size, weight = 700, fill = 'var(--text)', anchor = 'start') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(t)}</text>`;
const KW = (x, y, v, size) => (v === null ? T(x, y, '–', size) : `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="var(--text)">${de(Math.abs(v))}<tspan font-size="${size * 0.45}" font-weight="600" dx="6">kW</tspan></text>`);
/**
 * Pfeile, die auf einer Bahn wandern: mehr Leistung = schneller. Ohne Bewegung stehen sie gleichmäßig verteilt.
 * Vier feste Geschwindigkeiten, damit kleine Schwankungen die Bewegung nicht ändern.
 */
function arrows(d, length, val, { slim, gap = 58, pace = 1 }) {
  const speed = pace * (val < 0.5 ? 26 : val < 1.5 ? 38 : val < 4 ? 54 : 74); // Pixel je Sekunde
  const n = Math.max(1, Math.round(length / gap));
  const time = length / speed;
  // Ein Schritt je 1,3 Pixel reicht dem Auge und schont schwache Panels
  let s = `<g style="--path:path('${d}');--time:${time.toFixed(2)}s;--steps:${Math.ceil(length / 1.3)}">`;
  for (let i = 0; i < n; i += 1) s += `<path class="go" d="${slim ? 'M-4.5-6H-1L5 0-1 6H-4.5L1 0Z' : 'M-6-8H-1.5L6 0-1.5 8H-6L1 0Z'}" style="--at:${(((i + 0.5) / n) * 100).toFixed(1)}%;--wait:${((-i / n) * time).toFixed(2)}s"/>`;
  return `${s}</g>`;
}
const poly = (pts) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`;
const PIC_W = 488;
const PIC_H = 436;
const BX = 560;
const BW = 204;
const BH = 118;
const GAP = 41;
const boxTop = (i) => i * (BH + GAP);
const boxMid = (i) => boxTop(i) + BH / 2;

/** Gezeichnetes Haus für Installationen ohne eigenes Bild; liefert Zeichnung und Module im Maßstab des Bilds. */
function drawnHouse(roof, night) {
  const yaw = 0.62;
  const el = 0.62;
  const at = (x, y, z) => {
    const a = x * Math.cos(yaw) - y * Math.sin(yaw);
    const b = x * Math.sin(yaw) + y * Math.cos(yaw);
    return [228 + a * 25.5, 290 + b * Math.sin(el) * 25.5 - z * Math.cos(el) * 25.5];
  };
  // Grundriss 10 × 8, First entlang x; Vorderseite y = 4, Giebel rechts x = 5
  const L = 5;
  const D = 4;
  const H = 5;
  const R = 7;
  const o = 0.45; // Dachüberstand
  const face = (d, f) => `<path d="${d}" fill="${f}"/>`;
  const wall = night ? ['#3B4650', '#2E3841'] : ['#FFFFFF', '#DDE3E8'];
  const edge = 'stroke="var(--border)" stroke-width="1.5" stroke-linejoin="round"';
  let s = `<ellipse cx="238" cy="352" rx="190" ry="62" fill="var(--inner)"/>`;
  s += `<path d="${poly([at(-L, D, 0), at(L, D, 0), at(L, D, H), at(-L, D, H)])}" fill="${wall[0]}" ${edge}/>`;
  s += `<path d="${poly([at(L, D, 0), at(L, -D, 0), at(L, -D, H), at(L, 0, R), at(L, D, H)])}" fill="${wall[1]}" ${edge}/>`;
  const glass = night ? '#F7CF73' : '#9DB0BF';
  for (const z of [0.9, 3.1]) for (const x of [-3.9, -1.2, 1.7]) s += face(poly([at(x, D, z), at(x + 1.7, D, z), at(x + 1.7, D, z + 1.3), at(x, D, z + 1.3)]), glass);
  for (const [y, z, h] of [[2.4, 0.9, 1.3], [-0.9, 0, 2.2], [2.4, 3.1, 1.3], [-0.9, 3.1, 1.3]]) s += face(poly([at(L, y, z), at(L, y - 1.5, z), at(L, y - 1.5, z + h), at(L, y, z + h)]), glass);
  const k = (R - H) / D;
  const down = H - k * o;
  const side = (g) => [at(-L - o, 0, R), at(L + o, 0, R), at(L + o, g * (D + o), down), at(-L - o, g * (D + o), down)];
  s += `<path d="${poly(side(-1))}" fill="${night ? '#27313A' : '#7A8894'}"/><path d="${poly(side(1))}" fill="${night ? '#1E272E' : '#687682'}"/>`;
  const panels = [];
  const put = (g, f) => {
    for (let r = 0; r < 2; r += 1) for (let c = 0; c < 6; c += 1) {
      const x = -4.6 + c * 1.55;
      const y = 0.45 + r * 1.85;
      panels.push({ face: f, p: [[x, y], [x + 1.42, y], [x + 1.42, y + 1.7], [x, y + 1.7]].map(([a, b]) => at(a, g * b, R - k * b + 0.05)) });
    }
  };
  if (roof.length > 1) put(-1, 1);
  if (roof.length) put(1, 0);
  for (const m of panels) s += face(poly(m.p), night ? '#10171D' : '#1D2A36');
  return { svg: s, panels };
}

function glowLayer(panels, light) {
  let halo = '';
  let core = '';
  for (const m of panels) {
    const h = light[m.face] || 0;
    if (h < 0.03) continue;
    const d = poly(m.p);
    halo += `<path d="${d}" fill="var(--accent)" opacity="${(h * 0.55).toFixed(2)}"/>`;
    core += `<path d="${d}" fill="#FFC94D" opacity="${(h * 0.96).toFixed(2)}"/>`;
  }
  return halo ? `<filter id="gl" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter><g filter="url(#gl)">${halo}</g>${core}` : '';
}

/** Bänder: Breite nach Leistung, Farbe nach Herkunft (Gelb eigener Strom, Grau aus dem Netz). */
function ribbons(f) {
  const v = [f.pvBat, f.pvHouse, f.pvGrid];
  const k = Math.min(10, 120 / Math.max(1, v[0] + v[1] + v[2]));
  const wide = (x) => (x ? Math.max(5, x * k) : 0);
  const w = v.map(wide);
  const space = 3;
  let y = boxMid(0) - w[0] / 2 + 18;
  const yt = w.map((q) => {
    const m = y + q / 2;
    if (q) y += q + space;
    return m;
  });
  const xHouse = 538 - w[1] / 2;
  const x = [0, xHouse, w[1] ? xHouse - w[1] / 2 - space - w[2] / 2 : 538 - w[2] / 2];
  const r = 20;
  const end = BX + 4;
  let band = '';
  let marks = '';
  w.forEach((q, i) => {
    if (!q) return;
    const d = (from) => (i
      ? `M${from} ${yt[i]}H${x[i] - r - q / 2}Q${x[i]} ${yt[i]} ${x[i]} ${yt[i] + r + q / 2}V${boxMid(i) - r}Q${x[i]} ${boxMid(i)} ${x[i] + r} ${boxMid(i)}H${end}`
      : `M${from} ${yt[0]}H${BX - 50}C${BX - 28} ${yt[0]} ${BX - 34} ${boxMid(0)} ${BX - 10} ${boxMid(0)}H${end}`);
    band += `<path d="${d(290)}" fill="none" stroke="var(--accent)" stroke-width="${q}"/>`;
    marks += arrows(d(404), end - 404 + (i ? boxMid(i) - yt[i] - 25 : 6), f[['pvBat', 'pvHouse', 'pvGrid'][i]], { slim: q <= 14 });
  });
  let s = band ? `<defs><linearGradient id="lg" gradientUnits="userSpaceOnUse" x1="375" x2="408" y1="0" y2="0"><stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="mk" maskUnits="userSpaceOnUse" x="0" y="0" width="764" height="436"><rect width="764" height="436" fill="url(#lg)"/></mask></defs><g mask="url(#mk)">${band}</g>` : '';
  const mid = BX + BW / 2;
  const link = (top, val, color, up) => {
    const q = Math.min(120, Math.max(5, val * 10));
    marks += arrows(up ? `M${mid} ${top + GAP - 3}V${top + 3}` : `M${mid} ${top + 3}V${top + GAP - 3}`, GAP - 6, val, { slim: q <= 14, gap: 18, pace: 0.5 });
    return `<path d="M${mid} ${top - 4}V${top + GAP + 4}" stroke="${color}" stroke-width="${q}"/>`;
  };
  if (f.batHouse) s += link(boxTop(0) + BH, f.batHouse, 'var(--accent)', false);
  if (f.gridHouse) s += link(boxTop(1) + BH, f.gridHouse, 'var(--grid)', true);
  return { bands: s, marks };
}

function boxes(n, batSub, reserve) {
  let s = '';
  for (const i of [0, 1, 2]) s += `<rect x="${BX}" y="${boxTop(i)}" width="${BW}" height="${BH}" rx="10" fill="var(--inner)"/>`;
  if (n.soc !== null) {
    const h = (BH * n.soc) / 100;
    s += `<clipPath id="bx"><rect x="${BX}" y="0" width="${BW}" height="${BH}" rx="10"/></clipPath><rect x="${BX}" y="${BH - h}" width="${BW}" height="${h}" clip-path="url(#bx)" fill="var(--accent)" opacity=".36"/>`;
    if (reserve) s += `<path d="M${BX} ${BH - (BH * reserve) / 100}h${BW}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="4 4" opacity=".45" clip-path="url(#bx)"/>`;
  }
  const name = (i, t) => T(BX + 18, boxTop(i) + 28, t, 15, 600, 'var(--muted)');
  const quiet = n.bat === null ? '' : n.soc !== null && n.soc >= 99.5 ? 'voll geladen' : reserve && n.soc !== null && n.soc <= reserve + 1.5 ? 'Notstromreserve' : 'ruht';
  const does = n.bat !== null && Math.abs(n.bat) >= 0.05 ? `${n.bat > 0 ? 'lädt' : 'entlädt'} ${de(Math.abs(n.bat))} kW` : quiet;
  s += name(0, 'Speicher') + T(BX + 17, 65, n.soc === null ? '–' : `${Math.round(n.soc)} %`, 38) + T(BX + 18, batSub ? 88 : 98, does, 16) + (batSub ? T(BX + 18, 107, batSub, 14, 600) : '');
  s += name(1, 'Haus') + KW(BX + 17, boxTop(1) + 72, n.house, 42) + T(BX + 18, boxTop(1) + 98, n.house === null ? '' : 'verbraucht', 16);
  const grid = n.grid === null ? '' : Math.abs(n.grid) < 0.05 ? 'nichts gekauft' : n.grid < 0 ? 'wird eingespeist' : 'wird gekauft';
  s += name(2, 'Netz') + KW(BX + 17, boxTop(2) + 72, n.grid, 42) + T(BX + 18, boxTop(2) + 98, grid, 16);
  return s;
}

// ---------- Prognose ----------

function chart(rows, items, now, isToday) {
  const X0 = 122;
  const W = 642;
  const cw = W / rows.length;
  const { top, lines } = scale(Math.max(2, ...rows.map((r) => r.v)) * 1.02);
  const t0 = rows[0].t;
  const t1 = rows.at(-1).t + HOUR;
  const x = (t) => X0 + ((Math.min(t1, Math.max(t0, t)) - t0) / HOUR) * cw;
  const y = (v) => 200 - (v / top) * 176;
  let s = '';
  for (const g of lines) s += `<path d="M${X0} ${y(g)}H${X0 + W}" stroke="var(--line)"/>${T(X0 - 10, y(g) + 4, `${String(g).replace('.', ',')} kW`, 12, 600, 'var(--muted)', 'end')}`;
  for (const r of rows) {
    if (r.v < 0.02) continue;
    const bx = x(r.t) + 4;
    const bw = cw - 8;
    const o = r.past ? 0.35 : 1;
    s += `<rect x="${bx}" y="${y(r.need)}" width="${bw}" height="${200 - y(r.need)}" fill="var(--grid)" opacity="${o}"/>`;
    const a = y(r.v);
    const b = y(r.need) - 2;
    if (b - a > 1) {
      const q = Math.min(4, b - a);
      s += `<path d="M${bx} ${b}V${a + q}q0-${q} ${q}-${q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${b}Z" fill="var(--accent)" opacity="${o}"/>`;
    }
  }
  s += `<path d="M${X0} 200H${X0 + W}" stroke="var(--border)"/>`;
  for (const r of rows) s += T(x(r.t) + cw / 2, 218, r.hour, 13, 600, 'var(--muted)', 'middle');
  items.forEach((d, i) => {
    const Y = 234 + i * 25;
    s += T(0, Y + 13, d.name, 14, 600) + `<rect x="${X0}" y="${Y}" width="${W}" height="17" rx="5" fill="var(--inner)"/>`;
    if (d.first) s += `<rect x="${x(d.first)}" y="${Y}" width="${Math.max(4, x(d.last + d.hours * HOUR) - x(d.first))}" height="17" rx="5" fill="var(--good)"/>`;
    else s += T(X0 + 10, Y + 13, d.state === 'running' ? 'läuft gerade' : 'kein Fenster', 12, 600, 'var(--muted)');
  });
  if (isToday && now > t0 && now < t1) {
    const left = x(now) - X0 > 60;
    s += `<path d="M${x(now)} 14V${226 + items.length * 25}" stroke="var(--text)" stroke-width="2"/>${T(x(now) + (left ? -7 : 7), 20, 'jetzt', 13, 700, 'var(--text)', left ? 'end' : 'start')}`;
  }
  return `<svg width="764" height="306" viewBox="0 0 764 306" role="img" aria-label="Sonnenstrom je Stunde und gute Zeiten zum Einschalten">${s}</svg>`;
}

const list = (v) => (v === undefined || v === null ? [] : [].concat(v));

class HaEnergyCard extends HTMLElement {
  setConfig(config) {
    const c = { theme: 'light', title: 'Energie', forecast: 'auto', ...(config || {}) };
    const fail = (m) => { throw new Error(`ha-energy-card: ${m}`); };
    const e = c.energy;
    if (!e || typeof e !== 'object' || !e.solar || !e.house) fail('Unter "energy" fehlen "solar" und "house" (sensor.…)');
    if (!['auto', 'energy', 'open-meteo', 'weather'].includes(c.forecast)) fail('"forecast" ist auto, energy, open-meteo oder weather');
    this._roof = list(c.roof).map((r) => ({ azimuth: Number(r.azimuth), tilt: Number(r.tilt ?? 30), kwp: Number(r.kwp ?? 1) }));
    if (this._roof.some((r) => ![r.azimuth, r.tilt, r.kwp].every(Number.isFinite))) fail('"roof" braucht je Dachseite azimuth, tilt und kwp als Zahlen');
    this._smaller = list(c.reserve_compare).map(Number);
    if (this._smaller.length > 2 || !this._smaller.every((v) => v >= 0 && v < 100)) fail('"reserve_compare": ein oder zwei Werte in % von 0 bis 99');
    if (this._smaller.length && !(c.reserve && Number(c.capacity) && e.soc && (e.grid || (e.grid_import && e.grid_export)))) fail('"reserve_compare" braucht "reserve", "capacity", "energy.soc" und die Netz-Sensoren');
    this._since = c.reserve_since ? new Date(`${String(c.reserve_since).slice(0, 10)}T00:00:00`).getTime() : 0;
    if (Number.isNaN(this._since)) fail('"reserve_since" ist ein Datum wie "2026-01-31"');
    this._reserveRows = null;
    this._hours = null;
    const pic = c.picture || {};
    this._panels = list(pic.panels).map((m) => {
      const [az, ...p] = list(m).map(Number);
      const face = this._roof.findIndex((r) => r.azimuth === az);
      if (p.length !== 8 || !p.every(Number.isFinite) || face < 0) fail('"picture.panels": je Modul [azimuth, x1, y1, … x4, y4] mit einem azimuth aus "roof"');
      return { face, p: [0, 2, 4, 6].map((i) => [p[i] * PIC_W, p[i + 1] * PIC_H]) };
    });
    this._config = c;
    this._pics = this._pics || {};
    this._samples = [];
    this._seen = null;
    this._parts = {};
    this._loads = {};
    this._queue();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (this.isConnected && !this._root) this._build();
    const en = this._config.energy;
    const ids = ['solar', 'soc', 'battery', 'house', 'grid', 'grid_import', 'grid_export'].map((k) => en[k]).concat(list(en.external), Object.values(en.today || {}), ['reserve', 'price', 'feed_in'].map((k) => this._config[k]));
    const seen = [!!(hass && hass.themes && hass.themes.darkMode), ...ids.map((id) => hass && hass.states && hass.states[id])];
    if (!this._seen || seen.some((s, i) => s !== this._seen[i])) {
      this._seen = seen;
      this._queue();
    }
    this._load();
  }

  getCardSize() {
    return 12;
  }

  _now() {
    return new Date();
  }

  connectedCallback() {
    if (this._config && !this._root) this._build();
    clearInterval(this._tick);
    this._tick = setInterval(() => this._onTick(), 1000);
    if (this._root && !this._ro) this._watch();
    this._queue();
  }

  disconnectedCallback() {
    clearInterval(this._tick);
    if (this._ro) this._ro.disconnect();
    this._ro = null;
  }

  _watch() {
    if (typeof ResizeObserver === 'undefined') return;
    this._ro = new ResizeObserver(() => this._fit());
    this._ro.observe(this);
  }

  _build() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.style.height = String(this._config.height || 'calc(100vh - var(--header-height, 56px))');
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="stage" id="stage" lang="de">
<header class="c head" id="head"></header>
<section class="c"><h3>Jetzt</h3><div class="flow"><img id="pic" alt="" hidden><svg id="flow" width="764" height="436" viewBox="0 0 764 436"></svg><svg id="move" class="${this._config.animation === false ? 'still' : ''}" width="764" height="436" viewBox="0 0 764 436"></svg></div></section>
<section class="c" id="devices"></section>
<section class="c" id="chart" style="padding-bottom:12px"></section>
<section class="c" id="days"></section></div>`;
    this._root = this.shadowRoot;
    this._stage = this._root.getElementById('stage');
    this._root.addEventListener('click', (ev) => ev.composedPath().some((n) => n.id === 'more') && this._navigate());
    this._parts = {};
    this._watch();
    this._fit();
    this._queue();
  }

  _navigate() {
    history.pushState(null, '', this._config.navigation_path);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
  }

  /** Die Entwurfsfläche 1280 × 1024 als Ganzes auf die verfügbare Größe skalieren und mittig setzen. */
  _fit() {
    const w = this.clientWidth;
    const h = this.clientHeight;
    if (!w || !h || !this._stage) return;
    const k = Math.min(w / DESIGN_W, h / DESIGN_H);
    this._stage.style.transform = `translate(${Math.max(0, (w - DESIGN_W * k) / 2)}px, ${Math.max(0, (h - DESIGN_H * k) / 2)}px) scale(${k})`;
  }

  _queue() {
    if (this._raf || !this._root) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      try {
        this._render();
      } catch (e) {
        console.error('ha-energy-card:', e);
      }
    });
  }

  _onTick() {
    if (!this._root) return;
    this._load();
    const minute = Math.floor(this._now().getTime() / MINUTE);
    if (minute !== this._minute) {
      this._minute = minute;
      for (const [src, state] of Object.entries(this._pics)) if (state === 'fehlt') this._tryPicture(src);
      this._queue();
    }
  }

  /** Bild im Hintergrund laden; was fehlt, wird jede Minute noch einmal versucht (z. B. nach einem Neustart). */
  _tryPicture(src) {
    const img = new Image();
    const done = (state) => {
      if (this._pics[src] === state) return;
      this._pics[src] = state;
      this._queue();
    };
    img.onload = () => done('da');
    img.onerror = () => done('fehlt');
    img.src = src;
  }

  // ---------- Daten holen ----------

  _load() {
    if (!this._root || !this.isConnected || document.hidden || !this._hass || typeof this._hass.callWS !== 'function') return;
    this._every('forecast', FORECAST_EVERY, () => this._loadForecast());
    this._every('today', TODAY_EVERY, () => this._loadToday());
    this._every('use', PROFILE_EVERY, () => this._loadUse());
    if (this._smaller.length) this._every('reserve', RESERVE_EVERY, () => this._loadReserve());
  }

  /** Eine Abfrage regelmäßig ausführen; nach einem Fehler früher noch einmal. */
  _every(name, every, run) {
    const now = this._now().getTime();
    const l = (this._loads[name] = this._loads[name] || { next: 0 });
    if (l.busy || now < l.next) return;
    l.busy = true;
    const loads = this._loads;
    run().then(() => { l.next = now + every; }, (e) => {
      l.next = now + RETRY;
      console.warn(`ha-energy-card: Abfrage „${name}“ fehlgeschlagen`, e);
    }).then(() => {
      l.busy = false;
      l.done = true;
      if (loads === this._loads) this._queue();
    });
  }

  _place() {
    const h = (this._hass && this._hass.config) || {};
    return [Number(this._config.latitude ?? h.latitude ?? NaN), Number(this._config.longitude ?? h.longitude ?? NaN)];
  }

  async _loadForecast() {
    const c = this._config;
    const now = this._now().getTime();
    let map = null;
    let error = null;
    let odd = false;
    if (['auto', 'energy'].includes(c.forecast)) {
      try {
        map = fromEnergy(await this._hass.callWS({ type: 'energy/solar_forecast' }));
        odd = !!map && !plausible(map, this._roof, ...this._place(), now);
      } catch (e) {
        error = e;
      }
    }
    if (odd) console.warn('ha-energy-card: Die Solarprognose aus dem Energie-Dashboard ist viel zu niedrig. Stimmt dort die Leistung in Watt?');
    // Reihenfolge: Energie-Dashboard, Strahlung von Open-Meteo, Bewölkung der Wetter-Entität
    const other = [['open-meteo', () => this._fromOpenMeteo(now)], ['weather', () => this._fromWeather(now)]];
    let from = 'energy';
    if (!map || odd) {
      for (const [name, get] of other) {
        if (c.forecast !== 'auto' && c.forecast !== name) continue;
        try {
          const found = await get();
          if (found) {
            map = found;
            from = name;
            break;
          }
        } catch (e) {
          error = e;
          console.warn(`ha-energy-card: Prognose aus „${name}“ fehlgeschlagen`, e);
        }
      }
    }
    if (!map) throw error || new Error('keine Prognose');
    this._forecast = { map, from, at: now };
  }

  async _fromOpenMeteo(now) {
    const [lat, lon] = this._place();
    if (!this._roof.length || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(openMeteoUrl(lat, lon), { signal: ctrl.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return fromRadiation(await r.json(), this._roof, lat, lon, now);
    } finally {
      clearTimeout(timer);
    }
  }

  async _fromWeather(now) {
    const id = this._config.weather;
    if (!id) return null;
    const res = await this._hass.callWS({ type: 'call_service', domain: 'weather', service: 'get_forecasts', service_data: { type: 'hourly' }, target: { entity_id: id }, return_response: true });
    const one = res && res.response && res.response[id];
    return fromWeather(one && one.forecast, this._roof, ...this._place(), now);
  }

  _stats(ids, period, start) {
    return this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: new Date(start).toISOString(), statistic_ids: ids, period, types: ['mean'], units: { power: 'kW' } });
  }

  /** Verlauf statt Statistik: für Sensoren, die Home Assistant nicht in die Statistik aufnimmt. */
  async _history(ids, from, to) {
    const res = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(from).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true });
    const unit = (id) => ({ W: 0.001, kW: 1, MW: 1000 }[((this._hass.states[id] || {}).attributes || {}).unit_of_measurement] ?? 0.001);
    return (id, change = (v) => Math.abs(v)) => fromHistory(list(res[id]).map((r) => ({ lu: r.lu, s: Number.isFinite(parseFloat(r.s)) ? change(Number(r.s)) : '' })), unit(id), from, to);
  }

  async _loadToday() {
    const en = this._config.energy;
    const start = dayStart(this._now());
    // Ein gemeinsamer Netzsensor zählt nach Vorzeichen: plus Bezug, minus Einspeisung
    const side = (sign) => (v) => Math.max(0, en.invert_grid ? -sign * v : sign * v);
    const parts = Object.entries({
      roof: [en.solar],
      house: [en.house],
      grid: en.grid ? [en.grid, side(1)] : [en.grid_import],
      feed: en.grid ? [en.grid, side(-1)] : [en.grid_export],
    }).filter(([, [id]]) => id);
    const extern = list(en.external);
    extern.forEach((id, i) => parts.push([`external${i}`, [id]]));
    const sum = (h) => { h.solar = addHours(h.roof, ...extern.map((_, i) => h[`external${i}`])); return h; };
    const ids = [...new Set(parts.map(([, [id]]) => id))];
    const res = await this._stats(ids, '5minute', start);
    if ([en.solar, en.house, ...extern].every((id) => list(res[id]).length)) {
      const next = { day: start };
      for (const [key, [id, change]] of parts) next[key] = hourly(change ? list(res[id]).map((r) => ({ ...r, mean: change(r.mean) })) : res[id]);
      this._hours = sum(next);
      return;
    }
    // Nur ab der zuletzt angefangenen Stunde nachladen, die vollen Stunden stehen schon fest
    const old = this._hours && this._hours.day === start && this._hours.at ? this._hours : null;
    const from = old ? hourStart(old.at) : start;
    const now = this._now().getTime();
    const read = await this._history(ids, from, now);
    const next = { day: start, at: now };
    for (const [key, [id, change]] of parts) next[key] = new Map([...(old ? old[key] : [])].filter(([h]) => h < from).concat([...read(id, change)]));
    if (!next.roof.size && !next.house.size) throw new Error('kein Verlauf für heute');
    this._hours = sum(next);
  }

  async _loadUse() {
    const id = this._config.energy.house;
    const res = await this._stats([id], 'hour', dayStart(this._now(), -7));
    let rows = list(res[id]);
    if (!rows.length) {
      const from = dayStart(this._now(), -2);
      const to = hourStart(this._now().getTime());
      rows = [...(await this._history([id], from, to))(id)].map(([start, mean]) => ({ start, mean }));
      if (!rows.length) throw new Error('kein Verlauf zum Verbrauch');
    }
    this._use = profile(rows);
  }

  /** Stundenwerte für den Vergleich mit einer kleineren Reserve; nur aus der Statistik, der Verlauf reicht nicht weit genug zurück. */
  async _loadReserve() {
    const en = this._config.energy;
    const ids = [...new Set([en.soc, en.grid || en.grid_import, en.grid || en.grid_export])];
    const res = await this._stats(ids, 'hour', Math.max(this._since, dayStart(this._now(), -RESERVE_DAYS)));
    const at = (id) => new Map(list(res[id]).filter((r) => Number.isFinite(r.mean)).map((r) => [new Date(r.start).getTime(), r.mean]));
    const [soc, buy, sell] = [en.soc, en.grid || en.grid_import, en.grid || en.grid_export].map(at);
    const sign = en.invert_grid ? -1 : 1;
    this._reserveRows = [...buy].filter(([t]) => soc.has(t) && sell.has(t)).sort((a, b) => a[0] - b[0]).map(([t, v]) => ({
      t,
      soc: soc.get(t),
      grid: en.grid ? Math.max(0, sign * v) : Math.abs(v),
      feed: en.grid ? Math.max(0, -sign * v) : Math.abs(sell.get(t)),
    }));
  }

  /** Zeile unter „Heute bisher“: Ersparnis mit kleinerer Notstromreserve. */
  _reserveLine(price, feedIn) {
    if (!this._smaller.length || !this._loads.reserve || !this._loads.reserve.done) return '';
    const rows = this._reserveRows || [];
    const c = this._config;
    const line = (a, b) => `<div class="res"><span>${a}</span><b>${b}</b></div>`;
    if (!rows.length) return line('Kleinere Reserve', 'noch keine Statistik');
    const d = new Date(rows[0].t);
    const label = `Kleinere Reserve seit ${d.getDate()}.${d.getMonth() + 1}.`;
    if (rows.length < 24) return line(label, 'zählt mit');
    const reserve = readReserve(c.reserve, (this._hass || {}).states);
    const max = Number(c.charge_max) || Infinity;
    return line(label, this._smaller.filter((to) => to < reserve).map((to) => {
      const r = smallerReserve(rows, { reserve, to, capacity: Number(c.capacity), max });
      const eur = price === null ? null : (r.used * price - r.back * (feedIn || 0)) / 100;
      return `${to} %: ${eur === null ? `${de(r.used, 1)} kWh` : `${eur < 0 ? '−' : '+'}${de(Math.abs(eur), Math.abs(eur) < 100 ? 2 : 0)} €`}`;
    }).join('&ensp;'));
  }

  // ---------- Zeichnen ----------

  /** Überschuss der letzten Minuten im Mittel. */
  _surplus(n, now) {
    if (n.pv !== null && n.house !== null) this._samples.push([now, n.pv - n.house]);
    this._samples = this._samples.filter((s) => now - s[0] < CALM);
    return this._samples.length ? this._samples.reduce((a, s) => a + s[1], 0) / this._samples.length : null;
  }

  _put(id, html) {
    if (this._parts[id] === html) return false;
    this._parts[id] = html;
    this._root.getElementById(id).innerHTML = html;
    return true;
  }

  _render() {
    const c = this._config;
    const hass = this._hass || {};
    const states = hass.states || {};
    const d = this._now();
    const now = d.getTime();
    const dark = c.theme === 'dark' || (c.theme === 'auto' && !!(hass.themes && hass.themes.darkMode));
    this.dataset.theme = dark ? 'dark' : 'light';

    const n = readNow(c.energy, states);
    const [lat, lon] = this._place();
    const sun = Number.isFinite(lat) && Number.isFinite(lon) ? sunAt(now, lat, lon) : null;
    const use = this._use || profile([]);
    const map = this._forecast && now - this._forecast.at < FORECAST_OLD ? this._forecast.map : null;
    const hours = this._hours && this._hours.day === dayStart(now) ? this._hours : {};
    const devices = readDevices(c.devices, hass, now);
    const rec = recommend(devices, map, use, now, this._surplus(n, now));

    const en = c.energy;
    const missing = [['Dach', n.pv], ['Speicher', en.soc || en.battery ? (en.soc ? n.soc : 0) ?? null : 0], ['Haus', n.house], ['Netz', en.grid || en.grid_import || en.grid_export ? n.grid : 0]].filter((m) => m[1] === null).map((m) => m[0]);
    const waiting = !this._loads.forecast || !this._loads.forecast.done;
    const line = !rec && !missing.length && waiting ? 'Prognose wird geladen' : headline(rec, missing);
    this._put('head', `<div class="ico">${ic('bolt')}</div><div class="t"><b>${esc(c.title)}</b><span>${esc(line)}</span></div>${c.navigation_path ? `<button class="more" id="more">Verlauf${ic('go')}</button>` : ''}
<div class="clock"><b>${two(d.getHours())}:${two(d.getMinutes())}</b><span>${esc(d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }))}</span></div>`);

    const reserve = readReserve(c.reserve, states);
    this._drawFlow(n, sun, reserve, batteryText(n, { reserve, capacity: Number(c.capacity) || 0, charge_max: Number(c.charge_max) || 0, map, use, now }));
    this._drawPlan(rec, map, use, hours, devices, now, waiting);
  }

  _drawFlow(n, sun, reserve, batSub) {
    const pic = this._config.picture || {};
    const light = n.pv > 0.05;
    const night = sun ? sun.el < -2 && !light : !light;
    const src = (night && pic.night) || pic.day || '';
    const img = this._root.getElementById('pic');
    if (src && !this._pics[src]) {
      this._pics[src] = 'lädt';
      this._tryPicture(src);
    }
    const photo = src && this._pics[src] !== 'fehlt';
    if (photo && this._pics[src] === 'da' && img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.hidden = !photo || !img.getAttribute('src');
    const house = photo ? { svg: '', panels: this._panels } : drawnHouse(this._roof, night);
    const shine = sun ? glow(sun, this._roof, n.pv) : this._roof.map(() => (light ? 0.8 : 0));
    const flow = ribbons(flows(n));
    let s = house.svg + glowLayer(house.panels, shine) + flow.bands + boxes(n, batSub, reserve);
    if (src && !photo) s += T(0, 430, `Bild fehlt: ${src}`, 13, 600, 'var(--muted)');
    s += T(0, 18, 'Dach', 17, 600, 'var(--muted)');
    s += n.pv !== null && !light && (night || (sun && sun.el <= 0)) ? T(0, 52, 'keine', 28) + T(0, 84, 'Sonne', 28) : KW(-2, 70, n.pv, 54);
    this._put('flow', s);
    // Eigene Ebene, damit die Bewegung nicht jedes Mal Haus und Leuchten neu zeichnet
    if (this._put('move', flow.marks)) this._root.getElementById('move').style.setProperty('--now', `${(-performance.now() / 1000).toFixed(2)}s`);
  }

  _drawPlan(rec, map, use, hours, devices, now, waiting) {
    const names = { washer: 'Wäsche', dishwasher: 'Spülmaschine', dryer: 'Wäsche' };
    const rows = rec ? rec.items.map((x) => [x, deviceText(x, rec.day, names)]) : devices.map((x) => [{ ...x, state: x.running ? 'running' : 'none' }, x.running ? deviceText({ ...x, state: 'running' }, 0, names) : { why: 'noch keine Prognose', big: '–', small: '' }]);
    this._put('devices', `<h3>Wann einschalten</h3>${rows.length ? rows.map(([x, t]) => `<div class="dev ${x.state}">${ic(x.key)}<div><div class="n">${esc(x.name)}</div><div class="s">${esc(t.why)}</div></div><div class="w">${esc(t.big)}<small>${esc(t.small)}</small></div></div>`).join('') : '<div class="empty">Keine Geräte ausgewählt.</div>'}`);

    // Heute = bis jetzt gemessen, ab jetzt Prognose
    const d1 = dayStart(now, 1);
    const h = hourStart(now);
    const left = map ? (dayTotal(map, h + HOUR, d1) || 0) + (map.get(h) || 0) * (1 - (now - h) / HOUR) : null;
    const sofar = today(this._config.energy.today, (this._hass || {}).states, hours);
    const a = left === null ? null : left + (sofar.produced ?? dayTotal(map, dayStart(now), h) ?? 0);
    const b = map ? dayTotal(map, d1, dayStart(now, 2)) : null;
    const day = rec ? rec.day || (left < 0.3 ? 1 : 0) : 0;

    const legend = (color, t) => `<i style="background:var(--${color})"></i>${t}`;
    this._put('chart', map
      ? `<h3>Sonne ${day ? 'morgen' : 'heute'}${{ 'open-meteo': ', nach Open-Meteo', weather: ', aus dem Wetter geschätzt' }[this._forecast.from] || ''}<span>${legend('grid', 'braucht das Haus')}${legend('accent', 'übrig')}${legend('good', 'gute Zeit')}</span></h3>${chart(bars(map, use, day, now, hours.solar), rec ? rec.items : [], now, !day)}`
      : `<h3>Sonne heute</h3><div class="empty">${waiting ? 'Prognose wird geladen …' : '<b>Keine Sonnenprognose</b>In Home Assistant Forecast.Solar einrichten und im Energie-Dashboard der Solaranlage zuordnen, oder in der Karte „roof“ angeben.'}</div>`);

    const max = Math.max(10, a || 0, b || 0);
    const bar = (name, v) => `<span>${name}</span><i style="${v === null ? 'visibility:hidden' : `width:${((v / max) * 100).toFixed(1)}%`}"></i><b>${v === null ? '–' : `${Math.round(v)} kWh`}</b>`;
    const [big, small] = compare(rec, a, b);
    const { price, feed_in: feedIn } = this._config;
    const states = (this._hass || {}).states;
    const eur = euros(sofar, readPrice(price, states), readPrice(feedIn, states));
    const stat = (v, unit, t, digits, euro, what) => `<div><b>${v === null ? '–' : `${de(v, digits)} ${unit}`}</b><span>${t}</span>${euro === null ? '' : `<em>${de(euro, 2)} € ${what}</em>`}</div>`;
    this._put('days', `<h3>Heute und morgen<span>${left > 0.5 ? `heute noch ${Math.round(left)} kWh` : ''}</span></h3><div class="cmp">${bar('Heute', a)}${bar('Morgen', b)}</div>
<div class="msg">${esc(big)}</div><div>${esc(small)}</div>
<h3 class="so">Heute bisher${this._loads.today && this._loads.today.done && !hours.day ? '<span>noch keine Werte</span>' : ''}</h3><div class="stats">${stat(sofar.share, '%', 'eigener Strom', 0, eur.saved, 'gespart')}${stat(sofar.produced, 'kWh', 'erzeugt', 1, eur.earned, 'verdient')}${stat(sofar.bought, 'kWh', 'aus dem Netz', 1, eur.paid, 'bezahlt')}</div>${this._reserveLine(readPrice(price, states), readPrice(feedIn, states))}`);
  }

  static getStubConfig(hass) {
    const s = (hass && hass.states) || {};
    const pick = (re, fallback) => Object.keys(s).find((id) => re.test(id)) || fallback;
    return {
      theme: 'auto',
      energy: {
        solar: pick(/^sensor\..*solar_power$/, 'sensor.solar_power'),
        soc: pick(/^sensor\..*battery_state_of_charge$/, 'sensor.battery_state_of_charge'),
        battery: pick(/^sensor\..*battery_power$/, 'sensor.battery_power'),
        house: pick(/^sensor\..*(power_consumption_house|house_consumption|home_power)$/, 'sensor.house_power'),
        grid_import: pick(/^sensor\..*grid_import_power$/, 'sensor.grid_import_power'),
        grid_export: pick(/^sensor\..*grid_export_power$/, 'sensor.grid_export_power'),
      },
    };
  }
}

if (!customElements.get('ha-energy-card')) {
  customElements.define('ha-energy-card', HaEnergyCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'ha-energy-card',
    name: 'ha-energy-card',
    description: 'Sonnenstrom, Speicher, Haus und Netz auf einen Blick, dazu wann sich Spülmaschine, Waschmaschine und Trockner lohnen.',
  });
  console.info(`%c ha-energy-card ${VERSION} `, 'background:#1E9E7A;color:#fff;border-radius:3px');
}
