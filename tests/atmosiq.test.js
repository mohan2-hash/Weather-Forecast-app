'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../core.js');

const sampleWeather = {
  timezone: 'Asia/Kolkata',
  timezone_abbreviation: 'IST',
  _fetchedAt: '2026-11-27T06:00:00.000Z',
  _provider: 'Open-Meteo Forecast API',
  current: {
    time: '2026-11-27T11:30',
    temperature_2m: 28.4,
    apparent_temperature: 31.2,
    relative_humidity_2m: 74,
    is_day: 1,
    precipitation: 0.2,
    weather_code: 2,
    cloud_cover: 45,
    pressure_msl: 1012,
    wind_speed_10m: 18,
    wind_direction_10m: 135,
    uv_index: 6.5,
    visibility: 10000,
    dew_point_2m: 23.1
  },
  daily: {
    time: Array.from({ length: 14 }, (_, i) => `2026-11-${String(27 + i).padStart(2, '0')}`),
    sunrise: ['2026-11-27T06:12'],
    sunset: ['2026-11-27T17:28'],
    uv_index_max: [7.2, 6.0],
    precipitation_sum: [1.2, 24.5, 0, 55.0, 0, 0, 2.0],
    precipitation_probability_max: [20, 82, 10, 90, 5, 10, 30],
    temperature_2m_max: [31, 29, 32, 41, 30, 28, 27],
    temperature_2m_min: [22, 21, 23, 25, 21, 20, -2],
    weather_code: [2, 63, 0, 95, 1, 2, 71],
    wind_speed_10m_max: [22, 35, 18, 72, 15, 19, 25]
  }
};

const sampleLoc = {
  lat: 17.6868,
  lon: 83.2185,
  name: 'Visakhapatnam',
  admin1: 'Andhra Pradesh',
  country: 'India',
  countryCode: 'IN'
};

test('Units: temperature, wind, visibility, direction, UV, coordinates, local wall time', () => {
  assert.equal(Core.Units.cToF(0), 32);
  assert.equal(Core.Units.cToF(100), 212);
  assert.equal(Core.Units.tempStr(25.4, 'metric'), '25°C');
  assert.equal(Core.Units.tempStr(25, 'imperial'), '77°F');
  assert.equal(Core.Units.windStr(36, 'kmh'), '36 km/h');
  assert.equal(Core.Units.windStr(36, 'ms'), '10 m/s');
  assert.equal(Core.Units.windStr(100, 'mph'), '62 mph');
  assert.equal(Core.Units.visStr(10000, 'metric'), '10.0 km');
  assert.equal(Core.Units.windDirection(0), 'N');
  assert.equal(Core.Units.windDirection(135), 'SE');
  assert.equal(Core.Units.uvLabel(1.5), 'Low');
  assert.equal(Core.Units.uvLabel(6.5), 'High');
  assert.equal(Core.Units.uvLabel(11.2), 'Extreme');
  assert.equal(Core.Units.formatCoords(17.6868, 83.2185), '17.6868°N, 83.2185°E');
  assert.equal(Core.Units.formatLocalWallTime('2026-11-27T17:28'), '5:28 PM');
});

test('WMO weather codes and AQI categories map accurately', () => {
  assert.equal(Core.getWMO(0, true).desc, 'Clear sky');
  assert.equal(Core.getWMO(0, false).icon, '🌙');
  assert.equal(Core.getWMO(95, true).category, 'storm');
  assert.equal(Core.getAQICategory(15).label, 'Good');
  assert.equal(Core.getAQICategory(55).label, 'Moderate');
  assert.equal(Core.getAQICategory(120).label, 'Extremely Poor');
  assert.equal(Core.getAQICategory(null).label, 'Unavailable');
});

test('GeocodingProvider parses search results and caches responses', async () => {
  const cache = new Core.CacheManager(60000);
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    return {
      ok: true,
      json: async () => ({
        results: [{ latitude: 17.6868, longitude: 83.2185, name: 'Visakhapatnam', country: 'India', country_code: 'IN', admin1: 'Andhra Pradesh' }]
      })
    };
  };

  const res1 = await Core.GeocodingProvider.search('Visakhapatnam', { cache, fetchImpl: mockFetch });
  const res2 = await Core.GeocodingProvider.search('visakhapatnam', { cache, fetchImpl: mockFetch });
  assert.equal(res1.length, 1);
  assert.equal(res1[0].name, 'Visakhapatnam');
  assert.equal(calls, 1); // Served from cache on second call
  assert.equal(res2[0].countryCode, 'IN');
});

test('WeatherProvider supports 14-day forecast and retry error handling', async () => {
  const cache = new Core.CacheManager(60000);
  let attempts = 0;
  const flakyFetch = async () => {
    attempts++;
    if (attempts === 1) throw new Error('Transient network reset');
    return {
      ok: true,
      json: async () => sampleWeather
    };
  };

  const data = await Core.WeatherProvider.getForecast(17.68, 83.21, 14, { cache, fetchImpl: flakyFetch });
  assert.equal(attempts, 2);
  assert.equal(data.daily.time.length, 14);
  assert.equal(data._provider, 'Open-Meteo Forecast API');

  await assert.rejects(
    Core.WeatherProvider.getForecast(0, 0, 7, {
      cache: new Core.CacheManager(),
      fetchImpl: async () => ({ ok: false, status: 500, statusText: 'Server Error' })
    }),
    /HTTP 500/
  );
});

test('HistoricalProcessor computes monthly averages, annual totals, extremes, and CSV', () => {
  const hist = {
    _provider: 'Open-Meteo Historical Weather API (ERA5 / IFS Reanalysis)',
    daily: {
      time: ['2025-01-10', '2025-01-11', '2026-02-05'],
      temperature_2m_max: [30, 34, 28],
      temperature_2m_min: [18, 20, 15],
      temperature_2m_mean: [24, 27, 21.5],
      precipitation_sum: [0, 12.5, 4.0],
      wind_speed_10m_max: [14, 38, 20],
      relative_humidity_2m_mean: [60, 80, 70]
    }
  };

  const proc = Core.HistoricalProcessor.process(hist);
  assert.equal(proc.daysCount, 3);
  assert.equal(proc.monthly.length, 2);
  assert.equal(proc.monthly[0].month, '2025-01');
  assert.equal(proc.monthly[0].totalPrecip, 12.5);
  assert.equal(proc.annual.length, 2);
  assert.equal(proc.extremes.highestTemp.value, 34);
  assert.equal(proc.extremes.lowestTemp.value, 15);
  assert.equal(proc.extremes.wettestDay.date, '2025-01-11');
  assert.equal(proc.extremes.avgHumidity, 70);

  const csv = Core.HistoricalProcessor.toCSV(hist, sampleLoc, 'metric', 'kmh');
  assert.match(csv, /Visakhapatnam, India/);
  assert.match(csv, /ERA5/);
  assert.match(csv, /2025-01-11,34,20,27,12.5,38,80/);
});

test('Storage manages saved locations, favourites, and strips sensitive API keys', () => {
  const storage = Core.createStorage();
  storage.favourites.add(sampleLoc);
  storage.favourites.add(sampleLoc); // dedupe
  assert.equal(storage.favourites.list().length, 1);

  storage.recent.add(sampleLoc);
  assert.equal(storage.recent.list().length, 1);

  storage.settings.save({ theme: 'light', units: 'imperial', geminiKey: 'SECRET_SHOULD_NOT_PERSIST' });
  const loaded = storage.settings.load();
  assert.equal(loaded.theme, 'light');
  assert.equal('geminiKey' in loaded, false);

  storage.favourites.remove('Visakhapatnam', 'India');
  assert.equal(storage.favourites.list().length, 0);
});

test('AlertsEngine & NotificationRules evaluate severe hazards and thresholds', () => {
  const adv = Core.AlertsEngine.evaluateForecastAdvisories(sampleWeather, sampleLoc, 'metric', 'kmh');
  assert.ok(adv.some(a => a.category === 'Heatwave'));
  assert.ok(adv.some(a => a.category === 'Thunderstorms'));
  assert.ok(adv.some(a => a.category.includes('Heavy Rainfall')));
  assert.ok(adv.some(a => a.category.includes('Strong Winds')));

  const triggers = Core.NotificationRules.evaluate(sampleWeather, sampleLoc, {
    rain: true,
    heavyRain: false,
    tempThreshold: true,
    tempHighC: 30,
    tempLowC: 25,
    severe: true,
    dailySummary: true
  });
  assert.ok(triggers.some(t => t.type === 'tempHigh'));
  assert.ok(triggers.some(t => t.type === 'tempLow'));
  assert.ok(triggers.some(t => t.type === 'dailySummary'));
});

test('AssistantEngine builds grounded context, answers science Q&A, and compares cities', async () => {
  const ctx = Core.AssistantEngine.buildContext(sampleWeather, sampleLoc, { current: { european_aqi: 42, pm2_5: 12, pm10: 25 } });
  assert.equal(ctx.hasData, true);
  assert.match(ctx.summaryText, /Visakhapatnam/);
  assert.match(ctx.summaryText, /Open-Meteo/);

  const rainAns = await Core.AssistantEngine.answer('Will it rain in my city tomorrow?', {
    weather: sampleWeather,
    loc: sampleLoc
  });
  assert.match(rainAns, /82%/);

  const humAns = await Core.AssistantEngine.answer('Why does humidity make the temperature feel higher?', {
    weather: sampleWeather,
    loc: sampleLoc
  });
  assert.match(humAns, /evaporat/i);

  const cmpAns = await Core.AssistantEngine.answer('Compare weather in Visakhapatnam and Hyderabad', {
    geocoder: {
      search: async (name) => [{ lat: 17.4, lon: 78.5, name, country: 'India' }]
    },
    weatherApi: {
      getForecast: async () => sampleWeather
    }
  });
  assert.match(cmpAns, /Visakhapatnam vs Hyderabad/);
});

test('ReportGenerator creates structured daily & weekly reports with metadata', () => {
  const dailyRep = Core.ReportGenerator.buildDailyReport(sampleWeather, sampleLoc, null, 'metric', 'kmh');
  assert.equal(dailyRep.location, 'Visakhapatnam, Andhra Pradesh, India');
  assert.ok(dailyRep.summary.length >= 10);

  const weeklyRep = Core.ReportGenerator.buildWeeklyReport(sampleWeather, sampleLoc, 'imperial', 'mph');
  assert.equal(weeklyRep.rows.length, 7);
  assert.match(weeklyRep.units, /Imperial/);
});

test('HTML & CSS contain responsive breakpoints, accessibility attributes, and all section IDs', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'index.css'), 'utf8');
  ['tab-dashboard', 'tab-forecast', 'tab-locations', 'tab-maps', 'tab-climate', 'tab-airquality', 'tab-alerts', 'tab-assistant', 'tab-travel', 'tab-reports', 'tab-settings'].forEach(id => {
    assert.ok(html.includes(`id="${id}"`), `Missing section ${id}`);
  });
  assert.ok(html.includes('aria-label='));
  assert.ok(css.includes('@media (max-width: 768px)'));
  assert.ok(css.includes('@media print'));
});
