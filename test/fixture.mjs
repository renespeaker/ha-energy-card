// Ausgedachte Beispieldaten; Standort 51.0/10.0
import { sunAt, clearSky, dayStart, HOUR } from '../src/logic.js';
export const LAT = 51;
export const LON = 10;
export const CONFIG = {
  theme: 'auto',
  energy: { solar: 'sensor.pv', soc: 'sensor.soc', battery: 'sensor.batterie', house: 'sensor.haus', grid_import: 'sensor.bezug', grid_export: 'sensor.einspeisung' },
  capacity: 10,
  price: 30,
  feed_in: 8,
  weather: 'weather.zuhause',
  roof: [{ azimuth: 180, tilt: 30, kwp: 6 }, { azimuth: 270, tilt: 30, kwp: 4 }],
};
const s = (state, unit) => ({ state: String(state), attributes: { unit_of_measurement: unit } });
export function scene(name) {
  const now = new Date({ tag: '2026-03-11T10:40:00+01:00', abend: '2026-01-14T20:15:00+01:00' }[name]).getTime();
  const v = { tag: [6200, 1300, 3000, 0, 1900, 72], abend: [0, 3900, -3000, 900, 0, 34] }[name];
  const states = { 'sensor.pv': s(v[0], 'W'), 'sensor.haus': s(v[1], 'W'), 'sensor.batterie': s(v[2], 'W'), 'sensor.bezug': s(v[3], 'W'), 'sensor.einspeisung': s(v[4], 'W'), 'sensor.soc': s(v[5], '%') };
  const clouds = { tag: [5, 90], abend: [95, 20] }[name];
  const forecast = [];
  for (let t = dayStart(now); t < dayStart(now, 2); t += HOUR) forecast.push({ datetime: new Date(t).toISOString(), cloud_coverage: clouds[t < dayStart(now, 1) ? 0 : 1] });
  // Strahlung wie von Open-Meteo: Zeitstempel am Ende der Stunde
  const om = { time: [], direct_normal_irradiance: [], diffuse_radiation: [], shortwave_radiation: [] };
  for (let t = dayStart(now); t < dayStart(now, 2); t += HOUR) {
    const up = Math.max(0, Math.sin((sunAt(t + HOUR / 2, LAT, LON).el * Math.PI) / 180));
    const free = 1 - clouds[t < dayStart(now, 1) ? 0 : 1] / 100;
    const direct = up > 0.03 ? 850 * free * up ** 0.3 : 0;
    const diffuse = up * (120 + 130 * (1 - free));
    om.time.push((t + HOUR) / 1000);
    om.direct_normal_irradiance.push(direct);
    om.diffuse_radiation.push(diffuse);
    om.shortwave_radiation.push(direct * up + diffuse);
  }
  const five = [];
  for (let t = dayStart(now); t < now; t += 300000) {
    const pv = CONFIG.roof.reduce((a, f) => a + clearSky(sunAt(t, LAT, LON), f), 0) * (name === 'tag' ? 1 : 0.3);
    const house = 0.5 + (new Date(t).getHours() >= 6 ? 0.6 : 0);
    five.push({ start: t, pv, house, grid: name === 'tag' ? (new Date(t).getHours() === 6 ? 0.5 : 0) : Math.max(0, house - pv), feed: name === 'tag' ? Math.max(0, pv - house) * 0.4 : 0 });
  }
  const stat = (k) => five.map((r) => ({ start: r.start, mean: r[k] }));
  const week = [];
  for (let t = dayStart(now, -7); t < dayStart(now); t += HOUR) { const h = new Date(t).getHours(); week.push({ start: t, mean: h < 6 ? 0.5 : h < 17 ? 1 : 1.6 }); }
  return { now, states, forecast, om: { hourly: om }, five: { 'sensor.pv': stat('pv'), 'sensor.haus': stat('house'), 'sensor.bezug': stat('grid'), 'sensor.einspeisung': stat('feed') }, week: { 'sensor.haus': week } };
}
