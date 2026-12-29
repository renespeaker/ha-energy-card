// Vorschau-Bilder mit ausgedachten Werten: node test/preview.mjs  → docs/vorschau*.png
// Eigene Ansicht prüfen: CASE=config.json PICS=bilderordner OUT=ordner node test/preview.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { CONFIG, LAT, LON, scene } from './fixture.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const card = readFileSync('dist/ha-energy-card.js', 'utf8');
const { CASE, OUT, PICS } = process.env;
const own = CASE ? JSON.parse(readFileSync(CASE, 'utf8')) : null;
const dir = OUT || 'docs';
const shots = [
  ['vorschau', 'tag', false, {}],
  ['vorschau-abend', 'abend', true, {}],
];
if (OUT) shots.push(['ohne-statistik', 'tag', false, { noStats: true }], ['kein-ueberschuss', 'abend', false, { dull: true, noStats: true, reserve: 34 }], ['zu-klein', 'tag', false, { tiny: true, picture: { day: '/local/x/haus.webp' } }], ['ohne-prognose', 'tag', false, { noForecast: true }], ['ohne-open-meteo', 'tag', false, { noOm: true }], ['fehlt', 'abend', false, { missing: true }], ['reserve', 'tag', false, { compare: [50, 25], reserve: 67 }], ['reserve-abend', 'abend', false, { compare: [50, 25], reserve: 67, dull: true }], ['reserve-ohne-statistik', 'tag', false, { compare: [50], reserve: 67, noStats: true }], ['ohne-preis', 'tag', false, { noPrice: true }], ['netz-gemeinsam', 'tag', false, { oneGrid: true, noStats: true }], ['zweiter-wechselrichter', 'tag', false, { second: true }], ['zweiter-ohne-statistik', 'tag', false, { second: true, noStats: true }], ['kuechengeraet', 'tag', true, { running: true }]);
const browser = await chromium.launch();
for (const [name, sc, dark, opt] of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1024 }, deviceScaleFactor: 1, timezoneId: 'Europe/Berlin', locale: 'de-DE', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('Fehler:', e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('Browser:', m.text()));
  await page.route('https://karte.test/**', (r) => {
    const f = new URL(r.request().url()).pathname;
    if (f === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"><div id="w" style="width:1280px;height:1024px"></div>' });
    return PICS ? r.fulfill({ contentType: 'image/webp', body: readFileSync(`${PICS}/${f.split('/').at(-1)}`) }) : r.abort();
  });
  const data = scene(sc);
  await page.route('https://api.open-meteo.com/**', (r) => (opt.noForecast || opt.noOm ? r.abort() : r.fulfill({ json: opt.dull ? { hourly: { ...data.om.hourly, direct_normal_irradiance: data.om.hourly.time.map(() => 0) } } : data.om })));
  await page.goto('https://karte.test/');
  await page.addScriptTag({ content: card });
  const config = { ...CONFIG, navigation_path: '/energy', ...(own || {}), energy: CONFIG.energy, weather: CONFIG.weather, ...(opt.reserve ? { reserve: opt.reserve } : {}), ...(opt.picture ? { picture: opt.picture } : {}) };
  if (opt.reserve) { data.states['sensor.batterie'].state = '0'; data.states['sensor.bezug'].state = '3900'; }
  if (opt.compare) {
    config.reserve_compare = opt.compare;
    const row = (k) => Array.from({ length: 24 * 30 }, (_, i) => { const start = data.now - (24 * 30 - i) * 3600000; const h = new Date(start).getHours(); return { start, mean: k(h) }; });
    data.week = { ...data.week, 'sensor.soc': row((h) => (h > 11 && h < 22 ? 90 : 67)), 'sensor.bezug': row((h) => (h < 7 ? 1.2 : 0)), 'sensor.einspeisung': row((h) => (h > 11 && h < 15 ? 2 : 0)) };
  }
  if (opt.noPrice) { delete config.price; delete config.feed_in; }
  if (opt.oneGrid) {
    config.energy = { ...CONFIG.energy, grid: 'sensor.netz', grid_import: undefined, grid_export: undefined };
    data.states['sensor.netz'] = { state: '-1900', attributes: { unit_of_measurement: 'W' } };
    data.five['sensor.netz'] = data.five['sensor.bezug'].map((r, i) => ({ start: r.start, mean: r.mean - data.five['sensor.einspeisung'][i].mean }));
  }
  if (opt.second) {
    config.energy = { ...CONFIG.energy, external: 'sensor.pv2' };
    data.states['sensor.pv'].state = '4200';
    data.states['sensor.pv2'] = { state: '-2000', attributes: { unit_of_measurement: 'W' } };
    data.five['sensor.pv2'] = data.five['sensor.pv'].map((r) => ({ start: r.start, mean: -r.mean / 3 }));
    data.five['sensor.pv'] = data.five['sensor.pv'].map((r) => ({ start: r.start, mean: (r.mean * 2) / 3 }));
  }
  if (opt.missing) data.states['sensor.haus'].state = 'unavailable';
  if (opt.dull) for (const f of data.forecast) f.cloud_coverage = 100;
  const extra = {};
  if (opt.running) {
    extra.devices = { d: { name: 'Geschirrspüler' } };
    extra.entities = { a: { entity_id: 'sensor.gs_z', platform: 'home_connect', device_id: 'd', translation_key: 'operation_state' }, b: { entity_id: 'sensor.gs_e', platform: 'home_connect', device_id: 'd', translation_key: 'program_finish_time' } };
    data.states['sensor.gs_z'] = { state: 'run', attributes: {} };
    data.states['sensor.gs_e'] = { state: new Date(data.now + 50 * 60000).toISOString(), attributes: {} };
  }
  await page.evaluate(({ data, config, dark, extra, lat, lon, opt }) => {
    const el = document.createElement('ha-energy-card');
    el.setConfig({ ...config, height: '1024px' });
    el._now = () => new Date(data.now);
    document.getElementById('w').appendChild(el);
    el.hass = {
      states: data.states, themes: { darkMode: dark }, config: { latitude: lat, longitude: lon }, ...extra,
      callWS: async (m) => {
        if (m.type === 'energy/solar_forecast') return opt.tiny ? { x: { wh_hours: Object.fromEntries(data.forecast.map((f) => [f.datetime, 1])) } } : {};
        if (m.type === 'call_service') return { response: { [config.weather]: { forecast: opt.noForecast ? [] : data.forecast } } };
        if (m.type === 'history/history_during_period') { (window.asked ||= []).push(m.start_time); return Object.fromEntries(m.entity_ids.map((id) => [id, data.five[id].filter((r) => r.start >= Date.parse(m.start_time)).map((r) => ({ s: String(r.mean * 1000), lu: r.start / 1000 }))])); }
        if (m.type === 'recorder/statistics_during_period') return opt.noStats ? {} : m.period === 'hour' ? data.week : data.five;
        throw new Error(m.type);
      },
    };
  }, { data, config, dark, extra, lat: LAT, lon: LON, opt });
  await page.waitForTimeout(900);
  const over = await page.evaluate(() => {
    const r = document.querySelector('ha-energy-card').shadowRoot;
    return [...r.querySelectorAll('.c,.dev,.dev .w,.dev>div,.stats b,.cmp b,.t span')].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className} ${e.scrollWidth}/${e.clientWidth} ${e.scrollHeight}/${e.clientHeight}: ${e.textContent.slice(0, 40)}`)
      .concat([...r.querySelectorAll('.dev')].filter((e) => e.children[1].getBoundingClientRect().right > e.children[2].getBoundingClientRect().left - 4).map((e) => `eng: ${e.textContent}`));
  });
  if (over.length) console.log(`${name}: abgeschnitten`, over);
  await page.screenshot({ path: `${dir}/${name}.png` });
  await ctx.close();
  console.log(`${dir}/${name}.png`);
}
await browser.close();
