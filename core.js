/* ═══════════════════════════════════════════════════════════════════════════
   AtmosIQ – core.js
   Shared modular logic for API integration, caching, unit conversion,
   historical climate processing, alert evaluation, AI context/assistant,
   notifications, and report generation.
   Works both in Browser (<script src="core.js">) and Node.js (require('./core.js')).
   ═══════════════════════════════════════════════════════════════════════════ */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AtmosCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ───────────────────────────────────────────────────────────────────────────
  // WMO WEATHER CODE MAPPING
  // ───────────────────────────────────────────────────────────────────────────
  const WMO_CODES = {
    0:  { desc: 'Clear sky',              icon: '☀️',  night: '🌙', category: 'clear' },
    1:  { desc: 'Mainly clear',           icon: '🌤️', night: '🌙', category: 'clear' },
    2:  { desc: 'Partly cloudy',          icon: '⛅',  night: '☁️', category: 'cloudy' },
    3:  { desc: 'Overcast',               icon: '☁️',  night: '☁️', category: 'cloudy' },
    45: { desc: 'Foggy',                  icon: '🌫️', night: '🌫️', category: 'fog' },
    48: { desc: 'Depositing rime fog',    icon: '🌫️', night: '🌫️', category: 'fog' },
    51: { desc: 'Light drizzle',          icon: '🌦️', night: '🌧️', category: 'rain' },
    53: { desc: 'Moderate drizzle',       icon: '🌦️', night: '🌧️', category: 'rain' },
    55: { desc: 'Dense drizzle',          icon: '🌧️', night: '🌧️', category: 'rain' },
    56: { desc: 'Light freezing drizzle', icon: '🌨️', night: '🌨️', category: 'snow' },
    57: { desc: 'Dense freezing drizzle', icon: '🌨️', night: '🌨️', category: 'snow' },
    61: { desc: 'Slight rain',            icon: '🌧️', night: '🌧️', category: 'rain' },
    63: { desc: 'Moderate rain',          icon: '🌧️', night: '🌧️', category: 'rain' },
    65: { desc: 'Heavy rain',             icon: '🌧️', night: '🌧️', category: 'rain' },
    66: { desc: 'Light freezing rain',    icon: '🌨️', night: '🌨️', category: 'snow' },
    67: { desc: 'Heavy freezing rain',    icon: '🌨️', night: '🌨️', category: 'snow' },
    71: { desc: 'Slight snowfall',        icon: '🌨️', night: '🌨️', category: 'snow' },
    73: { desc: 'Moderate snowfall',      icon: '❄️',  night: '❄️', category: 'snow' },
    75: { desc: 'Heavy snowfall',         icon: '❄️',  night: '❄️', category: 'snow' },
    77: { desc: 'Snow grains',            icon: '🌨️', night: '🌨️', category: 'snow' },
    80: { desc: 'Slight rain showers',    icon: '🌦️', night: '🌧️', category: 'rain' },
    81: { desc: 'Moderate rain showers',  icon: '🌧️', night: '🌧️', category: 'rain' },
    82: { desc: 'Violent rain showers',   icon: '⛈️', night: '⛈️', category: 'storm' },
    85: { desc: 'Slight snow showers',    icon: '🌨️', night: '🌨️', category: 'snow' },
    86: { desc: 'Heavy snow showers',     icon: '❄️',  night: '❄️', category: 'snow' },
    95: { desc: 'Thunderstorm',           icon: '⛈️', night: '⛈️', category: 'storm' },
    96: { desc: 'Thunderstorm & hail',    icon: '⛈️', night: '⛈️', category: 'storm' },
    99: { desc: 'Severe thunderstorm',    icon: '⛈️', night: '⛈️', category: 'storm' }
  };

  function getWMO(code, isDay = true) {
    const entry = WMO_CODES[code] || { desc: 'Unknown condition', icon: '🌡️', night: '🌡️', category: 'clear' };
    return {
      desc: entry.desc,
      icon: isDay ? entry.icon : entry.night,
      category: entry.category
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // AQI CATEGORIES (European AQI Standard used by Open-Meteo)
  // ───────────────────────────────────────────────────────────────────────────
  const AQI_CATEGORIES = [
    { max: 20,       label: 'Good',                 cls: 'aqi-good',           msg: 'Air quality is good. Ideal conditions for outdoor activities.' },
    { max: 40,       label: 'Fair',                 cls: 'aqi-fair',           msg: 'Air quality is fair. Generally acceptable for most individuals.' },
    { max: 60,       label: 'Moderate',             cls: 'aqi-moderate',       msg: 'Moderate air quality. Sensitive groups should consider limiting prolonged intense outdoor exertion.' },
    { max: 80,       label: 'Poor',                 cls: 'aqi-sensitive',      msg: 'Poor air quality. People with heart or lung conditions, children, and older adults should reduce outdoor exertion.' },
    { max: 100,      label: 'Very Poor',            cls: 'aqi-unhealthy',      msg: 'Very poor air quality. Everyone may experience health effects; avoid strenuous outdoor activity.' },
    { max: Infinity, label: 'Extremely Poor',       cls: 'aqi-hazardous',      msg: 'Extremely poor air quality. Stay indoors with windows closed and use air filtration if available.' }
  ];

  function getAQICategory(aqi) {
    if (aqi == null || Number.isNaN(Number(aqi))) {
      return { label: 'Unavailable', cls: 'aqi-moderate', msg: 'Air quality index is currently unavailable.' };
    }
    const val = Number(aqi);
    return AQI_CATEGORIES.find(c => val <= c.max) || AQI_CATEGORIES[AQI_CATEGORIES.length - 1];
  }

  // ───────────────────────────────────────────────────────────────────────────
  // UNIT CONVERTERS & FORMATTERS
  // ───────────────────────────────────────────────────────────────────────────
  const Units = {
    cToF(c) {
      return (Number(c) * 9) / 5 + 32;
    },
    fToC(f) {
      return ((Number(f) - 32) * 5) / 9;
    },
    tempRaw(c, unitSystem = 'metric') {
      if (c == null || Number.isNaN(Number(c))) return null;
      return unitSystem === 'imperial' ? Math.round(this.cToF(c)) : Math.round(Number(c));
    },
    tempStr(c, unitSystem = 'metric') {
      const val = this.tempRaw(c, unitSystem);
      if (val === null) return '–';
      return `${val}°${unitSystem === 'imperial' ? 'F' : 'C'}`;
    },
    windRaw(kmh, windUnit = 'kmh') {
      if (kmh == null || Number.isNaN(Number(kmh))) return null;
      const v = Number(kmh);
      if (windUnit === 'mph') return Math.round(v * 0.621371);
      if (windUnit === 'ms') return Number((v / 3.6).toFixed(1));
      return Math.round(v);
    },
    windStr(kmh, windUnit = 'kmh') {
      const val = this.windRaw(kmh, windUnit);
      if (val === null) return '–';
      const label = windUnit === 'ms' ? 'm/s' : (windUnit === 'mph' ? 'mph' : 'km/h');
      return `${val} ${label}`;
    },
    visStr(meters, unitSystem = 'metric') {
      if (meters == null || Number.isNaN(Number(meters))) return '–';
      const km = Number(meters) / 1000;
      return unitSystem === 'imperial' ? `${(km * 0.621371).toFixed(1)} mi` : `${km.toFixed(1)} km`;
    },
    precipStr(mm, unitSystem = 'metric') {
      if (mm == null || Number.isNaN(Number(mm))) return '0.0 mm';
      if (unitSystem === 'imperial') return `${(Number(mm) / 25.4).toFixed(2)} in`;
      return `${Number(mm).toFixed(1)} mm`;
    },
    pressureStr(hpa) {
      if (hpa == null || Number.isNaN(Number(hpa))) return '–';
      return `${Math.round(Number(hpa))} hPa`;
    },
    windDirection(deg) {
      if (deg == null || Number.isNaN(Number(deg))) return '–';
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      return dirs[Math.round(((Number(deg) % 360) + 360) % 360 / 45) % 8];
    },
    uvLabel(uv) {
      if (uv == null || Number.isNaN(Number(uv))) return '–';
      const v = Number(uv);
      if (v < 3) return 'Low';
      if (v < 6) return 'Moderate';
      if (v < 8) return 'High';
      if (v < 11) return 'Very High';
      return 'Extreme';
    },
    formatCoords(lat, lon) {
      if (lat == null || lon == null) return '–';
      const latDir = lat >= 0 ? 'N' : 'S';
      const lonDir = lon >= 0 ? 'E' : 'W';
      return `${Math.abs(Number(lat)).toFixed(4)}°${latDir}, ${Math.abs(Number(lon)).toFixed(4)}°${lonDir}`;
    },
    formatLocalWallTime(isoStr) {
      if (!isoStr || isoStr.length < 16) return '–';
      const [hStr, mStr] = isoStr.slice(11, 16).split(':');
      const h = parseInt(hStr, 10);
      const ampm = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      return `${h12}:${mStr} ${ampm}`;
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // CACHE & RETRY HELPERS
  // ───────────────────────────────────────────────────────────────────────────
  class CacheManager {
    constructor(defaultTtlMs = 5 * 60 * 1000) {
      this.defaultTtlMs = defaultTtlMs;
      this.store = new Map();
    }
    get(key) {
      const entry = this.store.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        this.store.delete(key);
        return null;
      }
      return entry.value;
    }
    set(key, value, ttlMs = this.defaultTtlMs) {
      this.store.set(key, {
        value,
        expiresAt: Date.now() + ttlMs,
        cachedAt: new Date().toISOString()
      });
    }
    clear() {
      this.store.clear();
    }
  }

  async function fetchWithRetry(url, options = {}, { retries = 2, timeoutMs = 10000, fetchImpl } = {}) {
    const fn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fn) throw new Error('Fetch API is not available in this environment.');
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const res = await fn(url, {
          ...options,
          signal: controller ? controller.signal : undefined
        });
        if (timer) clearTimeout(timer);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} (${res.statusText || 'Request failed'})`);
        }
        return res;
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastError = err;
        if (attempt < retries) {
          await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
        }
      }
    }
    throw lastError;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // STORAGE (Browser-safe, never persists sensitive API keys!)
  // ───────────────────────────────────────────────────────────────────────────
  function createStorage(storageBackend) {
    const mem = {};
    const store = storageBackend || (typeof localStorage !== 'undefined' ? localStorage : {
      getItem: (k) => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); },
      removeItem: (k) => { delete mem[k]; }
    });

    const KEY_FAV = 'atmosiq_favs';
    const KEY_RECENT = 'atmosiq_recent';
    const KEY_SETTINGS = 'atmosiq_settings';
    const KEY_NOTIFS = 'atmosiq_notifications';
    const KEY_SAVED = 'atmosiq_saved_cities';

    function save(key, value) {
      try { store.setItem(key, JSON.stringify(value)); } catch (e) {}
    }
    function load(key, def = null) {
      try {
        const v = store.getItem(key);
        return v ? JSON.parse(v) : def;
      } catch (e) { return def; }
    }

    function normalizeLoc(loc) {
      return {
        lat: Number(loc.lat),
        lon: Number(loc.lon),
        name: String(loc.name || '').trim(),
        country: String(loc.country || '').trim(),
        admin1: String(loc.admin1 || '').trim()
      };
    }

    function sameLoc(a, b) {
      return a.name.toLowerCase() === b.name.toLowerCase() &&
        a.country.toLowerCase() === b.country.toLowerCase();
    }

    return {
      KEY_FAV,
      KEY_RECENT,
      KEY_SETTINGS,
      KEY_NOTIFS,
      KEY_SAVED,
      save,
      load,
      favourites: {
        list() { return load(KEY_FAV, []); },
        add(loc) {
          const item = normalizeLoc(loc);
          if (!item.name) return this.list();
          const favs = this.list().filter(f => !sameLoc(f, item));
          favs.unshift(item);
          const trimmed = favs.slice(0, 12);
          save(KEY_FAV, trimmed);
          return trimmed;
        },
        remove(name, country = '') {
          const favs = this.list().filter(f => {
            if (country) return !(f.name === name && f.country === country);
            return f.name !== name;
          });
          save(KEY_FAV, favs);
          return favs;
        }
      },
      savedCities: {
        list() { return load(KEY_SAVED, []); },
        add(loc) {
          const item = normalizeLoc(loc);
          if (!item.name) return this.list();
          const list = this.list().filter(f => !sameLoc(f, item));
          list.unshift(item);
          const trimmed = list.slice(0, 15);
          save(KEY_SAVED, trimmed);
          return trimmed;
        },
        remove(name, country = '') {
          const list = this.list().filter(f => {
            if (country) return !(f.name === name && f.country === country);
            return f.name !== name;
          });
          save(KEY_SAVED, list);
          return list;
        }
      },
      recent: {
        list() { return load(KEY_RECENT, []); },
        add(loc) {
          const item = normalizeLoc(loc);
          if (!item.name) return this.list();
          const list = this.list().filter(f => !sameLoc(f, item));
          list.unshift(item);
          const trimmed = list.slice(0, 8);
          save(KEY_RECENT, trimmed);
          return trimmed;
        },
        clear() { save(KEY_RECENT, []); }
      },
      settings: {
        load() {
          const s = load(KEY_SETTINGS, {});
          // Strip any legacy sensitive keys if present
          if (s && 'geminiKey' in s) {
            delete s.geminiKey;
            save(KEY_SETTINGS, s);
          }
          return s || {};
        },
        save(obj) {
          const clean = { ...(obj || {}) };
          // Security guarantee: never persist API keys in browser storage
          delete clean.geminiKey;
          delete clean.apiKey;
          save(KEY_SETTINGS, clean);
        }
      },
      notifications: {
        load() {
          return load(KEY_NOTIFS, {
            rain: true,
            heavyRain: true,
            tempThreshold: false,
            tempHighC: 35,
            tempLowC: 5,
            severe: true,
            dailySummary: false
          });
        },
        save(obj) {
          save(KEY_NOTIFS, obj);
        }
      },
      clearAll() {
        try {
          store.removeItem(KEY_FAV);
          store.removeItem(KEY_RECENT);
          store.removeItem(KEY_SETTINGS);
          store.removeItem(KEY_NOTIFS);
          store.removeItem(KEY_SAVED);
        } catch (e) {}
      }
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // API PROVIDERS (Modular Provider Architecture)
  // ───────────────────────────────────────────────────────────────────────────
  const defaultCache = new CacheManager(5 * 60 * 1000);

  const GeocodingProvider = {
    async search(query, { cache = defaultCache, fetchImpl } = {}) {
      const q = String(query || '').trim();
      if (q.length < 2) return [];
      const cacheKey = `geo:${q.toLowerCase()}`;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`;
      const res = await fetchWithRetry(url, {}, { fetchImpl });
      const data = await res.json();
      const results = (data.results || []).map(r => ({
        lat: r.latitude,
        lon: r.longitude,
        name: r.name,
        country: r.country || '',
        countryCode: r.country_code || '',
        admin1: r.admin1 || '',
        timezone: r.timezone || ''
      }));
      cache.set(cacheKey, results, 30 * 60 * 1000);
      return results;
    },

    async reverseGeocode(lat, lon, { fetchImpl } = {}) {
      const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`;
      const res = await fetchWithRetry(url, { headers: { 'Accept-Language': 'en' } }, { retries: 1, fetchImpl });
      const data = await res.json();
      return {
        lat: Number(lat),
        lon: Number(lon),
        name: data.address?.city || data.address?.town || data.address?.village || data.address?.county || 'Current Location',
        country: data.address?.country || '',
        countryCode: (data.address?.country_code || '').toUpperCase(),
        admin1: data.address?.state || ''
      };
    }
  };

  const WeatherProvider = {
    async getForecast(lat, lon, days = 14, { cache = defaultCache, fetchImpl } = {}) {
      const safeDays = Math.min(Math.max(Number(days) || 14, 1), 16);
      const cacheKey = `wx:${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}:${safeDays}`;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const params = [
        `latitude=${lat}`,
        `longitude=${lon}`,
        'current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility,dew_point_2m',
        'daily=sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,weather_code,wind_speed_10m_max,wind_direction_10m_dominant',
        'hourly=temperature_2m,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,relative_humidity_2m,uv_index,dew_point_2m,pressure_msl',
        'timezone=auto',
        `forecast_days=${safeDays}`
      ].join('&');
      const url = `https://api.open-meteo.com/v1/forecast?${params}`;
      const res = await fetchWithRetry(url, {}, { fetchImpl });
      const data = await res.json();
      data._fetchedAt = new Date().toISOString();
      data._provider = 'Open-Meteo Forecast API';
      cache.set(cacheKey, data, 5 * 60 * 1000);
      return data;
    },

    async getGridSnapshot(lats, lons, { fetchImpl } = {}) {
      const params = [
        `latitude=${lats.join(',')}`,
        `longitude=${lons.join(',')}`,
        'current=temperature_2m,precipitation,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m',
        'timezone=auto'
      ].join('&');
      const url = `https://api.open-meteo.com/v1/forecast?${params}`;
      const res = await fetchWithRetry(url, {}, { retries: 1, fetchImpl });
      const data = await res.json();
      return Array.isArray(data) ? data : [data];
    },

    async getHistorical(lat, lon, startDate, endDate, { cache = defaultCache, fetchImpl } = {}) {
      const cacheKey = `hist:${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}:${startDate}:${endDate}`;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const params = [
        `latitude=${lat}`,
        `longitude=${lon}`,
        `start_date=${startDate}`,
        `end_date=${endDate}`,
        'daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,wind_speed_10m_max,relative_humidity_2m_mean',
        'timezone=auto'
      ].join('&');
      const url = `https://archive-api.open-meteo.com/v1/archive?${params}`;
      const res = await fetchWithRetry(url, {}, { fetchImpl });
      const data = await res.json();
      data._fetchedAt = new Date().toISOString();
      data._provider = 'Open-Meteo Historical Weather API (ERA5 / IFS Reanalysis)';
      cache.set(cacheKey, data, 60 * 60 * 1000);
      return data;
    }
  };

  const AirQualityProvider = {
    async get(lat, lon, { cache = defaultCache, fetchImpl } = {}) {
      const cacheKey = `aqi:${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const params = [
        `latitude=${lat}`,
        `longitude=${lon}`,
        'current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,european_aqi,uv_index,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen',
        'hourly=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,european_aqi',
        'timezone=auto',
        'past_days=3',
        'forecast_days=2'
      ].join('&');
      const url = `https://air-quality-api.open-meteo.com/v1/air-quality?${params}`;
      const res = await fetchWithRetry(url, {}, { fetchImpl });
      const data = await res.json();
      data._fetchedAt = new Date().toISOString();
      data._provider = 'Open-Meteo Air Quality API (CAMS)';
      cache.set(cacheKey, data, 15 * 60 * 1000);
      return data;
    }
  };

  const RainViewerProvider = {
    async getFrames({ cache = defaultCache, fetchImpl } = {}) {
      const cacheKey = 'rainviewer:frames';
      const cached = cache.get(cacheKey);
      if (cached) return cached;
      const res = await fetchWithRetry('https://api.rainviewer.com/public/weather-maps.json', {}, { retries: 1, fetchImpl });
      const data = await res.json();
      const past = data?.radar?.past || [];
      const latest = past[past.length - 1] || null;
      const info = {
        host: data.host || 'https://tilecache.rainviewer.com',
        latest,
        frames: past,
        generated: data.generated ? new Date(data.generated * 1000).toISOString() : new Date().toISOString()
      };
      cache.set(cacheKey, info, 5 * 60 * 1000);
      return info;
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // HISTORICAL CLIMATE DATA PROCESSOR
  // ───────────────────────────────────────────────────────────────────────────
  const HistoricalProcessor = {
    process(data) {
      const daily = data?.daily;
      if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
        return null;
      }

      const times = daily.time;
      const tMax = daily.temperature_2m_max || [];
      const tMin = daily.temperature_2m_min || [];
      const tMean = daily.temperature_2m_mean || [];
      const precip = daily.precipitation_sum || [];
      const wind = daily.wind_speed_10m_max || [];
      const humidity = daily.relative_humidity_2m_mean || [];

      const monthlyMap = new Map();
      const annualMap = new Map();

      let highestTemp = { value: -Infinity, date: null };
      let lowestTemp = { value: Infinity, date: null };
      let wettestDay = { value: -Infinity, date: null };
      let windiestDay = { value: -Infinity, date: null };
      let humSum = 0;
      let humCount = 0;

      for (let i = 0; i < times.length; i++) {
        const d = times[i];
        const ym = d.slice(0, 7);
        const yr = d.slice(0, 4);
        const mx = tMax[i];
        const mn = tMin[i];
        const avg = tMean[i] != null ? tMean[i] : (mx != null && mn != null ? (mx + mn) / 2 : null);
        const pr = precip[i] ?? 0;
        const wn = wind[i] ?? 0;
        const hm = humidity[i];

        if (mx != null && mx > highestTemp.value) highestTemp = { value: mx, date: d };
        if (mn != null && mn < lowestTemp.value) lowestTemp = { value: mn, date: d };
        if (pr > wettestDay.value) wettestDay = { value: pr, date: d };
        if (wn > windiestDay.value) windiestDay = { value: wn, date: d };
        if (hm != null) { humSum += hm; humCount++; }

        if (!monthlyMap.has(ym)) {
          monthlyMap.set(ym, { ym, maxSum: 0, minSum: 0, meanSum: 0, count: 0, precipTotal: 0, humSum: 0, humCount: 0 });
        }
        const mObj = monthlyMap.get(ym);
        if (avg != null) {
          mObj.maxSum += mx ?? avg;
          mObj.minSum += mn ?? avg;
          mObj.meanSum += avg;
          mObj.count++;
        }
        mObj.precipTotal += pr;
        if (hm != null) { mObj.humSum += hm; mObj.humCount++; }

        if (!annualMap.has(yr)) {
          annualMap.set(yr, { year: yr, meanSum: 0, count: 0, precipTotal: 0 });
        }
        const yObj = annualMap.get(yr);
        if (avg != null) { yObj.meanSum += avg; yObj.count++; }
        yObj.precipTotal += pr;
      }

      const monthly = Array.from(monthlyMap.values()).map(m => ({
        month: m.ym,
        avgMax: m.count ? Number((m.maxSum / m.count).toFixed(1)) : null,
        avgMin: m.count ? Number((m.minSum / m.count).toFixed(1)) : null,
        avgMean: m.count ? Number((m.meanSum / m.count).toFixed(1)) : null,
        totalPrecip: Number(m.precipTotal.toFixed(1)),
        avgHumidity: m.humCount ? Number((m.humSum / m.humCount).toFixed(1)) : null
      }));

      const annual = Array.from(annualMap.values()).map(y => ({
        year: y.year,
        avgMean: y.count ? Number((y.meanSum / y.count).toFixed(1)) : null,
        totalPrecip: Number(y.precipTotal.toFixed(1))
      }));

      return {
        daysCount: times.length,
        monthly,
        annual,
        extremes: {
          highestTemp: highestTemp.date ? highestTemp : null,
          lowestTemp: lowestTemp.date ? lowestTemp : null,
          wettestDay: wettestDay.date ? wettestDay : null,
          windiestDay: windiestDay.date ? windiestDay : null,
          avgHumidity: humCount ? Number((humSum / humCount).toFixed(1)) : null
        }
      };
    },

    toCSV(data, loc, unitSystem = 'metric', windUnit = 'kmh') {
      const daily = data?.daily;
      if (!daily || !daily.time) return '';
      const tUnit = unitSystem === 'imperial' ? '°F' : '°C';
      const wUnit = windUnit === 'ms' ? 'm/s' : (windUnit === 'mph' ? 'mph' : 'km/h');
      const meta = [
        `# Location: ${loc?.name || 'Unknown'}${loc?.country ? ', ' + loc.country : ''}`,
        `# Coordinates: ${loc?.lat ?? ''}, ${loc?.lon ?? ''}`,
        `# Dataset: ${data._provider || 'Open-Meteo Historical Reanalysis (ERA5)'}`,
        `# Generated: ${new Date().toISOString()}`
      ];
      const header = [
        'Date',
        `Max Temp (${tUnit})`,
        `Min Temp (${tUnit})`,
        `Mean Temp (${tUnit})`,
        'Precipitation (mm)',
        `Max Wind (${wUnit})`,
        'Mean Humidity (%)'
      ];
      const rows = [header.join(',')];
      daily.time.forEach((d, i) => {
        const mx = Units.tempRaw(daily.temperature_2m_max?.[i], unitSystem);
        const mn = Units.tempRaw(daily.temperature_2m_min?.[i], unitSystem);
        const av = Units.tempRaw(daily.temperature_2m_mean?.[i], unitSystem);
        const pr = daily.precipitation_sum?.[i] ?? '';
        const wn = Units.windRaw(daily.wind_speed_10m_max?.[i], windUnit);
        const hm = daily.relative_humidity_2m_mean?.[i] ?? '';
        rows.push([d, mx ?? '', mn ?? '', av ?? '', pr, wn ?? '', hm].join(','));
      });
      return [...meta, ...rows].join('\n');
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // OFFICIAL ALERTS & FORECAST ADVISORIES ENGINE
  // ───────────────────────────────────────────────────────────────────────────
  const AlertsEngine = {
    async fetchOfficialAlerts(loc, { backendAvailable = false, fetchImpl } = {}) {
      if (!loc) return { status: 'unavailable', authority: 'None', reason: 'No location selected.', alerts: [] };
      const cc = (loc.countryCode || '').toUpperCase();
      const countryLower = (loc.country || '').toLowerCase();
      const isUS = cc === 'US' || countryLower.includes('united states');
      const isIndia = cc === 'IN' || countryLower === 'india';

      // 1. Official US National Weather Service (CORS-friendly, free, official)
      if (isUS) {
        try {
          const url = `https://api.weather.gov/alerts/active?point=${Number(loc.lat).toFixed(4)},${Number(loc.lon).toFixed(4)}`;
          const res = await fetchWithRetry(url, { headers: { 'Accept': 'application/geo+json' } }, { retries: 1, fetchImpl });
          const data = await res.json();
          const features = data.features || [];
          const alerts = features.map(f => {
            const p = f.properties || {};
            return {
              sourceType: 'official',
              category: p.event || 'Weather Advisory',
              severity: (p.severity || 'Moderate').toLowerCase(),
              area: p.areaDesc || loc.name,
              authority: p.senderName || 'NOAA National Weather Service',
              publishedAt: p.sent || p.effective || null,
              expiresAt: p.expires || p.ends || null,
              headline: p.headline || p.event || 'Official NWS Alert',
              description: p.description || 'See official NWS bulletin for details.',
              precautions: p.instruction || 'Follow guidance from local emergency management.'
            };
          });
          return {
            status: 'supported',
            authority: 'NOAA National Weather Service (api.weather.gov)',
            officialUrl: 'https://www.weather.gov/',
            alerts
          };
        } catch (err) {
          return {
            status: 'error',
            authority: 'NOAA National Weather Service',
            officialUrl: 'https://www.weather.gov/',
            reason: `Could not reach NWS alert API (${err.message}).`,
            alerts: []
          };
        }
      }

      // 2. India — check optional Node backend IMD proxy first, otherwise report CORS/link transparently
      if (isIndia && backendAvailable) {
        try {
          const res = await fetchWithRetry(`/api/alerts/imd?lat=${loc.lat}&lon=${loc.lon}&state=${encodeURIComponent(loc.admin1 || '')}`, {}, { retries: 0, fetchImpl });
          const data = await res.json();
          return data;
        } catch (err) {
          // Fall through to transparent status
        }
      }

      // 3. Global GDACS live disaster feed (Cyclones, Floods, Extreme Temp) near coordinates
      let gdacsAlerts = [];
      let gdacsStatus = 'checked';
      try {
        const res = await fetchWithRetry('https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?alertlevel=Orange;Red&limit=15', {}, { retries: 0, timeoutMs: 7000, fetchImpl });
        const data = await res.json();
        const features = data?.features || [];
        gdacsAlerts = features
          .filter(f => {
            const coords = f.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return false;
            const dLat = Math.abs(coords[1] - loc.lat);
            const dLon = Math.abs(coords[0] - loc.lon);
            return dLat <= 6 && dLon <= 6; // within ~650km regional watch radius
          })
          .map(f => {
            const p = f.properties || {};
            const typeMap = { TC: 'Cyclone', FL: 'Flooding', DR: 'Drought / Heat', WF: 'Wildfire', VO: 'Volcanic', EQ: 'Earthquake' };
            return {
              sourceType: 'official',
              category: typeMap[p.eventtype] || p.eventtype || 'Severe Event',
              severity: (p.alertlevel || 'Orange').toLowerCase() === 'red' ? 'severe' : 'moderate',
              area: p.country || loc.country || 'Regional Zone',
              authority: 'GDACS (UN / European Commission)',
              publishedAt: p.fromdate || null,
              expiresAt: p.todate || null,
              headline: p.name || p.htmldescription || `${typeMap[p.eventtype] || 'Regional'} Alert`,
              description: p.description || `GDACS ${p.alertlevel || ''} alert within regional radius of ${loc.name}.`,
              precautions: 'Monitor national meteorological bulletins and local civil defense updates.',
              url: p.url?.report || 'https://www.gdacs.org/'
            };
          });
      } catch (e) {
        gdacsStatus = 'unavailable';
      }

      if (isIndia) {
        return {
          status: 'partial',
          authority: 'India Meteorological Department (IMD) & NDMA SACHET + GDACS',
          officialUrl: 'https://mausam.imd.gov.in/',
          secondaryUrl: 'https://sachet.ndma.gov.in/',
          reason: backendAvailable
            ? 'IMD live bulletin proxy returned no parseable active warning for this district; showing GDACS regional cyclone/flood check.'
            : 'Direct browser requests to IMD (mausam.imd.gov.in) are blocked by browser CORS policy in static mode. Run the AtmosIQ Node server (`npm start`) for server-side IMD bulletin lookup or inspect the official IMD / NDMA SACHET links below. Absence of displayed warnings does NOT guarantee the area is alert-free.',
          alerts: gdacsAlerts,
          gdacsStatus
        };
      }

      return {
        status: gdacsStatus === 'checked' ? 'partial' : 'unavailable',
        authority: 'GDACS Global Hazards + WMO Severe Weather Information Centre',
        officialUrl: 'https://severeweather.wmo.int/',
        reason: `National meteorological CAP warning APIs are not directly integrated for ${loc.country || 'this region'} in browser-only mode. GDACS regional cyclone/flood checks are active, and official WMO links are provided. Do not assume an area is safe if local alerts are unsupported.`,
        alerts: gdacsAlerts,
        gdacsStatus
      };
    },

    evaluateForecastAdvisories(weatherData, loc, unitSystem = 'metric', windUnit = 'kmh') {
      if (!weatherData || !weatherData.daily) return [];
      const daily = weatherData.daily;
      const current = weatherData.current || {};
      const advisories = [];
      const area = loc ? `${loc.name}${loc.country ? ', ' + loc.country : ''}` : 'Selected Location';

      for (let i = 0; i < Math.min(daily.time.length, 7); i++) {
        const dateStr = daily.time[i];
        const tMax = daily.temperature_2m_max[i];
        const tMin = daily.temperature_2m_min[i];
        const precip = daily.precipitation_sum[i] ?? 0;
        const wind = daily.wind_speed_10m_max[i] ?? 0;
        const code = daily.weather_code[i];
        const dayLabel = i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : dateStr);

        if (tMax >= 40) {
          advisories.push({
            category: 'Heatwave', icon: '🌡️', severity: 'danger',
            title: `Extreme Heat Threshold — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `Forecast high reaches ${Units.tempStr(tMax, unitSystem)}.`,
            precautions: 'Avoid outdoor exertion between 11:00–16:00, hydrate frequently, and check on vulnerable individuals.'
          });
        } else if (tMax >= 35) {
          advisories.push({
            category: 'Heatwave', icon: '☀️', severity: 'warning',
            title: `High Temperature Advisory — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `Forecast high of ${Units.tempStr(tMax, unitSystem)}.`,
            precautions: 'Stay hydrated and take shaded breaks during midday.'
          });
        }

        if (tMin <= 0) {
          advisories.push({
            category: 'Cold Wave', icon: '🥶', severity: tMin <= -10 ? 'danger' : 'warning',
            title: `${tMin <= -10 ? 'Severe Cold Wave' : 'Freeze Threshold'} — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `Forecast low drops to ${Units.tempStr(tMin, unitSystem)}.`,
            precautions: 'Dress in insulated layers, protect exposed pipes, and watch for black ice.'
          });
        }

        if (precip >= 50) {
          advisories.push({
            category: 'Heavy Rainfall / Flooding Risk', icon: '🌊', severity: 'danger',
            title: `Heavy Rainfall Threshold — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `${precip.toFixed(1)} mm total precipitation forecast, increasing localized waterlogging or flash flood risk.`,
            precautions: 'Avoid flooded underpasses, monitor drainage conditions, and delay non-essential travel.'
          });
        } else if (precip >= 20) {
          advisories.push({
            category: 'Heavy Rainfall', icon: '🌧️', severity: 'warning',
            title: `Significant Rainfall — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `${precip.toFixed(1)} mm rain forecast.`,
            precautions: 'Carry waterproof gear and allow extra travel time.'
          });
        }

        if (wind >= 65) {
          advisories.push({
            category: 'Strong Winds / Gale', icon: '🌪️', severity: 'danger',
            title: `Severe Wind Threshold — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `Maximum wind speeds forecast up to ${Units.windStr(wind, windUnit)}.`,
            precautions: 'Secure loose outdoor items, watch for fallen branches, and avoid exposed elevated roads.'
          });
        } else if (wind >= 40) {
          advisories.push({
            category: 'Strong Winds', icon: '💨', severity: 'warning',
            title: `Wind Advisory — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `Winds forecast up to ${Units.windStr(wind, windUnit)}.`,
            precautions: 'Exercise caution when driving high-profile vehicles.'
          });
        }

        if ([95, 96, 99].includes(code)) {
          advisories.push({
            category: 'Thunderstorms', icon: '⛈️', severity: 'danger',
            title: `Thunderstorm Activity — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `Convective thunderstorm weather code (${getWMO(code).desc}) forecast.`,
            precautions: 'Seek enclosed shelter during lightning, avoid open fields and tall isolated trees.'
          });
        }

        if ([71, 73, 75, 77, 85, 86].includes(code)) {
          advisories.push({
            category: 'Snowstorms', icon: '❄️', severity: code === 75 || code === 86 ? 'danger' : 'warning',
            title: `Snowfall Advisory — ${dayLabel}`,
            area, authority: 'AtmosIQ Forecast Threshold Engine (Open-Meteo)',
            publishedAt: weatherData._fetchedAt || new Date().toISOString(),
            expiresAt: `${dateStr}T23:59`,
            description: `${getWMO(code).desc} expected.`,
            precautions: 'Prepare winter traction gear and check visibility before travelling.'
          });
        }
      }

      if ((current.visibility ?? 10000) < 1000) {
        advisories.push({
          category: 'Low Visibility', icon: '🌫️', severity: 'warning',
          title: 'Dense Fog / Low Visibility Now',
          area, authority: 'AtmosIQ Current Conditions Monitor',
          publishedAt: weatherData._fetchedAt || new Date().toISOString(),
          expiresAt: 'Until visibility improves',
          description: `Current visibility is ${Units.visStr(current.visibility, unitSystem)}.`,
          precautions: 'Use low-beam fog lights and maintain safe following distances.'
        });
      }

      return advisories;
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // NOTIFICATION RULES EVALUATOR
  // ───────────────────────────────────────────────────────────────────────────
  const NotificationRules = {
    evaluate(weatherData, loc, prefs, unitSystem = 'metric') {
      if (!weatherData || !weatherData.daily || !prefs) return [];
      const triggers = [];
      const d0 = weatherData.daily;
      const cur = weatherData.current || {};
      const city = loc?.name || 'your city';

      const todayRainProb = d0.precipitation_probability_max?.[0] ?? 0;
      const todayPrecip = d0.precipitation_sum?.[0] ?? 0;
      const tMax = d0.temperature_2m_max?.[0];
      const tMin = d0.temperature_2m_min?.[0];
      const code = d0.weather_code?.[0];

      if (prefs.rain && todayRainProb >= 60) {
        triggers.push({
          type: 'rain',
          title: `Rain Expected in ${city}`,
          body: `${todayRainProb}% chance of rain today (${todayPrecip.toFixed(1)} mm expected).`
        });
      }
      if (prefs.heavyRain && todayPrecip >= 30) {
        triggers.push({
          type: 'heavyRain',
          title: `Heavy Rain Alert: ${city}`,
          body: `${todayPrecip.toFixed(1)} mm total rainfall forecast today.`
        });
      }
      if (prefs.tempThreshold) {
        if (tMax != null && tMax >= Number(prefs.tempHighC ?? 35)) {
          triggers.push({
            type: 'tempHigh',
            title: `High Temperature Threshold: ${city}`,
            body: `Today's high (${Units.tempStr(tMax, unitSystem)}) exceeds your ${Units.tempStr(prefs.tempHighC, unitSystem)} limit.`
          });
        }
        if (tMin != null && tMin <= Number(prefs.tempLowC ?? 5)) {
          triggers.push({
            type: 'tempLow',
            title: `Low Temperature Threshold: ${city}`,
            body: `Today's low (${Units.tempStr(tMin, unitSystem)}) is at or below ${Units.tempStr(prefs.tempLowC, unitSystem)}.`
          });
        }
      }
      if (prefs.severe && ([95, 96, 99, 82].includes(code) || (d0.wind_speed_10m_max?.[0] ?? 0) >= 60)) {
        triggers.push({
          type: 'severe',
          title: `Severe Weather Condition in ${city}`,
          body: `Forecast indicates ${getWMO(code).desc} with peak wind ${Math.round(d0.wind_speed_10m_max?.[0] ?? 0)} km/h.`
        });
      }
      if (prefs.dailySummary) {
        triggers.push({
          type: 'dailySummary',
          title: `Daily Weather Summary — ${city}`,
          body: `Now ${Units.tempStr(cur.temperature_2m, unitSystem)} (${getWMO(cur.weather_code, cur.is_day === 1).desc}). High ${Units.tempStr(tMax, unitSystem)} / Low ${Units.tempStr(tMin, unitSystem)}.`
        });
      }
      return triggers;
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // AI ASSISTANT CONTEXT & SMART ENGINE
  // ───────────────────────────────────────────────────────────────────────────
  const AssistantEngine = {
    buildContext(weather, loc, aqi, unitSystem = 'metric', windUnit = 'kmh') {
      if (!weather || !loc) {
        return { hasData: false, summaryText: 'No city is currently loaded.' };
      }
      const c = weather.current || {};
      const d = weather.daily || {};
      const wmo = getWMO(c.weather_code, c.is_day === 1);
      const aqiVal = aqi?.current?.european_aqi;
      const aqiCat = aqiVal != null ? getAQICategory(aqiVal) : null;

      const dailyLines = (d.time || []).slice(0, 7).map((date, i) =>
        `${date}: ${getWMO(d.weather_code[i]).desc}, High ${Units.tempStr(d.temperature_2m_max[i], unitSystem)}, Low ${Units.tempStr(d.temperature_2m_min[i], unitSystem)}, Rain prob ${d.precipitation_probability_max[i] ?? 0}%, Precip ${(d.precipitation_sum[i] ?? 0).toFixed(1)} mm`
      ).join('\n');

      const summaryText = [
        `Location: ${loc.name}${loc.admin1 ? ', ' + loc.admin1 : ''}${loc.country ? ', ' + loc.country : ''}`,
        `Coordinates: ${Units.formatCoords(loc.lat, loc.lon)} | Timezone: ${weather.timezone || 'UTC'}`,
        `Data Last Updated: ${weather._fetchedAt || 'Unknown'} (Source: ${weather._provider || 'Open-Meteo'})`,
        `Current Conditions (${c.time || 'now'} local): ${wmo.desc}, Temp ${Units.tempStr(c.temperature_2m, unitSystem)} (Feels like ${Units.tempStr(c.apparent_temperature, unitSystem)}), Humidity ${c.relative_humidity_2m}%, Wind ${Units.windStr(c.wind_speed_10m, windUnit)} ${Units.windDirection(c.wind_direction_10m)}, Pressure ${Units.pressureStr(c.pressure_msl)}, Visibility ${Units.visStr(c.visibility, unitSystem)}, UV ${c.uv_index ?? '–'}, Cloud cover ${c.cloud_cover}%`,
        aqiCat ? `Air Quality: European AQI ${Math.round(aqiVal)} (${aqiCat.label}) — PM2.5 ${aqi.current.pm2_5 ?? '–'} ug/m3, PM10 ${aqi.current.pm10 ?? '–'} ug/m3` : 'Air Quality: Not loaded',
        `7-Day Forecast:\n${dailyLines}`
      ].join('\n');

      return { hasData: true, updatedAt: weather._fetchedAt, summaryText };
    },

    parseCityComparisonQuery(question) {
      const m = String(question || '').match(/compare(?:\s+weather)?(?:\s+between|\s+in)?\s+([a-zA-Z\s.-]+?)\s+(?:and|vs\.?|versus|with)\s+([a-zA-Z\s.-]+)/i);
      if (!m) return null;
      return {
        city1: m[1].replace(/[?.,!]+$/, '').trim(),
        city2: m[2].replace(/[?.,!]+$/, '').trim()
      };
    },

    async answer(question, { weather, loc, aqi, unitSystem = 'metric', windUnit = 'kmh', geocoder = GeocodingProvider, weatherApi = WeatherProvider, fetchImpl } = {}) {
      const q = String(question || '').trim();
      const qLower = q.toLowerCase();

      // 1. Live City Comparison (even without Gemini key!)
      const cmp = this.parseCityComparisonQuery(q);
      if (cmp) {
        try {
          const [g1, g2] = await Promise.all([
            geocoder.search(cmp.city1, { fetchImpl }),
            geocoder.search(cmp.city2, { fetchImpl })
          ]);
          if (!g1.length || !g2.length) {
            return `I couldn't find geocoding matches for both "${cmp.city1}" and "${cmp.city2}". Please check the city names and try again.`;
          }
          const [l1, l2] = [g1[0], g2[0]];
          const [w1, w2] = await Promise.all([
            weatherApi.getForecast(l1.lat, l1.lon, 7, { fetchImpl }),
            weatherApi.getForecast(l2.lat, l2.lon, 7, { fetchImpl })
          ]);
          const c1 = w1.current, c2 = w2.current;
          const m1 = getWMO(c1.weather_code, c1.is_day === 1);
          const m2 = getWMO(c2.weather_code, c2.is_day === 1);
          return [
            `📊 **Live City Comparison: ${l1.name} vs ${l2.name}**`,
            `• **${l1.name}, ${l1.country}**: ${m1.icon} ${m1.desc}, **${Units.tempStr(c1.temperature_2m, unitSystem)}** (feels like ${Units.tempStr(c1.apparent_temperature, unitSystem)}), Humidity ${c1.relative_humidity_2m}%, Wind ${Units.windStr(c1.wind_speed_10m, windUnit)}, UV ${c1.uv_index ?? '–'}`,
            `• **${l2.name}, ${l2.country}**: ${m2.icon} ${m2.desc}, **${Units.tempStr(c2.temperature_2m, unitSystem)}** (feels like ${Units.tempStr(c2.apparent_temperature, unitSystem)}), Humidity ${c2.relative_humidity_2m}%, Wind ${Units.windStr(c2.wind_speed_10m, windUnit)}, UV ${c2.uv_index ?? '–'}`,
            `• **Tomorrow's Rain Chance**: ${l1.name} ${w1.daily.precipitation_probability_max[1] ?? 0}% vs ${l2.name} ${w2.daily.precipitation_probability_max[1] ?? 0}%`,
            `\n*Note: Forecasts reflect model uncertainty and were retrieved at ${new Date(w1._fetchedAt).toLocaleTimeString()}.*`
          ].join('\n');
        } catch (err) {
          return `I encountered an error comparing ${cmp.city1} and ${cmp.city2}: ${err.message}.`;
        }
      }

      // 2. Meteorological science questions (do not require a city to be loaded)
      if ((qLower.includes('humidity') && (qLower.includes('feel') || qLower.includes('higher') || qLower.includes('hot'))) || qLower.includes('heat index')) {
        const curHum = weather?.current?.relative_humidity_2m;
        const prefix = curHum != null && loc ? `In **${loc.name}**, humidity is currently **${curHum}%** (feels like ${Units.tempStr(weather.current.apparent_temperature, unitSystem)} vs actual ${Units.tempStr(weather.current.temperature_2m, unitSystem)}).\n\n` : '';
        return `${prefix}🌡️ **Why Humidity Makes Temperature Feel Higher:**\nYour body cools itself primarily by evaporating sweat from your skin. When relative humidity is high, the air already holds a large fraction of the water vapor it can carry at that temperature, so sweat evaporates much more slowly. Because less heat is carried away by evaporation, your body retains heat and perceives the air as significantly warmer than the thermometer reading (the **apparent temperature** or heat index).`;
      }

      if (qLower.includes('precipitation') && qLower.includes('rainfall')) {
        return `🌧️ **Precipitation vs. Rainfall:**\n• **Precipitation** is the umbrella term for *any* water (liquid or frozen) that condenses in the atmosphere and falls to the Earth's surface under gravity — this includes rain, drizzle, snow, sleet, graupel, and hail.\n• **Rainfall** specifically refers to **liquid** precipitation falling as water droplets.\n\nIn AtmosIQ, precipitation totals (mm) represent total liquid water equivalent across all forms.`;
      }

      if (!weather || !loc) {
        return 'Please search for or select a city on the Dashboard first so I can answer with real, timestamped weather data for your location! (I can also explain weather science like humidity or precipitation anytime.)';
      }

      const c = weather.current;
      const d = weather.daily;
      const wmo = getWMO(c.weather_code, c.is_day === 1);
      const updated = weather._fetchedAt ? new Date(weather._fetchedAt).toLocaleTimeString() : 'just now';

      // 3. Historical rainfall pattern (live fetch from Open-Meteo Archive!)
      if (qLower.includes('historical') && (qLower.includes('rain') || qLower.includes('precip') || qLower.includes('pattern') || qLower.includes('climate'))) {
        try {
          const end = new Date(Date.now() - 6 * 86400000);
          const start = new Date(end);
          start.setFullYear(end.getFullYear() - 1);
          const hist = await weatherApi.getHistorical(loc.lat, loc.lon, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), { fetchImpl });
          const proc = HistoricalProcessor.process(hist);
          if (proc && proc.monthly.length) {
            const totalRain = proc.monthly.reduce((acc, m) => acc + m.totalPrecip, 0);
            const wettestMonth = proc.monthly.reduce((best, m) => (m.totalPrecip > best.totalPrecip ? m : best), proc.monthly[0]);
            const driestMonth = proc.monthly.reduce((best, m) => (m.totalPrecip < best.totalPrecip ? m : best), proc.monthly[0]);
            return `📈 **Historical Rainfall Pattern for ${loc.name} (Past 12 Months Reanalysis):**\n• **Total Annual Rainfall**: ${totalRain.toFixed(1)} mm\n• **Wettest Month**: ${wettestMonth.month} (${wettestMonth.totalPrecip} mm)\n• **Driest Month**: ${driestMonth.month} (${driestMonth.totalPrecip} mm)\n• **Wettest Single Day**: ${proc.extremes.wettestDay?.date || '–'} (${proc.extremes.wettestDay?.value?.toFixed(1) ?? '–'} mm)\n\n*Source: Open-Meteo ERA5 Reanalysis (${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}), not direct rain-gauge station observations.*`;
          }
        } catch (err) {
          return `I tried retrieving historical rainfall data for ${loc.name} but encountered an error (${err.message}). Try the Climate Analytics tab for custom date ranges.`;
        }
      }

      // 4. Tomorrow's rain / forecast
      if (qLower.includes('rain') && qLower.includes('tomorrow')) {
        const prob = d.precipitation_probability_max[1] ?? 0;
        const mm = d.precipitation_sum[1] ?? 0;
        const tWmo = getWMO(d.weather_code[1]);
        const uncertainty = prob >= 70 ? 'likely, though exact timing and intensity can shift' : prob >= 35 ? 'possible, so keep flexible plans' : 'unlikely based on current forecast runs';
        return `🌦️ **Tomorrow's Rain Outlook for ${loc.name}** *(data updated ${updated})*:\nPrecipitation is **${uncertainty}**: **${prob}% probability** with an estimated **${mm.toFixed(1)} mm** total (${tWmo.desc}, High ${Units.tempStr(d.temperature_2m_max[1], unitSystem)} / Low ${Units.tempStr(d.temperature_2m_min[1], unitSystem)}).\n\n*Limitation: Weather forecasts carry inherent uncertainty and are not guarantees.*`;
      }

      // 5. Outdoor activities (today or tomorrow)
      if (qLower.includes('outdoor') || qLower.includes('activity') || qLower.includes('activities') || qLower.includes('exercise')) {
        const isTomorrow = qLower.includes('tomorrow');
        const idx = isTomorrow ? 1 : 0;
        const dayLabel = isTomorrow ? 'Tomorrow' : 'Today';
        const prob = d.precipitation_probability_max[idx] ?? 0;
        const uv = d.uv_index_max[idx] ?? 0;
        const wind = d.wind_speed_10m_max[idx] ?? 0;
        const code = d.weather_code[idx];
        const desc = getWMO(code).desc;
        if ([95, 96, 99].includes(code)) {
          return `⛈️ **${dayLabel} in ${loc.name} (${desc}):** Not ideal for outdoor activities due to thunderstorm risk. Consider indoor plans. *(Updated ${updated})*`;
        }
        if (prob >= 65) {
          return `🌧️ **${dayLabel} in ${loc.name} (${desc}):** Rain probability is **${prob}%** (${(d.precipitation_sum[idx] ?? 0).toFixed(1)} mm expected). Outdoor plans may face interruptions — bring waterproof gear or choose a dry window. *(Updated ${updated})*`;
        }
        return `🏃 **${dayLabel} in ${loc.name}:** Conditions look generally favorable (**${desc}**, High ${Units.tempStr(d.temperature_2m_max[idx], unitSystem)}, Rain chance ${prob}%, Max wind ${Units.windStr(wind, windUnit)}, Max UV ${uv.toFixed(1)} — ${Units.uvLabel(uv)}). ${uv >= 6 ? 'Use sun protection during midday.' : ''} *(Updated ${updated})*`;
      }

      // 6. UV Index explanation
      if (qLower.includes('uv')) {
        const uv = c.uv_index ?? d.uv_index_max?.[0] ?? 0;
        const lvl = Units.uvLabel(uv);
        return `☀️ **UV Index in ${loc.name}:** Currently **${uv.toFixed(1)} (${lvl})** *(updated ${updated})*.\nThe UV Index measures ultraviolet radiation strength at the surface (0–2 Low, 3–5 Moderate, 6–7 High, 8–10 Very High, 11+ Extreme). ${uv >= 6 ? 'Wear SPF 30+ sunscreen, UV-blocking sunglasses, and seek shade around solar noon.' : uv >= 3 ? 'Sunscreen and sunglasses are recommended for extended midday exposure.' : 'Minimal sun protection is needed right now.'}`;
      }

      // 7. Air quality
      if (qLower.includes('air') || qLower.includes('aqi') || qLower.includes('pollution')) {
        const val = aqi?.current?.european_aqi;
        if (val == null) return `Air quality data for ${loc.name} is not currently available.`;
        const cat = getAQICategory(val);
        return `💨 **Air Quality in ${loc.name}** *(CAMS / Open-Meteo)*:\nEuropean AQI is **${Math.round(val)} (${cat.label})** — PM2.5: ${aqi.current.pm2_5 ?? '–'} µg/m³, PM10: ${aqi.current.pm10 ?? '–'} µg/m³.\n${cat.msg}`;
      }

      // 8. Simple language explanation of current weather
      return `🌤️ **Current Weather in ${loc.name}, ${loc.country}** *(updated ${updated})*:\nRight now it is **${wmo.desc}** at **${Units.tempStr(c.temperature_2m, unitSystem)}**, and it feels like **${Units.tempStr(c.apparent_temperature, unitSystem)}**. Humidity is **${c.relative_humidity_2m}%**, winds are blowing at **${Units.windStr(c.wind_speed_10m, windUnit)} ${Units.windDirection(c.wind_direction_10m)}**, visibility is **${Units.visStr(c.visibility, unitSystem)}**, and the UV index is **${(c.uv_index ?? 0).toFixed(1)} (${Units.uvLabel(c.uv_index ?? 0)})**.\n\n*Tip: Ask me to compare two cities (e.g. "Compare weather in Visakhapatnam and Hyderabad"), check tomorrow's rain, or explain historical rainfall patterns!*`;
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // REPORT GENERATOR (Daily, Weekly, Comparison, Printable HTML)
  // ───────────────────────────────────────────────────────────────────────────
  const ReportGenerator = {
    buildDailyReport(weather, loc, aqi, unitSystem = 'metric', windUnit = 'kmh') {
      if (!weather || !loc) return null;
      const c = weather.current;
      const d = weather.daily;
      const wmo = getWMO(c.weather_code, c.is_day === 1);
      return {
        type: 'Daily Weather Report',
        title: `Daily Weather Report — ${loc.name}${loc.country ? ', ' + loc.country : ''}`,
        location: `${loc.name}${loc.admin1 ? ', ' + loc.admin1 : ''}${loc.country ? ', ' + loc.country : ''}`,
        coordinates: Units.formatCoords(loc.lat, loc.lon),
        timezone: weather.timezone || 'UTC',
        dateRange: d.time[0],
        source: `${weather._provider || 'Open-Meteo'}${aqi ? ' & Open-Meteo Air Quality (CAMS)' : ''}`,
        units: `${unitSystem === 'imperial' ? 'Imperial (°F, mi, in)' : 'Metric (°C, km, mm)'} | Wind: ${windUnit}`,
        generatedAt: new Date().toISOString(),
        summary: [
          { label: 'Current Temperature', value: Units.tempStr(c.temperature_2m, unitSystem) },
          { label: 'Feels Like', value: Units.tempStr(c.apparent_temperature, unitSystem) },
          { label: 'Condition', value: `${wmo.icon} ${wmo.desc}` },
          { label: 'Today High / Low', value: `${Units.tempStr(d.temperature_2m_max[0], unitSystem)} / ${Units.tempStr(d.temperature_2m_min[0], unitSystem)}` },
          { label: 'Humidity', value: `${c.relative_humidity_2m}%` },
          { label: 'Wind', value: `${Units.windStr(c.wind_speed_10m, windUnit)} ${Units.windDirection(c.wind_direction_10m)}` },
          { label: 'Pressure', value: Units.pressureStr(c.pressure_msl) },
          { label: 'Visibility', value: Units.visStr(c.visibility, unitSystem) },
          { label: 'UV Index', value: `${(c.uv_index ?? 0).toFixed(1)} (${Units.uvLabel(c.uv_index ?? 0)})` },
          { label: 'Sunrise / Sunset', value: `${Units.formatLocalWallTime(d.sunrise[0])} / ${Units.formatLocalWallTime(d.sunset[0])}` },
          { label: 'European AQI', value: aqi?.current?.european_aqi != null ? `${Math.round(aqi.current.european_aqi)} (${getAQICategory(aqi.current.european_aqi).label})` : 'Unavailable' }
        ]
      };
    },

    buildWeeklyReport(weather, loc, unitSystem = 'metric', windUnit = 'kmh') {
      if (!weather || !loc) return null;
      const d = weather.daily;
      const days = d.time.slice(0, 7).map((date, i) => ({
        date,
        condition: `${getWMO(d.weather_code[i]).icon} ${getWMO(d.weather_code[i]).desc}`,
        high: Units.tempStr(d.temperature_2m_max[i], unitSystem),
        low: Units.tempStr(d.temperature_2m_min[i], unitSystem),
        rainProb: `${d.precipitation_probability_max[i] ?? 0}%`,
        precip: Units.precipStr(d.precipitation_sum[i], unitSystem),
        wind: Units.windStr(d.wind_speed_10m_max[i], windUnit),
        uv: (d.uv_index_max[i] ?? 0).toFixed(1)
      }));
      return {
        type: '7-Day Weekly Summary',
        title: `Weekly Weather Summary — ${loc.name}${loc.country ? ', ' + loc.country : ''}`,
        location: `${loc.name}${loc.admin1 ? ', ' + loc.admin1 : ''}${loc.country ? ', ' + loc.country : ''}`,
        coordinates: Units.formatCoords(loc.lat, loc.lon),
        timezone: weather.timezone || 'UTC',
        dateRange: `${d.time[0]} to ${d.time[Math.min(6, d.time.length - 1)]}`,
        source: weather._provider || 'Open-Meteo Forecast API',
        units: `${unitSystem === 'imperial' ? 'Imperial (°F, mi, in)' : 'Metric (°C, km, mm)'} | Wind: ${windUnit}`,
        generatedAt: new Date().toISOString(),
        rows: days
      };
    }
  };

  return {
    WMO_CODES,
    getWMO,
    AQI_CATEGORIES,
    getAQICategory,
    Units,
    CacheManager,
    fetchWithRetry,
    createStorage,
    GeocodingProvider,
    WeatherProvider,
    AirQualityProvider,
    RainViewerProvider,
    HistoricalProcessor,
    AlertsEngine,
    NotificationRules,
    AssistantEngine,
    ReportGenerator
  };
}));
