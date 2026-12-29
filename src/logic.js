// Reine Logik ohne DOM: Messwerte, Sonnenstand, Prognose, Speicher, Empfehlungen.

export const HOUR = 3600000;
export const SLOT = HOUR / 2; // Raster für Empfehlungen
const IDLE = 0.05; // kW, darunter gilt etwas als aus
const RAD = Math.PI / 180;

export const two = (n) => String(n).padStart(2, '0');
export const de = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
export const hourStart = (t) => new Date(t).setMinutes(0, 0, 0);
export const dayStart = (t, add = 0) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime();
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- Messwerte ----------

/** Zahl einer Entität oder null, wenn sie fehlt oder keinen Wert hat. */
export function number(states, id) {
  const s = id && states && states[id];
  if (!s || s.state === '' || s.state === null) return null;
  const v = Number(s.state);
  return Number.isFinite(v) ? v : null;
}

const POWER = { W: 0.001, kW: 1, MW: 1000 };
/** Leistung in kW; ohne Einheit gilt Watt. */
export function kw(states, id) {
  const v = number(states, id);
  if (v === null) return null;
  return v * (POWER[(states[id].attributes || {}).unit_of_measurement] ?? 0.001);
}

/**
 * Aktuelle Werte in kW: pv, house, bat (plus lädt, minus entlädt), grid (plus Bezug, minus Einspeisung), soc in %.
 */
export function readNow(en, states) {
  let bat = kw(states, en.battery);
  if (bat !== null && en.invert_battery) bat = -bat;
  let grid = null;
  if (en.grid) {
    grid = kw(states, en.grid);
    if (grid !== null && en.invert_grid) grid = -grid;
  } else {
    const i = kw(states, en.grid_import);
    const e = kw(states, en.grid_export);
    if (i !== null || e !== null) grid = Math.abs(i || 0) - Math.abs(e || 0);
  }
  const more = [].concat(en.external ?? []).reduce((a, id) => a + Math.abs(kw(states, id) || 0), 0);
  const pv = kw(states, en.solar);
  const soc = number(states, en.soc);
  return { pv: pv === null ? null : Math.abs(pv) + more, house: kw(states, en.house), bat, grid, soc: soc === null ? null : clamp(soc, 0, 100) };
}

/** Stundenwerte mehrerer Wechselrichter zusammenzählen; Stunden aus der ersten Map, die anderen dürfen Lücken haben. */
export const addHours = (first, ...rest) => new Map([...first].map(([h, v]) => [h, v + rest.reduce((a, m) => a + Math.abs((m && m.get(h)) || 0), 0)]));

/** Wer versorgt wen, in kW. Das Dach geht zuerst ins Haus, dann in den Speicher, der Rest ins Netz. */
export function flows(n) {
  const pv = n.pv || 0;
  const house = Math.max(0, n.house || 0);
  const charge = Math.max(0, n.bat || 0);
  const feed = Math.max(0, -(n.grid || 0));
  const f = {};
  f.pvHouse = Math.min(pv, house);
  f.pvBat = Math.min(pv - f.pvHouse, charge);
  f.pvGrid = Math.min(pv - f.pvHouse - f.pvBat, feed);
  f.batHouse = Math.max(0, -(n.bat || 0));
  f.gridHouse = Math.max(0, n.grid || 0);
  for (const k of Object.keys(f)) if (f[k] < IDLE) f[k] = 0;
  return f;
}

// ---------- Sonne ----------

/** Sonnenstand in Grad (Näherung, auf etwa 0,1° genau). */
export function sunAt(t, lat, lon) {
  const n = t / 86400000 - 10957.5;
  const g = (357.528 + 0.9856003 * n) * RAD;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = 23.44 * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const h = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * RAD - ra;
  const f = lat * RAD;
  const el = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(h));
  return { az: (az / RAD + 360) % 360, el: el / RAD };
}

/** Wie direkt die Sonne auf eine Dachseite scheint: 0 (gar nicht) bis 1 (senkrecht). */
export function facing(sun, azimuth, tilt) {
  if (sun.el <= 0) return 0;
  const e = sun.el * RAD;
  const t = tilt * RAD;
  return Math.max(0, Math.cos(t) * Math.sin(e) + Math.sin(t) * Math.cos(e) * Math.cos((sun.az - azimuth) * RAD));
}

/** Leistung einer Dachseite bei klarem Himmel, in kW. */
export function clearSky(sun, face) {
  if (sun.el <= 0) return 0;
  const s = Math.sin(sun.el * RAD);
  const mass = 1 / (s + 0.50572 * (sun.el + 6.07995) ** -1.6364);
  const beam = 1.353 * 0.7 ** (mass ** 0.678);
  const diffuse = 0.12 * beam * (0.4 + s);
  return face.kwp * 0.85 * (beam * facing(sun, face.azimuth, face.tilt) + diffuse);
}

/**
 * Helligkeit 0…1 je Dachseite: Einstrahlung im Verhältnis zur stärksten Seite, gedämpft, wenn das Dach
 * weniger liefert als bei klarem Himmel.
 */
export function glow(sun, faces, pv) {
  if (!(pv > IDLE) || sun.el <= 0) return faces.map(() => 0);
  const light = faces.map((f) => facing(sun, f.azimuth, f.tilt));
  const max = Math.max(...light);
  const clear = faces.reduce((a, f) => a + clearSky(sun, f), 0);
  const strength = 0.22 + 0.78 * clamp(clear > 0 ? pv / (0.8 * clear) : 1, 0, 1);
  return light.map((v) => (max > 0 ? (v / max) ** 1.6 : 1) * strength);
}

// ---------- Prognose: Map Stundenbeginn → kWh ----------

const CLOUDS = { sunny: 5, 'clear-night': 5, windy: 20, partlycloudy: 45, 'windy-variant': 60, cloudy: 90, fog: 95, hail: 95, rainy: 95, pouring: 100, snowy: 100, 'snowy-rainy': 100, lightning: 95, 'lightning-rainy': 100, exceptional: 70 };

/** Antwort von energy/solar_forecast; mehrere Anlagen werden addiert. */
export function fromEnergy(res) {
  const out = new Map();
  for (const one of Object.values(res || {})) {
    for (const [iso, wh] of Object.entries((one && one.wh_hours) || {})) {
      const t = Date.parse(iso);
      if (!Number.isFinite(t) || !(wh >= 0)) continue;
      const h = hourStart(t);
      out.set(h, (out.get(h) || 0) + wh / 1000);
    }
  }
  return out.size ? out : null;
}

/** Eigene Schätzung für heute und morgen aus Dach, Sonnenstand und der stündlichen Bewölkung. */
export function fromWeather(list, roof, lat, lon, now) {
  if (!roof.length || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const known = [];
  for (const e of list || []) {
    const t = Date.parse(e.datetime);
    const c = Number.isFinite(e.cloud_coverage) ? e.cloud_coverage : CLOUDS[e.condition];
    if (Number.isFinite(t) && c !== undefined) known.push([t, c]);
  }
  if (!known.length) return null;
  const out = new Map();
  for (let h = dayStart(now); h < dayStart(now, 2); h += HOUR) {
    const near = known.reduce((a, b) => (Math.abs(b[0] - h) < Math.abs(a[0] - h) ? b : a));
    // Zu weit weg vom Wetterbericht (mehr als 12 Stunden): lieber keine Zahl als eine erfundene
    if (Math.abs(near[0] - h) > 12 * HOUR && h > now) continue;
    let sum = 0;
    for (const m of [10, 30, 50]) for (const f of roof) sum += clearSky(sunAt(h + m * 60000, lat, lon), f) / 3;
    out.set(h, sum * (1 - 0.75 * (clamp(near[1], 0, 100) / 100) ** 3.4));
  }
  return out;
}

/** Adresse der Strahlungsprognose; der Ort ist auf etwa einen Kilometer gerundet, feiner rechnet das Wettermodell nicht. */
export const openMeteoUrl = (lat, lon) => `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=direct_normal_irradiance,diffuse_radiation,shortwave_radiation&past_days=1&forecast_days=3&timeformat=unixtime`;

/** Ertrag aus der Strahlung (W/m²) von Open-Meteo: direkte Sonne je Dachseite, dazu Himmelslicht und Bodenreflexion. */
export function fromRadiation(json, roof, lat, lon, now) {
  const r = json && json.hourly;
  if (!roof.length || !Number.isFinite(lat) || !Number.isFinite(lon) || !r || !Array.isArray(r.time)) return null;
  const out = new Map();
  r.time.forEach((s, i) => {
    const h = hourStart(s * 1000 - HOUR); // Die Werte sind Mittel der Stunde davor
    const [direct, diffuse, global] = [r.direct_normal_irradiance, r.diffuse_radiation, r.shortwave_radiation].map((a) => (a || [])[i]);
    if (h < dayStart(now) || h >= dayStart(now, 2) || ![direct, diffuse, global].every(Number.isFinite)) return;
    let sum = 0;
    for (const f of roof) {
      const up = Math.cos(f.tilt * RAD);
      const beam = [10, 30, 50].reduce((a, m) => a + facing(sunAt(h + m * 60000, lat, lon), f.azimuth, f.tilt) / 3, 0);
      sum += (f.kwp * 0.85 * (direct * beam + (diffuse * (1 + up)) / 2 + (global * 0.2 * (1 - up)) / 2)) / 1000;
    }
    out.set(h, sum);
  });
  return out.size ? out : null;
}

/**
 * Ist eine fremde Prognose glaubwürdig? Unter 3 % des klaren Himmels bleibt selbst ein trüber Wintertag nicht;
 * dann ist sie falsch eingerichtet, zum Beispiel mit 15 statt 15000 Watt.
 */
export function plausible(map, roof, lat, lon, now) {
  if (!roof.length || !Number.isFinite(lat) || !Number.isFinite(lon)) return true;
  let clear = 0;
  let got = 0;
  for (let h = dayStart(now); h < dayStart(now, 2); h += HOUR) {
    if (!map.has(h)) continue;
    got += map.get(h);
    for (const f of roof) clear += clearSky(sunAt(h + HOUR / 2, lat, lon), f);
  }
  return clear > 0 && got >= 0.03 * clear;
}

export function dayTotal(map, start, end) {
  let sum = 0;
  let any = false;
  for (const [h, v] of map || []) if (h >= start && h < end) { sum += v; any = true; }
  return any ? sum : null;
}

// ---------- Statistik ----------

const ms = (v) => (typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v));

/** Fünf-Minuten-Mittel (kW) zu kWh je Stunde. */
export function hourly(rows) {
  const out = new Map();
  for (const r of rows || []) {
    if (!Number.isFinite(r.mean)) continue;
    const h = hourStart(ms(r.start));
    out.set(h, (out.get(h) || 0) + Math.abs(r.mean) / 12);
  }
  return out;
}

/**
 * Aufgezeichnete Zustände ({ s, lu }) zu kWh je Stunde, für Sensoren ohne Statistik. Jeder Wert gilt bis zum
 * nächsten, Lücken („unavailable“) zählen nicht.
 */
export function fromHistory(rows, factor, from, to) {
  const out = new Map();
  const list = rows || [];
  list.forEach((r, i) => {
    const v = r.s === '' ? NaN : Number(r.s) * factor;
    if (!Number.isFinite(v)) return;
    let t = Math.max(from, r.lu * 1000);
    const end = Math.min(to, i + 1 < list.length ? list[i + 1].lu * 1000 : to);
    while (t < end) {
      const h = hourStart(t);
      const next = Math.min(end, h + HOUR);
      out.set(h, (out.get(h) || 0) + (v * (next - t)) / HOUR);
      t = next;
    }
  });
  return out;
}

/** Üblicher Verbrauch je Tagesstunde (kW): Median der letzten Tage; ohne Daten 0,6 kW. */
export function profile(rows) {
  const by = Array.from({ length: 24 }, () => []);
  for (const r of rows || []) if (Number.isFinite(r.mean)) by[new Date(ms(r.start)).getHours()].push(Math.abs(r.mean));
  const med = (a) => (a.sort((x, y) => x - y), a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2);
  const all = by.flat();
  const base = all.length ? med(all.slice()) : 0.6;
  return by.map((a) => (a.length ? med(a) : base));
}

const sumFrom = (map) => [...map.values()].reduce((a, b) => a + b, 0);

/** „Heute bisher“: erzeugt, aus dem Netz, Anteil eigener Strom. Eigene Sensoren gehen vor. */
export function today(sensors, states, hours) {
  const own = (k) => number(states, (sensors || {})[k]);
  const produced = own('produced') ?? (hours.solar && hours.solar.size ? sumFrom(hours.solar) : null);
  const bought = own('bought') ?? (hours.grid && hours.grid.size ? sumFrom(hours.grid) : null);
  const used = hours.house && hours.house.size ? sumFrom(hours.house) : null;
  const fed = own('fed') ?? (hours.feed && hours.feed.size ? sumFrom(hours.feed) : null);
  let share = own('autarky');
  if (share === null && used > 0 && bought !== null) share = 100 * (1 - bought / used);
  return { produced, bought, fed, used, share: share === null ? null : clamp(share, 0, 100) };
}

const LOSS = 0.88; // Von 1 kWh Überschuss kommen nach Laden und Entladen etwa 0,88 kWh zurück

/**
 * Was hätte eine kleinere Notstromreserve gebracht? Der freigegebene Teil des Speichers läuft als zweiter, gedachter
 * Speicher mit: Er liefert, wenn an der Reserve Netzstrom gekauft wird, und lädt nur aus Strom, der sonst eingespeist
 * worden wäre. Erst voll geladen kann er wieder liefern, darum zählt nicht jeder Netzbezug an der Reserve.
 * rows: je Stunde { t, soc, grid, feed } mit kWh; Ergebnis in kWh, back = Einspeisung, die dafür entfällt.
 */
export function smallerReserve(rows, { reserve, to, capacity, max }) {
  const size = (Math.max(0, reserve - to) / 100) * capacity;
  let left = size;
  let used = 0;
  let back = 0;
  for (const r of rows) {
    if (r.soc !== null && r.soc <= reserve + 2) {
      const out = Math.min(r.grid, left, max);
      left -= out;
      used += out;
    }
    const load = Math.min(r.feed, (size - left) / LOSS, max);
    left += load * LOSS;
    back += load;
  }
  // Was am Ende noch fehlt, muss später auch wieder aus Überschuss kommen
  return { used, back: back + (size - left) / LOSS };
}

/** Preis in ct/kWh aus der Konfiguration: Zahl oder Entität (auch in €/kWh); null, wenn es keinen gibt. */
export function readPrice(v, states) {
  if (v === undefined || v === null || v === '') return null;
  if (Number.isFinite(Number(v))) return Number(v);
  const n = number(states, v);
  if (n === null) return null;
  return /^(€|eur)/i.test((states[v].attributes || {}).unit_of_measurement || '') ? n * 100 : n;
}

/** Euro zu „Heute bisher“: gespart durch eigenen Strom, verdient mit Einspeisung, bezahlt fürs Netz. */
export function euros(t, price, feedIn) {
  const eur = (kwh, ct) => (kwh === null || ct === null ? null : (Math.max(0, kwh) * ct) / 100);
  return { saved: eur(t.used === null || t.bought === null ? null : t.used - t.bought, price), earned: eur(t.fed, feedIn), paid: eur(t.bought, price) };
}

// ---------- Speicher ----------

const clock = (t) => {
  const d = new Date(Math.round(t / (30 * 60000)) * 30 * 60000);
  return d.getMinutes() ? `${d.getHours()}:${two(d.getMinutes())} Uhr` : `${d.getHours()} Uhr`;
};

/** Notstromreserve in % aus der Konfiguration: Zahl oder Entität; 0, wenn es keine gibt. */
export function readReserve(v, states) {
  const n = typeof v === 'string' && v.includes('.') && Number.isNaN(Number(v)) ? number(states, v) : Number(v || 0);
  return Number.isFinite(n) ? clamp(n || 0, 0, 100) : 0;
}

/** Zweite Zeile im Speicher: wann er voll, leer oder bei der Reserve ist. */
export function batteryText(n, o) {
  const { capacity, map, use, now } = o;
  if (n.soc === null) return '';
  if (n.soc >= 99.5) return '';
  if (!capacity || n.bat === null) return '';
  if (n.bat <= -IDLE) {
    const usable = n.soc - (o.reserve || 0);
    if (usable < 1) return o.reserve ? 'aus der Reserve' : '';
    const end = now + ((usable / 100) * capacity / -n.bat) * HOUR;
    if (end - now > 18 * HOUR) return 'reicht bis morgen';
    return `${o.reserve ? 'Reserve ab' : 'leer gegen'} ${clock(end)}`;
  }
  if (n.bat < IDLE) return '';
  let missing = (1 - n.soc / 100) * capacity;
  if (!map) return `voll gegen ${clock(now + (missing / n.bat) * HOUR)}`;
  const max = Math.max(o.charge_max || capacity * 0.3, n.bat);
  for (let t = now; t < dayStart(now, 1); t += 600000) {
    const h = hourStart(t);
    const plan = Math.max(0, (map.get(h) || 0) - use[new Date(t).getHours()]);
    // In der nächsten halben Stunde zählt der gemessene Wert, danach die Prognose
    missing -= Math.min(max, t - now < SLOT ? n.bat : plan) / 6;
    if (missing <= 0) return `voll gegen ${clock(t + 600000)}`;
  }
  return 'wird heute nicht voll';
}

// ---------- Empfehlungen ----------

/** Freie Sonnenleistung (kW) je halber Stunde eines Tages, ab jetzt. */
export function slots(map, use, now, from, to, live) {
  const out = [];
  const start = Math.max(from, Math.floor(now / SLOT) * SLOT);
  for (let t = start; t < to; t += SLOT) {
    let v = Math.max(0, (map.get(hourStart(t)) || 0) - use[new Date(t).getHours()]);
    if (live !== null && live !== undefined && t <= now) v = Math.max(0, live);
    out.push({ t, free: v });
  }
  return out;
}

/** Startzeiten, bei denen mindestens 90 % des Bedarfs von der Sonne kommen; das erste zusammenhängende Fenster. */
export function findWindow(list, need, hours, notBefore) {
  const n = Math.max(1, Math.round((hours * HOUR) / SLOT));
  let first = null;
  let last = null;
  for (let i = 0; i + n <= list.length; i += 1) {
    if (list[i].t < notBefore) continue;
    const got = list.slice(i, i + n).reduce((a, s) => a + Math.min(s.free, need), 0) / n;
    if (got >= 0.9 * need) {
      if (first === null) first = i;
      last = i;
    } else if (first !== null) break;
  }
  return first === null ? null : { first: list[first].t, last: list[last].t, i: first, n };
}

/**
 * Geräte nacheinander einplanen, jedes nimmt den folgenden seine Sonne weg.
 * devices: [{ key, name, short, need, hours, after, running, finish }]
 */
export function plan(devices, list, now) {
  const free = list.map((s) => ({ ...s }));
  const done = {};
  return devices.map((d) => {
    if (d.running) {
      const end = d.finish || now + d.hours * HOUR;
      done[d.key] = end;
      return { ...d, state: 'running' };
    }
    const pre = d.after && done[d.after];
    const before = pre || 0;
    const w = findWindow(free, d.need, d.hours, before);
    if (!w) return { ...d, state: 'none' };
    // Hätte es ohne die anderen früher gepasst, liegt es an ihnen
    const alone = findWindow(list, d.need, d.hours, before);
    for (let i = w.i; i < w.i + w.n; i += 1) free[i].free = Math.max(0, free[i].free - d.need);
    done[d.key] = w.first + d.hours * HOUR;
    const isNow = w.first <= now;
    return { ...d, state: isNow ? 'now' : 'later', first: Math.max(w.first, now), last: w.last, waits: pre ? 'after' : alone && alone.first < w.first ? 'others' : null };
  });
}

/** Heute planen, sonst morgen. Liefert { day: 0 | 1, items } oder null ohne Prognose. */
export function recommend(devices, map, use, now, live) {
  if (!map || !devices.length) return null;
  const run = (day) => plan(day ? devices.map((d) => ({ ...d, running: false })) : devices, slots(map, use, now, dayStart(now, day), dayStart(now, day + 1), day ? null : live), now);
  const a = run(0);
  const hit = (p) => p.some((x) => x.first);
  if (hit(a)) return { day: 0, items: a };
  const b = run(1);
  const running = a.filter((x) => x.state === 'running');
  if (hit(b)) return { day: 1, items: b.map((x) => running.find((r) => r.key === x.key) || x) };
  return { day: 0, items: a };
}

export const hhmm = (t) => {
  const d = new Date(t);
  return d.getMinutes() ? `${d.getHours()}:${two(d.getMinutes())}` : `${d.getHours()} Uhr`;
};
const uhr = (t) => (/Uhr/.test(hhmm(t)) ? hhmm(t) : `${hhmm(t)} Uhr`);

/** Texte einer Gerätezeile: Grund, große Angabe, kleine Angabe. */
export function deviceText(x, day, names) {
  if (x.state === 'running') return { why: 'läuft gerade', big: 'Läuft', small: x.finish ? `bis ${uhr(x.finish)}` : '' };
  if (x.state === 'none') return { why: 'heute und morgen kein Überschuss', big: 'Jederzeit', small: '' };
  const why = x.waits === 'after' ? `nach der ${names[x.after]}` : x.state === 'now' ? 'die Sonne reicht jetzt' : x.waits === 'others' ? 'dann reicht es für beide' : 'dann reicht die Sonne';
  if (day) return { why, big: hhmm(x.first), small: 'morgen' };
  const small = x.last > x.first ? `starten bis ${hhmm(x.last)}` : 'nur kurz';
  return { why, big: x.state === 'now' ? 'Jetzt' : hhmm(x.first), small };
}

/** Satz für die Kopfzeile. */
export function headline(rec, missing) {
  if (missing && missing.length) return `Kein Wert: ${missing.join(', ')}`;
  if (!rec) return 'Noch keine Sonnenprognose';
  const w = rec.items.filter((x) => x.first);
  if (!w.length) {
    const r = rec.items.filter((x) => x.state === 'running').map((x) => x.short);
    return r.length ? `${r.join(' und ')} läuft` : 'Heute und morgen kein Überschuss, einschalten, wann es passt';
  }
  const go = w.filter((x) => x.state === 'now').map((x) => x.short);
  if (go.length > 1) return `${go.slice(0, -1).join(', ')} und ${go.at(-1)} jetzt`;
  const parts = w.slice(0, 2).map((x, i) => (x.state === 'now' ? `${x.short} jetzt` : `${x.short}${rec.day && !i ? ' morgen' : ''} ab ${uhr(x.first)}`));
  return parts.join(', ');
}

/** Vergleich heute und morgen in Worten. */
export function compare(rec, a, b) {
  if (!rec) return ['', ''];
  const wash = rec.items.some((x) => x.first);
  if (!wash) return ['Warten bringt nichts', 'Heute und morgen reicht die Sonne nicht für ein ganzes Programm.'];
  if (rec.day) return ['Bis morgen warten', 'Heute reicht die Sonne nicht für ein ganzes Programm.'];
  if (b === null || a === null) return ['Heute passt es', ''];
  if (b < 0.6 * a) return ['Wäsche lieber heute', 'Morgen scheint deutlich weniger Sonne.'];
  if (b > 1.6 * a) return ['Morgen wird sonniger', 'Was nicht eilt, kann bis morgen warten.'];
  return ['Heute und morgen passt es', 'An beiden Tagen gibt es ähnlich viel Sonne.'];
}

// ---------- Geräte über Home Connect ----------

const KIND_WORDS = { dishwasher: /geschirrsp|spulmasch|dishwasher/, washer: /waschmasch|washer|washing/, dryer: /trockner|dryer/ };
export const DEVICES = {
  dishwasher: { name: 'Spülmaschine', short: 'Spülmaschine', need: 1, hours: 2 },
  washer: { name: 'Waschmaschine', short: 'Wäsche', need: 1, hours: 2 },
  dryer: { name: 'Trockner', short: 'Trockner', need: 0.7, hours: 2, after: 'washer' },
};
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Geräte mit Zustand; cfg[key] = false blendet eins aus, state/finish legen Entitäten fest. */
export function readDevices(cfg, hass, now) {
  const reg = Object.values(hass.entities || {}).filter((e) => e.platform === 'home_connect' && e.device_id);
  const out = [];
  for (const [key, base] of Object.entries(DEVICES)) {
    const c = (cfg || {})[key];
    if (c === false) continue;
    const d = { key, ...base, ...(c || {}) };
    const mine = reg.filter((e) => {
      const dev = (hass.devices || {})[e.device_id] || {};
      return KIND_WORDS[key].test(norm(dev.name_by_user || dev.name));
    });
    const id = (k) => (mine.find((e) => e.entity_id.startsWith('sensor.') && e.translation_key === k) || {}).entity_id;
    const st = (hass.states || {})[d.state || id('operation_state')];
    const fin = (hass.states || {})[d.finish || id('program_finish_time')];
    const t = fin ? Date.parse(fin.state) : NaN;
    const running = Boolean(st && ['run', 'pause', 'actionrequired', 'on'].includes(st.state));
    out.push({ key, name: d.name, short: d.short, need: Number(d.need), hours: Number(d.hours), after: d.after, running, finish: running && t > now ? t : null });
  }
  return out;
}

// ---------- Diagramm ----------

/** Balken je Stunde für einen Tag: vergangene Stunden gemessen, sonst Prognose. */
export function bars(map, use, day, now, solar) {
  const from = dayStart(now, day);
  const to = dayStart(now, day + 1);
  const rows = [];
  for (let h = from; h < to; h += HOUR) {
    const past = h + HOUR <= now;
    const v = past && solar && solar.has(h) ? solar.get(h) : (map && map.get(h)) || 0;
    const hr = new Date(h).getHours();
    rows.push({ t: h, hour: hr, v, need: Math.min(v, use[hr]), past });
  }
  const on = rows.filter((r) => r.v > 0.05);
  if (!on.length) return rows.slice(8, 17);
  const a = Math.min(rows.indexOf(on[0]), 8);
  const b = Math.max(rows.indexOf(on.at(-1)), 16);
  return rows.slice(a, b + 1);
}

/** Runde Skalenschritte: höchstens drei Linien. */
export function scale(max) {
  const step = [0.5, 1, 2, 4, 5, 10, 20].find((s) => max / s <= 3) || 50;
  const lines = [];
  for (let v = step; v <= max; v += step) lines.push(v);
  return { top: Math.max(max, step), lines };
}
