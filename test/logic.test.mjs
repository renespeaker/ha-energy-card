import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/logic.js';
import { CONFIG, LAT, LON, scene } from './fixture.mjs';

const at = (s) => new Date(s).getTime();
const flat = Array(24).fill(1);
const day = at('2026-03-11T00:00:00+01:00');
const sunny = (from, to, v) => new Map(Array.from({ length: 24 }, (_, i) => [day + i * L.HOUR, i >= from && i < to ? v : 0]));

test('Messwerte: Einheiten, Vorzeichen, fehlende Werte', () => {
  const st = { a: { state: '2500', attributes: { unit_of_measurement: 'W' } }, b: { state: '1.5', attributes: { unit_of_measurement: 'kW' } }, c: { state: 'unavailable', attributes: {} }, e: { state: '-800', attributes: { unit_of_measurement: 'W' } }, z: { state: '0', attributes: { unit_of_measurement: 'W' } } };
  assert.equal(L.kw(st, 'a'), 2.5);
  assert.equal(L.kw(st, 'c'), null);
  assert.equal(L.kw(st, 'fehlt'), null);
  const n = L.readNow({ solar: 'a', battery: 'b', invert_battery: true, grid_import: 'z', grid_export: 'e', house: 'c' }, st);
  assert.deepEqual(n, { pv: 2.5, house: null, bat: -1.5, grid: -0.8, soc: null });
});

test('Zweiter Wechselrichter zählt zum Dach, egal mit welchem Vorzeichen', () => {
  const w = (v) => ({ state: String(v), attributes: { unit_of_measurement: 'W' } });
  const st = { a: w(600), b: w(-300), c: w('unavailable') };
  const pv = (external, solar = 'a') => L.readNow({ solar, external, house: 'a' }, st).pv;
  assert.ok(Math.abs(pv('b') - 0.9) < 1e-9);
  assert.ok(Math.abs(pv(['b', 'b']) - 1.2) < 1e-9);
  assert.equal(pv('c'), 0.6);
  assert.equal(pv(undefined), 0.6);
  assert.equal(pv('b', 'c'), null);
  assert.deepEqual([...L.addHours(new Map([[1, 2], [2, 3]]), new Map([[2, -1]]), undefined)], [[1, 2], [2, 4]]);
});

test('Fluss: Dach zuerst ins Haus, dann Speicher, dann Netz; gemischte Lage', () => {
  const near = (f, o) => { for (const k in o) assert.ok(Math.abs(f[k] - o[k]) < 1e-9, `${k} ${f[k]}`); };
  near(L.flows({ pv: 6.8, house: 1.4, bat: 3, grid: -2.4 }), { pvHouse: 1.4, pvBat: 3, pvGrid: 2.4, batHouse: 0, gridHouse: 0 });
  near(L.flows({ pv: 0.5, house: 3.9, bat: -3, grid: 0.4 }), { pvHouse: 0.5, pvBat: 0, pvGrid: 0, batHouse: 3, gridHouse: 0.4 });
  near(L.flows({ pv: null, house: null, bat: null, grid: null }), { pvHouse: 0, gridHouse: 0 });
});

test('Sonnenstand: mittags im Süden, Höhe passt, nachts unter dem Horizont', () => {
  const noon = L.sunAt(at('2026-06-21T13:22:00+02:00'), 51, 10);
  assert.ok(Math.abs(noon.az - 180) < 1.5, noon.az);
  assert.ok(Math.abs(noon.el - 62.4) < 0.3, noon.el);
  assert.ok(L.sunAt(at('2026-06-21T07:00:00+02:00'), 51, 10).az < 90);
  assert.ok(L.sunAt(at('2026-01-14T20:00:00+01:00'), 51, 10).el < 0);
});

test('Leuchten: morgens Ost, abends West, nachts und ohne Strom dunkel', () => {
  const roof = [{ azimuth: 90, tilt: 30, kwp: 5 }, { azimuth: 270, tilt: 30, kwp: 5 }];
  const m = L.glow(L.sunAt(at('2026-03-18T09:00:00+01:00'), 51, 10), roof, 2);
  const a = L.glow(L.sunAt(at('2026-03-18T16:30:00+01:00'), 51, 10), roof, 2);
  assert.ok(m[0] > 2 * m[1] && a[1] > 2 * a[0], `${m} ${a}`);
  assert.deepEqual(L.glow(L.sunAt(at('2026-03-18T12:00:00+01:00'), 51, 10), roof, 0), [0, 0]);
  const dull = L.glow(L.sunAt(at('2026-03-18T12:00:00+01:00'), 51, 10), roof, 0.5);
  assert.ok(dull.every((v) => v < 0.6));
});

test('Prognose: Home Assistant addiert Anlagen, Wetter-Schätzung ist plausibel', () => {
  const m = L.fromEnergy({ x: { wh_hours: { '2026-03-11T10:00:00+01:00': 1000 } }, y: { wh_hours: { '2026-03-11T10:30:00+01:00': 500 } } });
  assert.equal(m.get(at('2026-03-11T10:00:00+01:00')), 1.5);
  assert.equal(L.fromEnergy({}), null);
  const t = scene('tag');
  const w = L.fromWeather(t.forecast, CONFIG.roof, LAT, LON, t.now);
  const heute = L.dayTotal(w, L.dayStart(t.now), L.dayStart(t.now, 1));
  const morgen = L.dayTotal(w, L.dayStart(t.now, 1), L.dayStart(t.now, 2));
  assert.ok(heute > 30 && heute < 55, heute); // 10 kWp, klarer Märztag
  assert.ok(morgen < 0.6 * heute, morgen);
  assert.equal(L.fromWeather([], CONFIG.roof, LAT, LON, t.now), null);
  assert.equal(L.fromWeather(t.forecast, [], LAT, LON, t.now), null);
});

test('Empfehlung: Reihenfolge, Trockner nach der Wäsche, Startfenster', () => {
  const dev = L.readDevices({}, {}, day);
  const now = day + 9.6 * L.HOUR;
  const r = L.recommend(dev, sunny(8, 17, 2.4), flat, now, null); // 1,4 kW frei
  assert.equal(r.day, 0);
  const [dish, wash, dry] = r.items;
  assert.equal(dish.state, 'now');
  assert.ok(wash.first >= dish.first + 1.5 * L.HOUR);
  assert.equal(wash.waits, 'others');
  assert.ok(dry.first >= wash.first + 2 * L.HOUR);
  assert.equal(L.deviceText(dry, 0, { washer: 'Wäsche' }).why, 'nach der Wäsche');
  assert.match(L.headline(r, []), /^Spülmaschine jetzt, Wäsche ab /);
  assert.equal(L.headline(L.recommend(dev, sunny(8, 17, 5), flat, now, null), []), 'Spülmaschine und Wäsche jetzt');
});

test('Empfehlung: der gemessene Überschuss entscheidet über „Jetzt“', () => {
  const dev = L.readDevices({ washer: false, dryer: false }, {}, day);
  const r = L.recommend(dev, sunny(8, 17, 2.05), flat, day + 10.1 * L.HOUR, 0);
  assert.equal(r.items[0].state, 'later');
});

test('Empfehlung: abends für morgen, bei Dunkelflaute gar nicht', () => {
  const dev = L.readDevices({}, {}, day);
  const m = new Map([...sunny(10, 15, 3)].map(([h, v]) => [h + 24 * L.HOUR, v]));
  const now = day + 20 * L.HOUR;
  const r = L.recommend(dev, m, flat, now, null);
  assert.equal(r.day, 1);
  assert.match(L.headline(r, []), /morgen ab 10 Uhr/);
  assert.equal(L.compare(r, 5, 15)[0], 'Bis morgen warten');
  const none = L.recommend(dev, sunny(10, 15, 0.8), flat, now, null);
  assert.ok(none.items.every((x) => x.state === 'none'));
  assert.equal(L.compare(none, 1, 1)[0], 'Warten bringt nichts');
  assert.equal(L.recommend(dev, null, flat, now, null), null);
});

test('Laufendes Gerät aus Home Connect', () => {
  const now = day + 10 * L.HOUR;
  const hass = {
    devices: { d: { name: 'Geschirrspüler' } },
    entities: { a: { entity_id: 'sensor.gs_z', platform: 'home_connect', device_id: 'd', translation_key: 'operation_state' }, b: { entity_id: 'sensor.gs_e', platform: 'home_connect', device_id: 'd', translation_key: 'program_finish_time' } },
    states: { 'sensor.gs_z': { state: 'run' }, 'sensor.gs_e': { state: new Date(now + L.HOUR).toISOString() } },
  };
  const d = L.readDevices({}, hass, now)[0];
  assert.ok(d.running);
  const r = L.recommend([d], sunny(8, 17, 4), flat, now, null);
  assert.deepEqual(L.deviceText(r.items[0], 0, {}), { why: 'läuft gerade', big: 'Läuft', small: 'bis 11 Uhr' });
});

test('Speicher: voll, leer, reicht, nicht voll', () => {
  const now = day + 10 * L.HOUR;
  const o = { capacity: 10, use: flat, now, map: sunny(8, 17, 4) };
  assert.equal(L.batteryText({ soc: 70, bat: 3 }, o), 'voll gegen 11 Uhr');
  assert.equal(L.batteryText({ soc: 30, bat: -3 }, o), 'leer gegen 11 Uhr');
  assert.equal(L.batteryText({ soc: 90, bat: -0.2 }, o), 'reicht bis morgen');
  assert.equal(L.batteryText({ soc: 10, bat: 0.5 }, { ...o, map: sunny(8, 17, 1.2) }), 'wird heute nicht voll');
  assert.equal(L.batteryText({ soc: 100, bat: 0 }, o), '');
  assert.equal(L.batteryText({ soc: 50, bat: 1 }, { ...o, capacity: 0 }), '');
});

test('Heute bisher aus der Statistik, eigene Sensoren gehen vor', () => {
  const rows = (v) => L.hourly(Array.from({ length: 24 }, (_, i) => ({ start: day + i * 300000, mean: v })));
  const t = L.today({}, {}, { solar: rows(3), house: rows(1), grid: rows(0.25) });
  assert.ok(Math.abs(t.produced - 6) < 1e-9);
  assert.ok(Math.abs(t.share - 75) < 1e-9);
  assert.equal(L.today({ autarky: 'x' }, { x: { state: '88' } }, {}).share, 88);
  assert.deepEqual(L.today({}, {}, {}), { produced: null, bought: null, fed: null, used: null, share: null });
});

test('Euro: gespart, verdient, bezahlt; nichts ohne Preis oder Messwert', () => {
  const one = (v) => new Map([[day, v]]);
  const t = L.today({}, {}, { solar: one(10), house: one(6), grid: one(2), feed: one(5) });
  assert.deepEqual(L.euros(t, 30, 8), { saved: 1.2, earned: 0.4, paid: 0.6 });
  assert.deepEqual(L.euros(t, null, null), { saved: null, earned: null, paid: null });
  assert.deepEqual(L.euros(L.today({}, {}, {}), 30, 8), { saved: null, earned: null, paid: null });
  assert.equal(L.today({ fed: 'x' }, { x: { state: '3' } }, {}).fed, 3);
  const st = { a: { state: '0.3', attributes: { unit_of_measurement: '€/kWh' } }, b: { state: '31', attributes: { unit_of_measurement: 'ct/kWh' } }, c: { state: 'unavailable' } };
  assert.equal(L.readPrice('a', st), 30);
  assert.equal(L.readPrice('b', st), 31);
  assert.equal(L.readPrice('c', st), null);
  assert.equal(L.readPrice(undefined, st), null);
  assert.equal(L.readPrice('29.5', st), 29.5);
});

test('Verbrauchsprofil: Median, Ersatz ohne Daten', () => {
  const p = L.profile([1, 1, 9].map((mean, i) => ({ start: day + (i * 24 + 7) * L.HOUR, mean })));
  assert.equal(p[7], 1);
  assert.equal(L.profile([])[3], 0.6);
});

test('Diagramm: Vergangenes gemessen, Rest Prognose', () => {
  const now = day + 10.5 * L.HOUR;
  const b = L.bars(sunny(7, 18, 4), flat, 0, now, new Map([[day + 9 * L.HOUR, 2]]));
  assert.equal(b[0].hour, 7);
  assert.equal(b.find((x) => x.hour === 9).v, 2);
  assert.equal(b.find((x) => x.hour === 12).v, 4);
  assert.deepEqual(L.scale(9).lines, [4, 8]);
});

test('Prognose mit falscher Leistung wird erkannt, trüber Wintertag nicht', () => {
  const t = scene('abend');
  const grey = L.fromWeather(t.forecast.map((f) => ({ ...f, cloud_coverage: 100 })), CONFIG.roof, LAT, LON, t.now);
  assert.ok(L.plausible(grey, CONFIG.roof, LAT, LON, t.now));
  assert.ok(!L.plausible(new Map([...grey].map(([h, v]) => [h, v / 1000])), CONFIG.roof, LAT, LON, t.now));
  assert.ok(L.plausible(new Map(), [], LAT, LON, t.now));
});

test('Verlauf ohne Statistik: über die Stundengrenze, mit Lücke', () => {
  const lu = (h) => (day + h * L.HOUR) / 1000;
  const m = L.fromHistory([{ s: '1000', lu: lu(-1) }, { s: '2000', lu: lu(0.5) }, { s: 'unavailable', lu: lu(1.5) }, { s: '500', lu: lu(2) }], 0.001, day, day + 3 * L.HOUR);
  assert.deepEqual([...m.values()], [1.5, 1, 0.5]);
});

test('Notstromreserve: Zahl oder Entität, entladen nur bis dorthin', () => {
  assert.equal(L.readReserve(67, {}), 67);
  assert.equal(L.readReserve(undefined, {}), 0);
  assert.equal(L.readReserve('sensor.r', { 'sensor.r': { state: '30' } }), 30);
  assert.equal(L.readReserve('sensor.r', {}), 0);
  const o = { capacity: 10, use: flat, now: day + 10 * L.HOUR, map: null, reserve: 20 };
  assert.equal(L.batteryText({ soc: 50, bat: -3 }, o), 'Reserve ab 11 Uhr');
  assert.equal(L.batteryText({ soc: 20, bat: -3 }, o), 'aus der Reserve');
});

test('Strahlung von Open-Meteo: Stunde davor, Süddach vor Norddach, trübe Tage niedrig', () => {
  const t = scene('tag');
  const south = [{ azimuth: 180, tilt: 40, kwp: 10 }];
  const north = [{ azimuth: 0, tilt: 40, kwp: 10 }];
  const sum = (json, roof) => L.dayTotal(L.fromRadiation(json, roof, LAT, LON, t.now), L.dayStart(t.now), L.dayStart(t.now, 1));
  assert.ok(sum(t.om, south) > 2 * sum(t.om, north));
  assert.ok(sum(t.om, south) > 30 && sum(t.om, south) < 60);
  // Eine Stunde mit reinem Himmelslicht: flaches Dach, 100 W/m², 10 kWp → 0,85 kWh in der Stunde davor
  const noon = L.dayStart(t.now) + 12 * L.HOUR;
  const one = { hourly: { time: [noon / 1000], direct_normal_irradiance: [0], diffuse_radiation: [100], shortwave_radiation: [100] } };
  const m = L.fromRadiation(one, [{ azimuth: 180, tilt: 0, kwp: 10 }], LAT, LON, t.now);
  assert.deepEqual([...m.keys()], [noon - L.HOUR]);
  assert.ok(Math.abs(m.get(noon - L.HOUR) - 0.85) < 1e-9);
  assert.equal(L.fromRadiation({ error: true }, south, LAT, LON, t.now), null);
  assert.equal(L.fromRadiation({ hourly: { time: [noon / 1000], direct_normal_irradiance: [null] } }, south, LAT, LON, t.now), null);
  assert.ok(L.openMeteoUrl(51.12345, 10.98765).includes('latitude=51.12&longitude=10.99&'));
});

test('Kleinere Reserve: zählt nur, was wieder geladen werden kann', () => {
  const o = { reserve: 60, to: 40, capacity: 10, max: 5 }; // 2 kWh frei
  const row = (soc, grid, feed) => ({ soc, grid, feed });
  // Dunkler Winter: tagelang Netzbezug an der Reserve, aber der freie Teil hilft nur einmal
  const winter = L.smallerReserve(Array.from({ length: 48 }, () => row(60, 1, 0)), o);
  assert.equal(winter.used, 2);
  assert.ok(Math.abs(winter.back - 2 / 0.88) < 1e-9);
  // Mit Überschuss dazwischen hilft er jede Nacht
  const spring = L.smallerReserve([1, 2, 3].flatMap(() => [row(60, 3, 0), row(100, 0, 4)]), o);
  assert.ok(Math.abs(spring.used - 6) < 1e-9);
  assert.ok(Math.abs(spring.back - 6 / 0.88) < 1e-9);
  // Netzbezug über der Reserve hat andere Gründe
  assert.equal(L.smallerReserve([row(80, 3, 0)], o).used, 0);
  assert.equal(L.smallerReserve([row(60, 3, 0)], { ...o, to: 70 }).used, 0);
});
