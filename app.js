/* ═══════════════════════════════════════════════════════════════════════════
   AtmosIQ – app.js
   UI Controllers, Interactive Map Layers, Charts, Assistant, Reports & Events
   Uses AtmosCore (core.js) for modular providers, units, climate & alert logic.
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

const Core = window.AtmosCore;
const Storage = Core.createStorage();
const Units = Core.Units;

const CONFIG = {
  units: 'metric',    // 'metric' | 'imperial'
  windUnit: 'kmh',    // 'kmh' | 'mph' | 'ms'
  theme: 'dark',
  sessionGeminiKey: '', // Memory-only; NEVER persisted to localStorage
  backendAvailable: false,
  backendAiConfigured: false,
  dashDays: 7,
  forecastDays: 7,
  version: '2.0.0'
};

const STATE = {
  currentLocation: null,
  weatherData: null,
  airQualityData: null,
  forecastCharts: {},
  climateCharts: {},
  compareChart: null,
  aqiChart: null,
  map: null,
  mapLayers: {},
  activeMapLayer: 'none',
  chatHistory: [],
  currentReport: null,
  selectedCompareKeys: new Set()
};

// ───────────────────────────────────────────────────────────────────────────
// SECURITY: Escape HTML for user/API strings before inserting into DOM
// ───────────────────────────────────────────────────────────────────────────
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, type = 'info') {
  const toastEl = document.getElementById('atmosToast');
  const body = document.getElementById('toastBody');
  if (!toastEl || !body) return;
  body.textContent = msg;
  toastEl.style.borderLeftColor =
    type === 'success' ? 'var(--success)' :
    type === 'error' ? 'var(--danger)' : 'var(--accent)';
  new bootstrap.Toast(toastEl, { delay: 3500 }).show();
}

// Global error boundary
window.addEventListener('error', (e) => {
  const banner = document.getElementById('globalErrorBanner');
  const txt = document.getElementById('globalErrorText');
  if (banner && txt) {
    txt.textContent = `Application error: ${e.message || 'Unexpected issue'}`;
    banner.classList.remove('d-none');
  }
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('Unhandled promise rejection:', e.reason);
});

// ───────────────────────────────────────────────────────────────────────────
// THEME MANAGER
// ───────────────────────────────────────────────────────────────────────────
const ThemeManager = {
  apply(theme) {
    CONFIG.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', CONFIG.theme);
    const icon = document.getElementById('themeIcon');
    if (icon) icon.className = CONFIG.theme === 'dark' ? 'bi bi-moon-stars-fill' : 'bi bi-sun-fill';
    document.querySelectorAll('[data-theme-opt]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeOpt === CONFIG.theme);
    });
    const s = Storage.settings.load();
    s.theme = CONFIG.theme;
    Storage.settings.save(s);
    // Re-render charts so grid/tick contrast updates cleanly
    if (STATE.weatherData && document.getElementById('tab-forecast')?.classList.contains('active')) {
      ForecastController.render(STATE.weatherData);
    }
  },
  toggle() {
    this.apply(CONFIG.theme === 'dark' ? 'light' : 'dark');
  }
};

function chartThemeColors() {
  const isLight = CONFIG.theme === 'light';
  return {
    tick: isLight ? '#475569' : '#94a3b8',
    grid: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.06)'
  };
}

// ───────────────────────────────────────────────────────────────────────────
// TAB NAVIGATION
// ───────────────────────────────────────────────────────────────────────────
function switchTab(tabId) {
  document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.remove('active');
    t.setAttribute('aria-selected', 'false');
  });
  document.querySelectorAll('.mobile-nav-link').forEach(t => t.classList.remove('active'));

  const section = document.getElementById(`tab-${tabId}`);
  if (section) section.classList.add('active');

  document.querySelectorAll(`[data-tab="${tabId}"]`).forEach(el => {
    el.classList.add('active');
    if (el.getAttribute('role') === 'tab') el.setAttribute('aria-selected', 'true');
  });

  if (tabId === 'maps') {
    MapsController.ensureMap();
    setTimeout(() => STATE.map?.invalidateSize(), 120);
  }
  if (tabId === 'forecast' && STATE.weatherData) ForecastController.render(STATE.weatherData);
  if (tabId === 'locations') LocationsController.render();
  if (tabId === 'airquality' && STATE.airQualityData) AirQualityController.render(STATE.airQualityData);
  if (tabId === 'alerts' && STATE.weatherData) AlertsController.renderAll(STATE.weatherData, STATE.currentLocation);
  if (tabId === 'climate') ClimateController.initDates();
  if (tabId === 'reports') ReportsController.init();
}

// ───────────────────────────────────────────────────────────────────────────
// SEARCH AUTOCOMPLETE HELPER
// ───────────────────────────────────────────────────────────────────────────
function setupSearch(inputId, suggestionsId, onSelect) {
  const input = document.getElementById(inputId);
  const sugg = document.getElementById(suggestionsId);
  if (!input || !sugg) return;

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { sugg.classList.remove('show'); return; }
    timer = setTimeout(async () => {
      try {
        const results = await Core.GeocodingProvider.search(q);
        renderSuggestions(sugg, results, (loc) => {
          input.value = [loc.name, loc.admin1, loc.country].filter(Boolean).join(', ');
          sugg.classList.remove('show');
          onSelect(loc);
        });
      } catch (e) {
        sugg.innerHTML = '<div class="suggestion-item text-muted">Search unavailable — check connection</div>';
        sugg.classList.add('show');
      }
    }, 300);
  });

  input.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = sugg.querySelector('.suggestion-item[data-lat]');
      if (first) {
        first.click();
        return;
      }
      const q = input.value.trim();
      if (q.length >= 2) {
        try {
          const results = await Core.GeocodingProvider.search(q);
          if (results.length > 0) {
            sugg.classList.remove('show');
            onSelect(results[0]);
          } else {
            showToast(`No matching locations found for "${q}".`, 'error');
          }
        } catch (err) {
          showToast('Location search failed.', 'error');
        }
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (!sugg.contains(e.target) && e.target !== input) sugg.classList.remove('show');
  });
}

function renderSuggestions(container, results, onSelect) {
  if (!results || results.length === 0) {
    container.innerHTML = '<div class="suggestion-item text-muted">No matching cities found</div>';
    container.classList.add('show');
    return;
  }
  container.innerHTML = results.map((r, idx) => `
    <div class="suggestion-item" role="option" data-idx="${idx}" data-lat="${r.lat}">
      <i class="bi bi-geo-alt"></i>
      <span>${esc(r.name)}${r.admin1 ? ', ' + esc(r.admin1) : ''}</span>
      <span class="suggestion-country">${esc(r.country)}</span>
    </div>
  `).join('');
  container.classList.add('show');

  container.querySelectorAll('.suggestion-item[data-idx]').forEach(el => {
    el.addEventListener('click', () => {
      const loc = results[parseInt(el.dataset.idx, 10)];
      if (loc) onSelect(loc);
    });
  });
}

// ───────────────────────────────────────────────────────────────────────────
// LOAD WEATHER PIPELINE
// ───────────────────────────────────────────────────────────────────────────
async function loadWeather(loc, { forceRefresh = false } = {}) {
  if (!loc) return;
  STATE.currentLocation = loc;
  Storage.recent.add(loc);
  if (forceRefresh) {
    // Bust weather cache by creating fresh request params or letting TTL expire
  }

  document.getElementById('dashLoading').style.display = 'flex';
  document.getElementById('dashError').classList.add('d-none');
  document.getElementById('welcomeState').classList.add('d-none');
  document.getElementById('weatherContent').classList.add('d-none');

  try {
    const [weather, aqi] = await Promise.all([
      Core.WeatherProvider.getForecast(loc.lat, loc.lon, 14),
      Core.AirQualityProvider.get(loc.lat, loc.lon).catch(() => null)
    ]);

    STATE.weatherData = weather;
    STATE.airQualityData = aqi;

    document.getElementById('dashLoading').style.display = 'none';
    document.getElementById('weatherContent').classList.remove('d-none');

    DashboardController.render(weather, loc, aqi);
    if (aqi) AirQualityController.render(aqi);
    renderFavsList();
    renderRecentList();
    NotificationsController.evaluateLive(weather, loc);

    const stamp = document.getElementById('assistantDataStamp');
    if (stamp) {
      stamp.textContent = `Context: ${loc.name} · Updated ${new Date(weather._fetchedAt).toLocaleTimeString()}`;
    }

    const climateLbl = document.getElementById('climateLocationLabel');
    if (climateLbl) {
      climateLbl.textContent = `Selected Location: ${loc.name}${loc.country ? ', ' + loc.country : ''} (${Units.formatCoords(loc.lat, loc.lon)})`;
    }

    if (STATE.map) MapsController.updateMarker(loc);
    if (document.getElementById('tab-alerts')?.classList.contains('active')) {
      AlertsController.renderAll(weather, loc);
    }
    if (document.getElementById('tab-forecast')?.classList.contains('active')) {
      ForecastController.render(weather);
    }
  } catch (err) {
    document.getElementById('dashLoading').style.display = 'none';
    document.getElementById('dashError').classList.remove('d-none');
    document.getElementById('dashErrorMsg').textContent = err.message || 'Failed to retrieve weather data.';
  }
}

// ───────────────────────────────────────────────────────────────────────────
// DASHBOARD CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const DashboardController = {
  clockInterval: null,

  render(data, loc, aqi = STATE.airQualityData) {
    const c = data.current;
    const daily = data.daily;
    const hourly = data.hourly;
    const isDay = c.is_day === 1;
    const wmo = Core.getWMO(c.weather_code, isDay);

    document.getElementById('cityName').textContent = loc.name;
    document.getElementById('countryName').textContent = [loc.admin1, loc.country].filter(Boolean).join(', ') || 'Global';
    document.getElementById('coordBadge').textContent = Units.formatCoords(loc.lat, loc.lon);
    document.getElementById('tzBadge').textContent = `${data.timezone || 'UTC'} (${data.timezone_abbreviation || ''})`.trim();
    document.getElementById('dataUpdated').textContent = `Last updated: ${new Date(data._fetchedAt).toLocaleTimeString()} · ${data._provider}`;

    // Update fav toggle star
    const isFav = Storage.favourites.list().some(f => f.name.toLowerCase() === loc.name.toLowerCase() && f.country.toLowerCase() === (loc.country || '').toLowerCase());
    const heroFavBtn = document.getElementById('heroFavToggle');
    if (heroFavBtn) {
      heroFavBtn.classList.toggle('active', isFav);
      heroFavBtn.innerHTML = `<i class="bi ${isFav ? 'bi-star-fill' : 'bi-star'}"></i>`;
    }

    // Live clock in target city's IANA timezone
    if (this.clockInterval) clearInterval(this.clockInterval);
    const tz = data.timezone || 'UTC';
    const updateClock = () => {
      const now = new Date();
      try {
        document.getElementById('liveTime').textContent = now.toLocaleString('en-US', {
          timeZone: tz,
          weekday: 'long',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
      } catch (e) {
        document.getElementById('liveTime').textContent = now.toLocaleString();
      }
    };
    updateClock();
    this.clockInterval = setInterval(updateClock, 15000);

    // Hero weather
    document.getElementById('heroWeatherIcon').textContent = wmo.icon;
    document.getElementById('currentTemp').textContent = Units.tempStr(c.temperature_2m, CONFIG.units);
    document.getElementById('weatherDesc').textContent = wmo.desc;
    document.getElementById('feelsLike').textContent = `Feels like ${Units.tempStr(c.apparent_temperature, CONFIG.units)}`;
    document.getElementById('tempMinMax').textContent =
      `H: ${Units.tempStr(daily.temperature_2m_max[0], CONFIG.units)} · L: ${Units.tempStr(daily.temperature_2m_min[0], CONFIG.units)}`;

    // 8 Metrics
    document.getElementById('mHumidity').textContent = `${c.relative_humidity_2m}%`;
    document.getElementById('mWind').textContent = Units.windStr(c.wind_speed_10m, CONFIG.windUnit);
    document.getElementById('mWindDir').textContent = `${Units.windDirection(c.wind_direction_10m)} (${Math.round(c.wind_direction_10m)}°)`;
    document.getElementById('mPressure').textContent = Units.pressureStr(c.pressure_msl);
    document.getElementById('mVisibility').textContent = Units.visStr(c.visibility, CONFIG.units);
    document.getElementById('mUV').textContent = c.uv_index != null ? c.uv_index.toFixed(1) : '–';
    document.getElementById('mUVLabel').textContent = Units.uvLabel(c.uv_index);
    document.getElementById('mCloud').textContent = `${c.cloud_cover}%`;
    document.getElementById('mPrecip').textContent = Units.precipStr(c.precipitation, CONFIG.units);
    document.getElementById('mDewPoint').textContent = c.dew_point_2m != null ? Units.tempStr(c.dew_point_2m, CONFIG.units) : '–';

    // Sunrise / Sunset using location wall-clock ISO strings (no browser TZ skew)
    this.renderSunCard(daily.sunrise[0], daily.sunset[0], c.time);

    // Hourly (matched to city local current time)
    this.renderHourly(hourly, c.time);

    // 7 or 14 Day Forecast
    this.renderDaily(daily, CONFIG.dashDays);

    // Quick AQI Summary
    const aqiBox = document.getElementById('dashAqiSummary');
    if (aqiBox) {
      if (aqi?.current?.european_aqi != null) {
        const val = Math.round(aqi.current.european_aqi);
        const cat = Core.getAQICategory(val);
        aqiBox.innerHTML = `
          <div>
            <div class="fw-bold fs-5">${val} <span class="aqi-badge ${cat.cls} ms-1" style="font-size:0.72rem;padding:2px 10px">${esc(cat.label)}</span></div>
            <small class="text-muted">PM2.5: ${aqi.current.pm2_5 ?? '–'} µg/m³ · PM10: ${aqi.current.pm10 ?? '–'} µg/m³</small>
          </div>
          <button class="btn-outline btn-xs" onclick="switchTab('airquality')">Details</button>`;
      } else {
        aqiBox.innerHTML = '<span class="text-muted small">Air quality data unavailable for this location.</span>';
      }
    }

    document.getElementById('forecastSubtitle').textContent =
      `${loc.name}, ${loc.country} (${Units.formatCoords(loc.lat, loc.lon)})`;
  },

  renderSunCard(sunriseISO, sunsetISO, currentISO) {
    document.getElementById('sunriseTime').textContent = Units.formatLocalWallTime(sunriseISO);
    document.getElementById('sunsetTime').textContent = Units.formatLocalWallTime(sunsetISO);

    const toMins = (iso) => {
      if (!iso || iso.length < 16) return 0;
      return parseInt(iso.slice(11, 13), 10) * 60 + parseInt(iso.slice(14, 16), 10);
    };
    const riseM = toMins(sunriseISO);
    const setM = toMins(sunsetISO);
    const curM = toMins(currentISO);
    const total = Math.max(setM - riseM, 1);
    const pct = Math.min(Math.max((curM - riseM) / total, 0), 1);

    const dot = document.getElementById('sunDot');
    if (dot) dot.style.left = `${pct * 100}%`;
    document.getElementById('dayLength').textContent = `Daylight: ${Math.floor(total / 60)}h ${total % 60}m`;
  },

  renderHourly(hourly, currentISO) {
    const container = document.getElementById('hourlyScroll');
    if (!container || !hourly?.time) return;
    const currentHourPrefix = (currentISO || '').slice(0, 13);
    let startIdx = hourly.time.findIndex(t => t.slice(0, 13) >= currentHourPrefix);
    if (startIdx < 0) startIdx = 0;

    const slice = hourly.time.slice(startIdx, startIdx + 24);
    container.innerHTML = slice.map((t, offset) => {
      const idx = startIdx + offset;
      const hourNum = parseInt(t.slice(11, 13), 10);
      const isCurrent = offset === 0;
      const wmo = Core.getWMO(hourly.weather_code[idx], hourNum >= 6 && hourNum < 20);
      const rain = hourly.precipitation_probability[idx] ?? 0;
      return `
        <div class="hourly-item ${isCurrent ? 'current' : ''}">
          <span class="hourly-time">${isCurrent ? 'Now' : Units.formatLocalWallTime(t)}</span>
          <span class="hourly-icon">${wmo.icon}</span>
          <span class="hourly-temp">${Units.tempStr(hourly.temperature_2m[idx], CONFIG.units)}</span>
          <span class="hourly-rain"><i class="bi bi-droplet"></i> ${rain}%</span>
        </div>`;
    }).join('') || '<p class="text-muted px-2">No hourly data available.</p>';
  },

  renderDaily(daily, daysCount = 7) {
    const container = document.getElementById('sevenDayForecast');
    const title = document.getElementById('dashForecastTitle');
    if (!container || !daily?.time) return;
    const count = Math.min(daysCount, daily.time.length);
    if (title) title.textContent = `${count}-Day Forecast`;

    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let html = '';
    for (let i = 0; i < count; i++) {
      const d = new Date(daily.time[i] + 'T12:00:00');
      const dayName = i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : `${days[d.getDay()]} ${daily.time[i].slice(5)}`);
      const wmo = Core.getWMO(daily.weather_code[i]);
      const rain = daily.precipitation_probability_max[i] ?? 0;
      html += `
        <div class="daily-item">
          <span class="daily-day">${dayName}</span>
          <span class="daily-icon">${wmo.icon}</span>
          <span class="daily-desc">${wmo.desc}</span>
          <span class="daily-rain"><i class="bi bi-droplet" style="color:#38bdf8"></i> ${rain}%</span>
          <div class="daily-temps">
            <span class="daily-high">${Units.tempStr(daily.temperature_2m_max[i], CONFIG.units)}</span>
            <span class="daily-low"> / ${Units.tempStr(daily.temperature_2m_min[i], CONFIG.units)}</span>
          </div>
        </div>`;
    }
    container.innerHTML = html;
  }
};

// ───────────────────────────────────────────────────────────────────────────
// FORECAST CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const ForecastController = {
  render(data) {
    if (!data?.daily) return;
    const daily = data.daily;
    const hourly = data.hourly;
    const count = Math.min(CONFIG.forecastDays, daily.time.length);
    const tc = chartThemeColors();

    document.getElementById('tempTrendLabel').textContent = `Temperature Trend (${count} Days)`;

    ['tempTrendChart', 'precipChart', 'windChart'].forEach(id => {
      if (STATE.forecastCharts[id]) { STATE.forecastCharts[id].destroy(); delete STATE.forecastCharts[id]; }
    });

    const labels = daily.time.slice(0, count).map((t, i) => {
      if (i === 0) return 'Today';
      const d = new Date(t + 'T12:00:00');
      return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    });

    const opts = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: tc.tick, font: { family: 'Inter', size: 11 } } } },
      scales: {
        x: { ticks: { color: tc.tick, font: { size: 11 } }, grid: { color: tc.grid } },
        y: { ticks: { color: tc.tick, font: { size: 11 } }, grid: { color: tc.grid } }
      }
    };

    const tempCtx = document.getElementById('tempTrendChart')?.getContext('2d');
    if (tempCtx) {
      STATE.forecastCharts.tempTrendChart = new Chart(tempCtx, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: `High (${CONFIG.units === 'imperial' ? '°F' : '°C'})`,
              data: daily.temperature_2m_max.slice(0, count).map(t => Units.tempRaw(t, CONFIG.units)),
              borderColor: '#f97316',
              backgroundColor: 'rgba(249,115,22,0.12)',
              borderWidth: 2.5,
              tension: 0.35,
              fill: true
            },
            {
              label: `Low (${CONFIG.units === 'imperial' ? '°F' : '°C'})`,
              data: daily.temperature_2m_min.slice(0, count).map(t => Units.tempRaw(t, CONFIG.units)),
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56,189,248,0.08)',
              borderWidth: 2.5,
              tension: 0.35,
              fill: true
            }
          ]
        },
        options: opts
      });
    }

    const precipCtx = document.getElementById('precipChart')?.getContext('2d');
    if (precipCtx) {
      STATE.forecastCharts.precipChart = new Chart(precipCtx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Precipitation (mm)',
            data: daily.precipitation_sum.slice(0, count),
            backgroundColor: 'rgba(56,189,248,0.65)',
            borderColor: '#38bdf8',
            borderWidth: 1,
            borderRadius: 6
          }]
        },
        options: opts
      });
    }

    const windCtx = document.getElementById('windChart')?.getContext('2d');
    if (windCtx) {
      STATE.forecastCharts.windChart = new Chart(windCtx, {
        type: 'line',
        data: {
          labels,
          datasets: [{
            label: `Max Wind (${CONFIG.windUnit})`,
            data: daily.wind_speed_10m_max.slice(0, count).map(w => Units.windRaw(w, CONFIG.windUnit)),
            borderColor: '#a78bfa',
            backgroundColor: 'rgba(167,139,250,0.12)',
            borderWidth: 2.5,
            tension: 0.35,
            fill: true
          }]
        },
        options: opts
      });
    }

    const tbody = document.getElementById('forecastTableBody');
    if (tbody) {
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      tbody.innerHTML = daily.time.slice(0, count).map((t, i) => {
        const d = new Date(t + 'T12:00:00');
        const dn = i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : days[d.getDay()]);
        const wmo = Core.getWMO(daily.weather_code[i]);
        return `<tr>
          <td><strong>${dn}</strong><br><small class="text-muted">${t}</small></td>
          <td>${wmo.icon} ${wmo.desc}</td>
          <td class="text-warning">${Units.tempStr(daily.temperature_2m_max[i], CONFIG.units)}</td>
          <td class="text-info">${Units.tempStr(daily.temperature_2m_min[i], CONFIG.units)}</td>
          <td>${daily.precipitation_probability_max[i] ?? 0}%</td>
          <td>${Units.precipStr(daily.precipitation_sum[i], CONFIG.units)}</td>
          <td>${Units.windStr(daily.wind_speed_10m_max[i], CONFIG.windUnit)}</td>
          <td>${daily.uv_index_max[i]?.toFixed(1) ?? '–'}</td>
        </tr>`;
      }).join('');
    }

    const htbody = document.getElementById('hourlyTableBody');
    if (htbody && hourly?.time) {
      const curPrefix = (data.current?.time || '').slice(0, 13);
      let sIdx = hourly.time.findIndex(t => t.slice(0, 13) >= curPrefix);
      if (sIdx < 0) sIdx = 0;
      htbody.innerHTML = hourly.time.slice(sIdx, sIdx + 24).map((t, off) => {
        const idx = sIdx + off;
        const h = parseInt(t.slice(11, 13), 10);
        const wmo = Core.getWMO(hourly.weather_code[idx], h >= 6 && h < 20);
        return `<tr>
          <td>${Units.formatLocalWallTime(t)}</td>
          <td>${Units.tempStr(hourly.temperature_2m[idx], CONFIG.units)}</td>
          <td>${wmo.icon} ${wmo.desc}</td>
          <td>${hourly.precipitation_probability[idx] ?? 0}%</td>
          <td>${hourly.relative_humidity_2m[idx] ?? '–'}%</td>
          <td>${Units.windStr(hourly.wind_speed_10m[idx], CONFIG.windUnit)}</td>
          <td>${hourly.cloud_cover[idx] ?? '–'}%</td>
        </tr>`;
      }).join('');
    }
  }
};

// ───────────────────────────────────────────────────────────────────────────
// LOCATIONS INTELLIGENCE & COMPARISON CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const LocationsController = {
  render() {
    this.renderSavedList();
    this.compareSelected();
  },

  getAllUniqueCities() {
    const merged = [...Storage.savedCities.list(), ...Storage.favourites.list()];
    const seen = new Set();
    const out = [];
    for (const c of merged) {
      const k = `${c.name.toLowerCase()}|${(c.country || '').toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(c);
      }
    }
    return out;
  },

  renderSavedList() {
    const container = document.getElementById('savedCitiesManager');
    if (!container) return;
    const cities = this.getAllUniqueCities();
    if (cities.length === 0) {
      container.innerHTML = '<p class="empty-hint">No saved cities yet. Search above or click "+ Add Current".</p>';
      return;
    }

    if (STATE.selectedCompareKeys.size === 0) {
      cities.slice(0, 3).forEach(c => STATE.selectedCompareKeys.add(`${c.name}|${c.country}`));
    }

    container.innerHTML = cities.map((c, idx) => {
      const key = `${c.name}|${c.country}`;
      const checked = STATE.selectedCompareKeys.has(key) ? 'checked' : '';
      return `
        <div class="sidebar-item">
          <input type="checkbox" class="form-check-input compare-check" data-key="${esc(key)}" ${checked} aria-label="Compare ${esc(c.name)}" />
          <span class="flex-grow-1" data-load-idx="${idx}">${esc(c.name)}${c.country ? ', ' + esc(c.country) : ''}</span>
          <i class="bi bi-x-circle item-action" data-del-idx="${idx}" title="Remove city"></i>
        </div>`;
    }).join('');

    container.querySelectorAll('.compare-check').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (STATE.selectedCompareKeys.size >= 4) {
            cb.checked = false;
            showToast('Select up to 4 cities for comparison.', 'info');
            return;
          }
          STATE.selectedCompareKeys.add(cb.dataset.key);
        } else {
          STATE.selectedCompareKeys.delete(cb.dataset.key);
        }
        this.compareSelected();
      });
    });

    container.querySelectorAll('[data-load-idx]').forEach(el => {
      el.addEventListener('click', () => {
        const loc = cities[parseInt(el.dataset.loadIdx, 10)];
        if (loc) {
          loadWeather(loc);
          switchTab('dashboard');
        }
      });
    });

    container.querySelectorAll('[data-del-idx]').forEach(el => {
      el.addEventListener('click', () => {
        const loc = cities[parseInt(el.dataset.delIdx, 10)];
        if (loc) {
          Storage.savedCities.remove(loc.name, loc.country);
          Storage.favourites.remove(loc.name, loc.country);
          STATE.selectedCompareKeys.delete(`${loc.name}|${loc.country}`);
          renderFavsList();
          this.render();
        }
      });
    });
  },

  async compareSelected() {
    const grid = document.getElementById('cityComparisonGrid');
    if (!grid) return;
    const cities = this.getAllUniqueCities().filter(c => STATE.selectedCompareKeys.has(`${c.name}|${c.country}`));
    if (cities.length === 0) {
      grid.innerHTML = '<div class="col-12 text-center text-muted py-4">Add and select cities on the left to compare live weather conditions side-by-side.</div>';
      return;
    }

    grid.innerHTML = '<div class="col-12 text-center py-4"><div class="spinner-ring" style="margin:0 auto"></div><p class="mt-2 text-muted small">Fetching live comparison data…</p></div>';

    try {
      const results = await Promise.all(
        cities.map(async loc => ({
          loc,
          wx: await Core.WeatherProvider.getForecast(loc.lat, loc.lon, 7)
        }))
      );

      grid.innerHTML = results.map(({ loc, wx }) => {
        const c = wx.current;
        const d = wx.daily;
        const wmo = Core.getWMO(c.weather_code, c.is_day === 1);
        return `
          <div class="col-12 col-md-6">
            <div class="glass-card h-100">
              <div class="d-flex justify-content-between align-items-start mb-2">
                <div>
                  <h5 class="mb-0">${wmo.icon} ${esc(loc.name)}</h5>
                  <small class="text-muted">${esc(loc.country)} · ${Units.formatCoords(loc.lat, loc.lon)}</small><br>
                  <small class="text-muted">TZ: ${esc(wx.timezone)} (${esc(wx.timezone_abbreviation)})</small>
                </div>
                <div class="text-end">
                  <div class="fs-3 fw-bold">${Units.tempStr(c.temperature_2m, CONFIG.units)}</div>
                  <small class="text-muted">Feels ${Units.tempStr(c.apparent_temperature, CONFIG.units)}</small>
                </div>
              </div>
              <p class="small mb-2"><strong>${wmo.desc}</strong> · H ${Units.tempStr(d.temperature_2m_max[0], CONFIG.units)} / L ${Units.tempStr(d.temperature_2m_min[0], CONFIG.units)}</p>
              <div class="d-flex flex-wrap gap-3 small text-muted">
                <span>💧 ${c.relative_humidity_2m}%</span>
                <span>💨 ${Units.windStr(c.wind_speed_10m, CONFIG.windUnit)}</span>
                <span>📊 ${Units.pressureStr(c.pressure_msl)}</span>
                <span>☀️ UV ${(c.uv_index ?? 0).toFixed(1)}</span>
              </div>
            </div>
          </div>`;
      }).join('');

      this.renderCompareChart(results);
    } catch (err) {
      grid.innerHTML = `<div class="col-12 text-center text-danger py-4">Comparison failed: ${esc(err.message)}</div>`;
    }
  },

  renderCompareChart(results) {
    if (STATE.compareChart) { STATE.compareChart.destroy(); STATE.compareChart = null; }
    const ctx = document.getElementById('cityCompareChart')?.getContext('2d');
    if (!ctx || results.length === 0) return;
    const tc = chartThemeColors();

    STATE.compareChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: results.map(r => r.loc.name),
        datasets: [
          {
            label: `Temperature (${CONFIG.units === 'imperial' ? '°F' : '°C'})`,
            data: results.map(r => Units.tempRaw(r.wx.current.temperature_2m, CONFIG.units)),
            backgroundColor: 'rgba(249, 115, 22, 0.7)',
            borderColor: '#f97316',
            borderWidth: 1,
            borderRadius: 6
          },
          {
            label: 'Humidity (%)',
            data: results.map(r => r.wx.current.relative_humidity_2m),
            backgroundColor: 'rgba(56, 189, 248, 0.65)',
            borderColor: '#38bdf8',
            borderWidth: 1,
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: tc.tick } } },
        scales: {
          x: { ticks: { color: tc.tick }, grid: { color: tc.grid } },
          y: { ticks: { color: tc.tick }, grid: { color: tc.grid } }
        }
      }
    });
  }
};

// ───────────────────────────────────────────────────────────────────────────
// MAPS CONTROLLER (Genuine RainViewer Radar + Open-Meteo Live Regional Grid)
// ───────────────────────────────────────────────────────────────────────────
const MapsController = {
  ensureMap() {
    if (STATE.map) return;
    const loc = STATE.currentLocation;
    const lat = loc?.lat || 20;
    const lon = loc?.lon || 78;

    STATE.map = L.map('weatherMap', { zoomControl: true }).setView([lat, lon], loc ? 7 : 4);
    const baseTile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18
    });
    baseTile.addTo(STATE.map);
    STATE.mapLayers.base = baseTile;
    STATE.mapLayers.overlayGroup = L.layerGroup().addTo(STATE.map);

    STATE.map.on('moveend', () => {
      if (STATE.activeMapLayer !== 'none') {
        this.renderActiveGrid();
      }
    });

    if (loc) this.updateMarker(loc);
  },

  updateMarker(loc) {
    if (!STATE.map) return;
    if (STATE.mapLayers.marker) STATE.mapLayers.marker.remove();
    const marker = L.marker([loc.lat, loc.lon]).addTo(STATE.map);
    marker.bindPopup(`<strong>${esc(loc.name)}</strong><br>${esc(loc.country)}<br><small>${Units.formatCoords(loc.lat, loc.lon)}</small>`).openPopup();
    STATE.mapLayers.marker = marker;
    STATE.map.setView([loc.lat, loc.lon], 7);
  },

  async setLayer(layerName) {
    if (!STATE.map) this.ensureMap();
    STATE.activeMapLayer = layerName;
    document.querySelectorAll('.map-layer-btn').forEach(b => b.classList.toggle('active', b.dataset.layer === layerName));

    if (STATE.mapLayers.radarTile) {
      STATE.map.removeLayer(STATE.mapLayers.radarTile);
      delete STATE.mapLayers.radarTile;
    }
    if (STATE.mapLayers.overlayGroup) {
      STATE.mapLayers.overlayGroup.clearLayers();
    }

    if (layerName === 'none') {
      this.updateLegend(null);
      return;
    }

    await this.renderActiveGrid();
  },

  colorForValue(layer, val) {
    if (layer === 'temp') {
      if (val >= 35) return '#ef4444';
      if (val >= 25) return '#f97316';
      if (val >= 15) return '#22c55e';
      if (val >= 5) return '#38bdf8';
      return '#818cf8';
    }
    if (layer === 'precip') return val > 5 ? '#2563eb' : val > 0 ? '#38bdf8' : '#64748b';
    if (layer === 'wind') return val >= 40 ? '#ef4444' : val >= 20 ? '#f59e0b' : '#22c55e';
    if (layer === 'clouds') return val >= 75 ? '#64748b' : val >= 40 ? '#94a3b8' : '#fbbf24';
    if (layer === 'pressure') return val >= 1018 ? '#22c55e' : val >= 1008 ? '#38bdf8' : '#f59e0b';
    return '#6366f1';
  },

  async renderActiveGrid() {
    if (!STATE.map || STATE.activeMapLayer === 'none') return;
    const layer = STATE.activeMapLayer;
    const group = STATE.mapLayers.overlayGroup;
    group.clearLayers();

    // If precipitation layer, attach genuine RainViewer live global radar tiles
    let radarTime = null;
    if (layer === 'precip') {
      try {
        const rv = await Core.RainViewerProvider.getFrames();
        if (rv.latest) {
          if (STATE.mapLayers.radarTile) STATE.map.removeLayer(STATE.mapLayers.radarTile);
          const tileUrl = `${rv.host}${rv.latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
          STATE.mapLayers.radarTile = L.tileLayer(tileUrl, { opacity: 0.55, attribution: 'Radar &copy; RainViewer' }).addTo(STATE.map);
          radarTime = new Date(rv.latest.time * 1000).toLocaleString();
        }
      } catch (e) {
        // Continue with Open-Meteo precipitation grid even if RainViewer fails
      }
    }

    // Build a 4x4 grid across visible map bounds and query live Open-Meteo data
    const bounds = STATE.map.getBounds();
    const minLat = Math.max(bounds.getSouth(), -80);
    const maxLat = Math.min(bounds.getNorth(), 80);
    const minLon = bounds.getWest();
    const maxLon = bounds.getEast();

    const steps = 4;
    const lats = [];
    const lons = [];
    for (let i = 0; i < steps; i++) {
      const lat = minLat + ((i + 0.5) / steps) * (maxLat - minLat);
      for (let j = 0; j < steps; j++) {
        let lon = minLon + ((j + 0.5) / steps) * (maxLon - minLon);
        while (lon > 180) lon -= 360;
        while (lon < -180) lon += 360;
        lats.push(Number(lat.toFixed(3)));
        lons.push(Number(lon.toFixed(3)));
      }
    }

    try {
      const points = await Core.WeatherProvider.getGridSnapshot(lats, lons);
      const stamp = new Date().toLocaleTimeString();

      points.forEach((pt, idx) => {
        const cur = pt.current;
        if (!cur) return;
        const lat = lats[idx];
        const lon = lons[idx];
        let label = '';
        let rawVal = 0;

        if (layer === 'temp') {
          rawVal = cur.temperature_2m;
          label = Units.tempStr(rawVal, CONFIG.units);
        } else if (layer === 'precip') {
          rawVal = cur.precipitation ?? 0;
          label = Units.precipStr(rawVal, CONFIG.units);
        } else if (layer === 'wind') {
          rawVal = cur.wind_speed_10m ?? 0;
          const dir = Units.windDirection(cur.wind_direction_10m);
          label = `➤ ${Units.windStr(rawVal, CONFIG.windUnit)} ${dir}`;
        } else if (layer === 'clouds') {
          rawVal = cur.cloud_cover ?? 0;
          label = `☁ ${rawVal}%`;
        } else if (layer === 'pressure') {
          rawVal = cur.pressure_msl ?? 1013;
          label = `${Math.round(rawVal)} hPa`;
        }

        const color = this.colorForValue(layer, rawVal);
        L.circleMarker([lat, lon], {
          radius: 14,
          color,
          fillColor: color,
          fillOpacity: 0.35,
          weight: 2
        }).addTo(group);

        const marker = L.marker([lat, lon], {
          icon: L.divIcon({
            className: 'map-grid-wrapper',
            html: `<div class="map-grid-badge" style="border-color:${color}">${esc(label)}</div>`,
            iconSize: [74, 24],
            iconAnchor: [37, 12]
          })
        }).addTo(group);

        marker.bindPopup(
          `<strong>Grid Point</strong> (${lat.toFixed(2)}, ${lon.toFixed(2)})<br>` +
          `Temp: ${Units.tempStr(cur.temperature_2m, CONFIG.units)}<br>` +
          `Precip: ${Units.precipStr(cur.precipitation, CONFIG.units)}<br>` +
          `Wind: ${Units.windStr(cur.wind_speed_10m, CONFIG.windUnit)} ${Units.windDirection(cur.wind_direction_10m)}<br>` +
          `Cloud: ${cur.cloud_cover}% · Pressure: ${Math.round(cur.pressure_msl)} hPa`
        );
      });

      this.updateLegend(layer, stamp, radarTime);
    } catch (err) {
      showToast(`Map weather layer error: ${err.message}`, 'error');
    }
  },

  updateLegend(layer, stamp = '', radarTime = null) {
    const el = document.getElementById('mapLegend');
    if (!el) return;
    if (!layer) {
      el.innerHTML = '<h6 class="card-label">Map Legend & Data Attribution</h6><p class="text-muted small mb-0">Select a weather data layer above to display live Open-Meteo meteorological grid readings and RainViewer precipitation radar.</p>';
      return;
    }

    const legends = {
      temp: {
        title: `Temperature Layer (${CONFIG.units === 'imperial' ? '°F' : '°C'})`,
        desc: `Live 2m air temperature grid from Open-Meteo updated at ${stamp}.`,
        swatches: [['#818cf8', '< 5°C'], ['#38bdf8', '5–15°C'], ['#22c55e', '15–25°C'], ['#f97316', '25–35°C'], ['#ef4444', '≥ 35°C']]
      },
      precip: {
        title: 'Precipitation & Live Radar Layer (mm)',
        desc: `RainViewer live global radar${radarTime ? ' (Radar frame: ' + radarTime + ')' : ''} + Open-Meteo surface precipitation grid (${stamp}).`,
        swatches: [['#64748b', '0 mm (Dry)'], ['#38bdf8', 'Light (0–5 mm)'], ['#2563eb', 'Heavy (> 5 mm)']]
      },
      wind: {
        title: `Wind Speed & Direction (${CONFIG.windUnit})`,
        desc: `10m wind speed and cardinal flow direction from Open-Meteo updated at ${stamp}.`,
        swatches: [['#22c55e', '< 20 km/h'], ['#f59e0b', '20–40 km/h'], ['#ef4444', '≥ 40 km/h']]
      },
      clouds: {
        title: 'Total Cloud Coverage (%)',
        desc: `Percentage sky cloud cover from Open-Meteo updated at ${stamp}.`,
        swatches: [['#fbbf24', '< 40% Clear'], ['#94a3b8', '40–75% Partly Cloudy'], ['#64748b', '≥ 75% Overcast']]
      },
      pressure: {
        title: 'Mean Sea-Level Atmospheric Pressure (hPa)',
        desc: `Surface barometric pressure reduced to sea level from Open-Meteo updated at ${stamp}.`,
        swatches: [['#f59e0b', '< 1008 hPa (Low)'], ['#38bdf8', '1008–1018 hPa'], ['#22c55e', '≥ 1018 hPa (High)']]
      }
    };

    const info = legends[layer];
    el.innerHTML = `
      <h6 class="card-label">${esc(info.title)}</h6>
      <p class="text-muted small mb-1">${esc(info.desc)}</p>
      <div class="legend-scale">
        ${info.swatches.map(([c, txt]) => `<span class="legend-swatch"><span class="legend-dot" style="background:${c}"></span>${esc(txt)}</span>`).join('')}
      </div>`;
  }
};

// ───────────────────────────────────────────────────────────────────────────
// AIR QUALITY & POLLEN CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const AirQualityController = {
  render(data) {
    if (!data?.current) return;
    const c = data.current;
    const aqi = c.european_aqi;
    const cat = Core.getAQICategory(aqi);

    document.getElementById('gaugeNum').textContent = aqi != null ? Math.round(aqi) : '–';
    const gaugeArc = document.getElementById('gaugeFill');
    if (gaugeArc) {
      const pct = aqi != null ? Math.min(aqi / 150, 1) : 0;
      gaugeArc.setAttribute('stroke-dashoffset', 283 - pct * 283);
    }

    const badge = document.getElementById('aqiCategoryBadge');
    if (badge) {
      badge.textContent = cat.label;
      badge.className = `aqi-badge ${cat.cls}`;
    }
    document.getElementById('aqiHealthMsg').textContent = cat.msg;
    document.getElementById('aqiSubtitle').textContent = `European AQI: ${aqi != null ? Math.round(aqi) : '–'} (${cat.label})`;
    document.getElementById('aqiTimestamp').textContent = `Updated: ${new Date(data._fetchedAt).toLocaleTimeString()} · ${data._provider}`;
    document.getElementById('aqiUvVal').textContent = c.uv_index != null ? `${c.uv_index.toFixed(1)} (${Units.uvLabel(c.uv_index)})` : '–';

    this.setPollutant('pm25', c.pm2_5, 75);
    this.setPollutant('pm10', c.pm10, 150);
    this.setPollutant('no2', c.nitrogen_dioxide, 200);
    this.setPollutant('o3', c.ozone, 180);
    this.setPollutant('so2', c.sulphur_dioxide, 350);
    this.setPollutant('co', c.carbon_monoxide, 10000);

    this.renderPollen(c);
    this.renderChart(data.hourly);
    document.getElementById('aqiGuidanceText').innerHTML = `<p class="mb-0">${esc(cat.msg)}</p>`;
  },

  setPollutant(id, val, max) {
    const el = document.getElementById(id);
    const bar = document.getElementById(`${id}Bar`);
    if (el) el.textContent = val != null ? Number(val).toFixed(1) : '–';
    if (bar) bar.style.width = val != null ? `${Math.min((val / max) * 100, 100)}%` : '0%';
  },

  renderPollen(c) {
    const box = document.getElementById('pollenContainer');
    if (!box) return;
    const pollens = [
      ['Alder', c.alder_pollen],
      ['Birch', c.birch_pollen],
      ['Grass', c.grass_pollen],
      ['Mugwort', c.mugwort_pollen],
      ['Olive', c.olive_pollen],
      ['Ragweed', c.ragweed_pollen]
    ].filter(([, v]) => v != null);

    if (pollens.length === 0) {
      box.innerHTML = '<span class="text-muted">Pollen count readings are not supported for this region by Open-Meteo CAMS (currently supported primarily across Europe). AtmosIQ does not fabricate missing pollen measurements.</span>';
      return;
    }

    box.innerHTML = `<div class="pollen-grid">${pollens.map(([name, val]) => `
      <div class="pollen-pill">
        <div class="poll-name">${name}</div>
        <div class="fw-bold fs-5">${Number(val).toFixed(1)}</div>
        <small class="text-muted">grains/m³</small>
      </div>`).join('')}</div>`;
  },

  renderChart(hourly) {
    if (!hourly?.time) return;
    if (STATE.aqiChart) { STATE.aqiChart.destroy(); STATE.aqiChart = null; }
    const ctx = document.getElementById('aqiChart')?.getContext('2d');
    if (!ctx) return;
    const tc = chartThemeColors();

    const labels = hourly.time.map(t => `${t.slice(5, 10)} ${t.slice(11, 16)}`);
    STATE.aqiChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'European AQI',
            data: hourly.european_aqi,
            borderColor: '#a78bfa',
            backgroundColor: 'rgba(167,139,250,0.12)',
            borderWidth: 2,
            tension: 0.35,
            fill: true,
            pointRadius: 0
          },
          {
            label: 'PM2.5 (µg/m³)',
            data: hourly.pm2_5,
            borderColor: '#38bdf8',
            borderWidth: 1.8,
            tension: 0.35,
            fill: false,
            pointRadius: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: tc.tick } } },
        scales: {
          x: { ticks: { color: tc.tick, maxTicksLimit: 10 }, grid: { color: tc.grid } },
          y: { ticks: { color: tc.tick }, grid: { color: tc.grid } }
        }
      }
    });
  }
};

// ───────────────────────────────────────────────────────────────────────────
// SEVERE WEATHER & ALERT CENTRE CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const AlertsController = {
  async renderAll(weatherData, loc) {
    if (!weatherData || !loc) return;
    document.getElementById('alertsSubtitle').textContent =
      `Alert Centre for ${loc.name}${loc.country ? ', ' + loc.country : ''} (${Units.formatCoords(loc.lat, loc.lon)})`;

    // 1. Forecast threshold advisories
    const advisories = Core.AlertsEngine.evaluateForecastAdvisories(weatherData, loc, CONFIG.units, CONFIG.windUnit);
    const advContainer = document.getElementById('alertsContainer');
    if (advContainer) {
      if (advisories.length === 0) {
        advContainer.innerHTML = `
          <div class="alert-card">
            <div class="alert-icon">✅</div>
            <div class="alert-body">
              <div class="alert-title">No Forecast Threshold Exceedances</div>
              <div class="alert-desc">Open-Meteo 7-day forecast parameters for ${esc(loc.name)} are below AtmosIQ severe hazard thresholds.</div>
            </div>
            <span class="alert-badge badge-success">Normal Range</span>
          </div>`;
      } else {
        advContainer.innerHTML = advisories.map(a => `
          <div class="alert-card">
            <div class="alert-icon">${a.icon}</div>
            <div class="alert-body">
              <div class="alert-title">${esc(a.title)} <small class="text-muted fw-normal">(${esc(a.category)})</small></div>
              <div class="alert-desc">${esc(a.description)}<br><strong>Precautions:</strong> ${esc(a.precautions)}</div>
              <div class="alert-meta">Area: ${esc(a.area)} · Authority: ${esc(a.authority)} · Published: ${new Date(a.publishedAt).toLocaleString()} · Valid until: ${esc(a.expiresAt)}</div>
            </div>
            <span class="alert-badge badge-${esc(a.severity)}">${a.severity === 'danger' ? 'High' : 'Medium'}</span>
          </div>`).join('');
      }
    }

    // 2. Official meteorological alerts
    const offContainer = document.getElementById('officialAlertsContainer');
    const authBadge = document.getElementById('officialAlertAuthority');
    if (!offContainer) return;

    offContainer.innerHTML = '<p class="text-muted small mb-0">Querying official meteorological alert sources…</p>';
    const official = await Core.AlertsEngine.fetchOfficialAlerts(loc, { backendAvailable: CONFIG.backendAvailable });
    if (authBadge) authBadge.textContent = official.authority || 'Unavailable';

    let html = '';
    if (official.reason) {
      html += `<div class="alert-notice mb-2">
        <i class="bi bi-info-circle-fill" style="color:var(--warning)"></i>
        <div>
          <span>${esc(official.reason)}</span>
          <div class="mt-1 d-flex gap-3 flex-wrap">
            ${official.officialUrl ? `<a href="${esc(official.officialUrl)}" target="_blank" rel="noopener">Official Authority Portal ↗</a>` : ''}
            ${official.secondaryUrl ? `<a href="${esc(official.secondaryUrl)}" target="_blank" rel="noopener">NDMA SACHET CAP Portal ↗</a>` : ''}
          </div>
        </div>
      </div>`;
    }

    if (official.alerts && official.alerts.length > 0) {
      html += official.alerts.map(a => `
        <div class="alert-card">
          <div class="alert-icon">🚨</div>
          <div class="alert-body">
            <div class="alert-title">${esc(a.headline)} <small class="text-muted fw-normal">(${esc(a.category)})</small></div>
            <div class="alert-desc">${esc(a.description)}${a.precautions ? `<br><strong>Precautions:</strong> ${esc(a.precautions)}` : ''}</div>
            <div class="alert-meta">Area: ${esc(a.area)} · Authority: ${esc(a.authority)}${a.publishedAt ? ' · Issued: ' + new Date(a.publishedAt).toLocaleString() : ''}${a.expiresAt ? ' · Expires: ' + new Date(a.expiresAt).toLocaleString() : ''}</div>
          </div>
          <span class="alert-badge badge-${esc(a.severity)}">${esc(a.severity)}</span>
        </div>`).join('');
    } else if (official.status === 'supported') {
      html += '<p class="text-success small mb-0"><i class="bi bi-check-circle-fill"></i> Official feed checked — no active warnings currently issued for this coordinate.</p>';
    }

    offContainer.innerHTML = html || '<p class="text-muted small mb-0">No official alert feeds available for this region.</p>';
  }
};

// ───────────────────────────────────────────────────────────────────────────
// CLIMATE ANALYTICS CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const ClimateController = {
  climateData: null,
  compareData: null,
  compareLoc: null,

  initDates() {
    const endInput = document.getElementById('climateEnd');
    const startInput = document.getElementById('climateStart');
    if (!endInput || !startInput) return;
    // ERA5 reanalysis has ~5-6 day lag
    const safeEnd = new Date(Date.now() - 6 * 86400000);
    const oneYearAgo = new Date(safeEnd);
    oneYearAgo.setFullYear(safeEnd.getFullYear() - 1);
    const maxStr = safeEnd.toISOString().slice(0, 10);
    endInput.max = maxStr;
    startInput.max = maxStr;
    if (!endInput.value) endInput.value = maxStr;
    if (!startInput.value) startInput.value = oneYearAgo.toISOString().slice(0, 10);
  },

  async fetchAndRender() {
    if (!STATE.currentLocation) {
      showToast('Search for a city on the Dashboard first.', 'error');
      return;
    }
    const start = document.getElementById('climateStart').value;
    const end = document.getElementById('climateEnd').value;
    if (!start || !end || start >= end) {
      showToast('Please select a valid historical date range.', 'error');
      return;
    }

    const btn = document.getElementById('climateSearch');
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Analyzing…';
    btn.disabled = true;

    try {
      const compareQuery = document.getElementById('climateCompareCity')?.value.trim();
      let compareLoc = this.compareLoc;
      if (compareQuery && (!compareLoc || !compareQuery.toLowerCase().includes(compareLoc.name.toLowerCase()))) {
        const res = await Core.GeocodingProvider.search(compareQuery);
        compareLoc = res[0] || null;
        this.compareLoc = compareLoc;
      } else if (!compareQuery) {
        compareLoc = null;
        this.compareLoc = null;
      }

      const [primaryData, secondaryData] = await Promise.all([
        Core.WeatherProvider.getHistorical(STATE.currentLocation.lat, STATE.currentLocation.lon, start, end),
        compareLoc ? Core.WeatherProvider.getHistorical(compareLoc.lat, compareLoc.lon, start, end) : Promise.resolve(null)
      ]);

      this.climateData = primaryData;
      this.compareData = secondaryData;

      const procPrimary = Core.HistoricalProcessor.process(primaryData);
      const procCompare = secondaryData ? Core.HistoricalProcessor.process(secondaryData) : null;

      this.renderExtremes(procPrimary);
      this.renderCharts(primaryData, procPrimary, secondaryData, procCompare, compareLoc);
      document.getElementById('climateDownload').disabled = false;
    } catch (e) {
      showToast('Failed to load historical data: ' + e.message, 'error');
    } finally {
      btn.innerHTML = '<i class="bi bi-search"></i> Analyze Climate';
      btn.disabled = false;
    }
  },

  renderExtremes(proc) {
    const row = document.getElementById('climateExtremesRow');
    if (!row || !proc) return;
    row.classList.remove('d-none');
    const ex = proc.extremes;
    document.getElementById('extHighTemp').textContent = ex.highestTemp ? Units.tempStr(ex.highestTemp.value, CONFIG.units) : '–';
    document.getElementById('extHighDate').textContent = ex.highestTemp?.date || '';
    document.getElementById('extLowTemp').textContent = ex.lowestTemp ? Units.tempStr(ex.lowestTemp.value, CONFIG.units) : '–';
    document.getElementById('extLowDate').textContent = ex.lowestTemp?.date || '';
    document.getElementById('extRain').textContent = ex.wettestDay ? Units.precipStr(ex.wettestDay.value, CONFIG.units) : '–';
    document.getElementById('extRainDate').textContent = ex.wettestDay?.date || '';
    document.getElementById('extWind').textContent = ex.windiestDay ? Units.windStr(ex.windiestDay.value, CONFIG.windUnit) : '–';
    document.getElementById('extWindDate').textContent = ex.windiestDay?.date || '';
    document.getElementById('extHumidity').textContent = ex.avgHumidity != null ? `${ex.avgHumidity}%` : '–';
  },

  renderCharts(data, proc, cmpData, cmpProc, cmpLoc) {
    ['climateTemp', 'climateMonthlyTemp', 'climateMonthlyRain', 'climateAnnualChart', 'climateHumidityChart'].forEach(id => {
      if (STATE.climateCharts[id]) { STATE.climateCharts[id].destroy(); delete STATE.climateCharts[id]; }
    });

    const tc = chartThemeColors();
    const opts = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: tc.tick } } },
      scales: {
        x: { ticks: { color: tc.tick, maxTicksLimit: 12 }, grid: { color: tc.grid } },
        y: { ticks: { color: tc.tick }, grid: { color: tc.grid } }
      }
    };

    const locName = STATE.currentLocation?.name || 'Primary';

    // 1. Daily temp trends
    const tCtx = document.getElementById('climateTemp')?.getContext('2d');
    if (tCtx) {
      const datasets = [
        { label: `${locName} High`, data: data.daily.temperature_2m_max.map(t => Units.tempRaw(t, CONFIG.units)), borderColor: '#f97316', borderWidth: 1.8, pointRadius: 0, tension: 0.3 },
        { label: `${locName} Low`, data: data.daily.temperature_2m_min.map(t => Units.tempRaw(t, CONFIG.units)), borderColor: '#38bdf8', borderWidth: 1.8, pointRadius: 0, tension: 0.3 }
      ];
      if (cmpData && cmpLoc) {
        datasets.push({ label: `${cmpLoc.name} Mean`, data: cmpData.daily.temperature_2m_mean.map(t => Units.tempRaw(t, CONFIG.units)), borderColor: '#a78bfa', borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 });
      }
      STATE.climateCharts.climateTemp = new Chart(tCtx, {
        type: 'line',
        data: { labels: data.daily.time, datasets },
        options: opts
      });
    }

    // 2. Monthly average temperatures
    const mtCtx = document.getElementById('climateMonthlyTemp')?.getContext('2d');
    if (mtCtx && proc) {
      const datasets = [
        { label: `${locName} Monthly Avg`, data: proc.monthly.map(m => Units.tempRaw(m.avgMean, CONFIG.units)), borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.15)', fill: true, tension: 0.3 }
      ];
      if (cmpProc && cmpLoc) {
        datasets.push({ label: `${cmpLoc.name} Monthly Avg`, data: cmpProc.monthly.map(m => Units.tempRaw(m.avgMean, CONFIG.units)), borderColor: '#a78bfa', tension: 0.3 });
      }
      STATE.climateCharts.climateMonthlyTemp = new Chart(mtCtx, {
        type: 'line',
        data: { labels: proc.monthly.map(m => m.month), datasets },
        options: opts
      });
    }

    // 3. Monthly rainfall statistics
    const mrCtx = document.getElementById('climateMonthlyRain')?.getContext('2d');
    if (mrCtx && proc) {
      const datasets = [
        { label: `${locName} Monthly Rain (mm)`, data: proc.monthly.map(m => m.totalPrecip), backgroundColor: 'rgba(56,189,248,0.7)', borderRadius: 4 }
      ];
      if (cmpProc && cmpLoc) {
        datasets.push({ label: `${cmpLoc.name} Monthly Rain (mm)`, data: cmpProc.monthly.map(m => m.totalPrecip), backgroundColor: 'rgba(167,139,250,0.65)', borderRadius: 4 });
      }
      STATE.climateCharts.climateMonthlyRain = new Chart(mrCtx, {
        type: 'bar',
        data: { labels: proc.monthly.map(m => m.month), datasets },
        options: opts
      });
    }

    // 4. Annual comparison
    const anCtx = document.getElementById('climateAnnualChart')?.getContext('2d');
    if (anCtx && proc) {
      STATE.climateCharts.climateAnnualChart = new Chart(anCtx, {
        type: 'bar',
        data: {
          labels: proc.annual.map(a => a.year),
          datasets: [
            { label: `Annual Avg Temp (${CONFIG.units === 'imperial' ? '°F' : '°C'})`, data: proc.annual.map(a => Units.tempRaw(a.avgMean, CONFIG.units)), backgroundColor: 'rgba(249,115,22,0.7)', borderRadius: 6 },
            { label: 'Annual Rain (cm)', data: proc.annual.map(a => Number((a.totalPrecip / 10).toFixed(1))), backgroundColor: 'rgba(56,189,248,0.65)', borderRadius: 6 }
          ]
        },
        options: opts
      });
    }

    // 5. Humidity & daily precip trends
    const hCtx = document.getElementById('climateHumidityChart')?.getContext('2d');
    if (hCtx) {
      STATE.climateCharts.climateHumidityChart = new Chart(hCtx, {
        type: 'line',
        data: {
          labels: data.daily.time,
          datasets: [
            { label: 'Mean Relative Humidity (%)', data: data.daily.relative_humidity_2m_mean || [], borderColor: '#34d399', backgroundColor: 'rgba(52,211,153,0.1)', fill: true, pointRadius: 0, tension: 0.3 },
            { label: 'Daily Precip (mm)', data: data.daily.precipitation_sum || [], borderColor: '#38bdf8', pointRadius: 0, tension: 0.3 }
          ]
        },
        options: opts
      });
    }
  },

  downloadCSV() {
    if (!this.climateData) return;
    const csv = Core.HistoricalProcessor.toCSV(this.climateData, STATE.currentLocation, CONFIG.units, CONFIG.windUnit);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atmosiq_climate_${(STATE.currentLocation?.name || 'data').toLowerCase().replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Historical climate CSV exported!', 'success');
  }
};

// ───────────────────────────────────────────────────────────────────────────
// AI ASSISTANT CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const AssistantController = {
  async sendMessage(question) {
    const input = document.getElementById('chatInput');
    const q = (question || input?.value || '').trim();
    if (!q) return;
    if (input && !question) input.value = '';

    this.appendMessage(q, 'user');
    const typingId = this.showTyping();
    const ctx = Core.AssistantEngine.buildContext(STATE.weatherData, STATE.currentLocation, STATE.airQualityData, CONFIG.units, CONFIG.windUnit);

    try {
      let answer = null;

      // 1. Prefer server-side Gemini proxy (/api/assistant) if configured
      if (CONFIG.backendAvailable && CONFIG.backendAiConfigured) {
        const res = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q, context: ctx.summaryText, history: STATE.chatHistory })
        });
        if (res.ok) {
          const data = await res.json();
          answer = data.answer;
        }
      }

      // 2. Or optional session-only Gemini key in memory (never in localStorage)
      if (!answer && CONFIG.sessionGeminiKey && CONFIG.sessionGeminiKey.length > 20) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(CONFIG.sessionGeminiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `You are AtmosIQ Assistant. Ground all facts strictly in this retrieved weather data and never invent readings or certainty:\n${ctx.summaryText}\n\nQuestion: ${q}`
              }]
            }]
          })
        });
        if (res.ok) {
          const data = await res.json();
          answer = data.candidates?.[0]?.content?.parts?.[0]?.text;
        }
      }

      // 3. Smart Grounded Engine (handles live city comparisons, historical rainfall, meteorology Q&A, forecast Q&A)
      if (!answer) {
        answer = await Core.AssistantEngine.answer(q, {
          weather: STATE.weatherData,
          loc: STATE.currentLocation,
          aqi: STATE.airQualityData,
          unitSystem: CONFIG.units,
          windUnit: CONFIG.windUnit
        });
      }

      STATE.chatHistory.push({ role: 'user', text: q }, { role: 'model', text: answer });
      this.removeTyping(typingId);
      this.appendMessage(answer, 'assistant');
    } catch (err) {
      this.removeTyping(typingId);
      const fallback = await Core.AssistantEngine.answer(q, {
        weather: STATE.weatherData,
        loc: STATE.currentLocation,
        aqi: STATE.airQualityData,
        unitSystem: CONFIG.units,
        windUnit: CONFIG.windUnit
      });
      this.appendMessage(fallback, 'assistant');
    }
  },

  appendMessage(text, role) {
    const container = document.getElementById('chatMessages');
    if (!container) return;
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    const icon = role === 'assistant' ? '<i class="bi bi-robot"></i>' : '<i class="bi bi-person-fill"></i>';
    const safeHtml = esc(text)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
    div.innerHTML = `
      <div class="chat-avatar">${icon}</div>
      <div class="chat-bubble">
        <p>${safeHtml}</p>
        <p class="chat-time">${role === 'assistant' ? 'AtmosIQ Assistant' : 'You'} · ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</p>
      </div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  },

  showTyping() {
    const container = document.getElementById('chatMessages');
    if (!container) return null;
    const id = `typing-${Date.now()}`;
    const div = document.createElement('div');
    div.id = id;
    div.className = 'chat-msg assistant';
    div.innerHTML = `<div class="chat-avatar"><i class="bi bi-robot"></i></div><div class="chat-bubble"><div class="chat-typing"><span></span><span></span><span></span></div></div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
    return id;
  },

  removeTyping(id) {
    if (id) document.getElementById(id)?.remove();
  }
};

// ───────────────────────────────────────────────────────────────────────────
// TRAVEL PLANNER CONTROLLER
// ───────────────────────────────────────────────────────────────────────────
const TravelController = {
  async search() {
    const originVal = document.getElementById('travelOrigin')?.value.trim();
    const dest1Val = document.getElementById('travelDest1')?.value.trim();
    const dest2Val = document.getElementById('travelDest2')?.value.trim();
    const travelDate = document.getElementById('travelDate')?.value;
    const container = document.getElementById('travelResults');

    if (!travelDate) { showToast('Please select a travel date.', 'error'); return; }

    const queries = [];
    if (originVal) queries.push({ roleLabel: 'Origin', name: originVal });
    if (dest1Val) queries.push({ roleLabel: 'Destination 1', name: dest1Val });
    if (dest2Val) queries.push({ roleLabel: 'Destination 2', name: dest2Val });
    if (queries.length === 0) { showToast('Enter at least one destination.', 'error'); return; }

    container.innerHTML = '<div class="col-12 text-center py-4"><div class="spinner-ring" style="margin:0 auto"></div><p class="mt-2 text-muted">Loading travel forecasts…</p></div>';

    const results = [];
    for (const q of queries) {
      try {
        const geo = await Core.GeocodingProvider.search(q.name);
        if (!geo.length) { results.push({ error: true, roleLabel: q.roleLabel, name: q.name }); continue; }
        const loc = geo[0];
        const forecast = await Core.WeatherProvider.getForecast(loc.lat, loc.lon, 14);
        results.push({ roleLabel: q.roleLabel, loc, forecast });
      } catch (e) {
        results.push({ error: true, roleLabel: q.roleLabel, name: q.name });
      }
    }

    const colCls = results.length === 3 ? 'col-12 col-lg-4' : 'col-12 col-md-6';
    container.innerHTML = results.map(r => {
      if (r.error) {
        return `<div class="${colCls}"><div class="glass-card travel-card"><div class="travel-card-header"><h6>${esc(r.roleLabel)}: ${esc(r.name)}</h6></div><div class="travel-card-body text-muted">Could not find weather for this location.</div></div></div>`;
      }
      const daily = r.forecast.daily;
      let idx = daily.time.indexOf(travelDate);
      if (idx < 0) idx = 0;
      const wmo = Core.getWMO(daily.weather_code[idx]);
      const tMax = daily.temperature_2m_max[idx];
      const tMin = daily.temperature_2m_min[idx];
      const rain = daily.precipitation_probability_max[idx] ?? 0;
      const wind = daily.wind_speed_10m_max[idx] ?? 0;
      const precip = daily.precipitation_sum[idx] ?? 0;
      const packing = this.getPackingSuggestions(tMax, rain, wind, daily.weather_code[idx]);
      const warnings = this.getWarnings(tMax, tMin, rain, wind, daily.weather_code[idx]);

      return `
        <div class="${colCls}">
          <div class="glass-card travel-card h-100">
            <div class="travel-card-header">
              <div class="d-flex justify-content-between align-items-start">
                <div>
                  <span class="meta-pill mb-1">${esc(r.roleLabel)}</span>
                  <h5 class="mb-0">${wmo.icon} ${esc(r.loc.name)}</h5>
                  <small class="text-muted">${esc(r.loc.country)} · ${esc(daily.time[idx])}</small>
                </div>
                <div class="text-end">
                  <div class="fs-3 fw-bold">${Units.tempStr(tMax, CONFIG.units)}</div>
                  <small class="text-muted">Low ${Units.tempStr(tMin, CONFIG.units)}</small>
                </div>
              </div>
            </div>
            <div class="travel-card-body">
              <p class="mb-2"><strong>${wmo.desc}</strong></p>
              <div class="d-flex gap-3 flex-wrap mb-2 small text-muted">
                <span>🌧️ ${rain}% prob</span>
                <span>💧 ${Units.precipStr(precip, CONFIG.units)}</span>
                <span>💨 ${Units.windStr(wind, CONFIG.windUnit)}</span>
              </div>
              ${warnings.length ? `<div class="mb-2">${warnings.map(w => `<span class="alert-badge badge-warning me-1 mb-1">${esc(w)}</span>`).join('')}</div>` : ''}
              <div class="card-label mt-2 mb-1">🧳 Packing Suggestions</div>
              <div class="packing-tags">${packing.map(p => `<span class="packing-tag">${esc(p)}</span>`).join('')}</div>
            </div>
          </div>
        </div>`;
    }).join('');
  },

  getPackingSuggestions(tMax, rain, wind, code) {
    const p = [];
    if (tMax >= 28) p.push('☀️ Sunscreen', '🕶️ Sunglasses', '👒 Sun hat', '👕 Breathable attire');
    else if (tMax >= 20) p.push('👕 T-shirts', '👖 Light trousers', '🧥 Light layer');
    else if (tMax >= 10) p.push('🧥 Jacket', '🧣 Light scarf', '👟 Closed shoes');
    else p.push('🧥 Insulated coat', '🧤 Gloves', '🧣 Scarf', '🥾 Warm boots');
    if (rain >= 40) p.push('☂️ Umbrella', '🧥 Waterproof shell');
    if ([71, 73, 75, 85, 86].includes(code)) p.push('🥾 Snow traction boots');
    if (wind >= 40) p.push('💨 Windbreaker');
    return [...new Set(p)].slice(0, 8);
  },

  getWarnings(tMax, tMin, rain, wind, code) {
    const w = [];
    if (tMax >= 36) w.push('Extreme Heat');
    if (tMin <= 0) w.push('Freezing Temps');
    if (rain >= 70) w.push('High Rain Risk');
    if (wind >= 55) w.push('Strong Winds');
    if ([95, 96, 99].includes(code)) w.push('Thunderstorms');
    return w;
  }
};

// ───────────────────────────────────────────────────────────────────────────
// REPORTS & NOTIFICATIONS CONTROLLERS
// ───────────────────────────────────────────────────────────────────────────
const ReportsController = {
  init() {
    NotificationsController.syncUI();
  },

  generateDaily() {
    if (!STATE.weatherData || !STATE.currentLocation) {
      showToast('Load a city on Dashboard first.', 'error');
      return;
    }
    const rep = Core.ReportGenerator.buildDailyReport(STATE.weatherData, STATE.currentLocation, STATE.airQualityData, CONFIG.units, CONFIG.windUnit);
    STATE.currentReport = rep;
    const box = document.getElementById('reportPreviewContainer');
    box.innerHTML = `
      <div class="border-bottom pb-2 mb-3">
        <h5 class="mb-1">${esc(rep.title)}</h5>
        <div class="small text-muted">
          Coordinates: ${esc(rep.coordinates)} · Timezone: ${esc(rep.timezone)}<br>
          Date: ${esc(rep.dateRange)} · Units: ${esc(rep.units)}<br>
          Source: ${esc(rep.source)} · Generated: ${new Date(rep.generatedAt).toLocaleString()}
        </div>
      </div>
      <table class="weather-table">
        <tbody>
          ${rep.summary.map(r => `<tr><th style="width:42%">${esc(r.label)}</th><td>${esc(r.value)}</td></tr>`).join('')}
        </tbody>
      </table>`;
    document.getElementById('exportReportCsvBtn').disabled = false;
    document.getElementById('printReportPdfBtn').disabled = false;
  },

  generateWeekly() {
    if (!STATE.weatherData || !STATE.currentLocation) {
      showToast('Load a city on Dashboard first.', 'error');
      return;
    }
    const rep = Core.ReportGenerator.buildWeeklyReport(STATE.weatherData, STATE.currentLocation, CONFIG.units, CONFIG.windUnit);
    STATE.currentReport = rep;
    const box = document.getElementById('reportPreviewContainer');
    box.innerHTML = `
      <div class="border-bottom pb-2 mb-3">
        <h5 class="mb-1">${esc(rep.title)}</h5>
        <div class="small text-muted">
          Coordinates: ${esc(rep.coordinates)} · Timezone: ${esc(rep.timezone)}<br>
          Date Range: ${esc(rep.dateRange)} · Units: ${esc(rep.units)}<br>
          Source: ${esc(rep.source)} · Generated: ${new Date(rep.generatedAt).toLocaleString()}
        </div>
      </div>
      <div class="table-responsive">
        <table class="weather-table">
          <thead><tr><th>Date</th><th>Condition</th><th>High</th><th>Low</th><th>Rain %</th><th>Precip</th><th>Wind</th><th>UV</th></tr></thead>
          <tbody>
            ${rep.rows.map(r => `<tr><td>${esc(r.date)}</td><td>${esc(r.condition)}</td><td>${esc(r.high)}</td><td>${esc(r.low)}</td><td>${esc(r.rainProb)}</td><td>${esc(r.precip)}</td><td>${esc(r.wind)}</td><td>${esc(r.uv)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    document.getElementById('exportReportCsvBtn').disabled = false;
    document.getElementById('printReportPdfBtn').disabled = false;
  },

  exportCSV() {
    const rep = STATE.currentReport;
    if (!rep) return;
    const lines = [
      `# ${rep.title}`,
      `# Location: ${rep.location} (${rep.coordinates})`,
      `# Date Range: ${rep.dateRange}`,
      `# Source: ${rep.source}`,
      `# Units: ${rep.units}`
    ];
    if (rep.summary) {
      lines.push('Metric,Value');
      rep.summary.forEach(r => lines.push(`"${r.label}","${r.value}"`));
    } else if (rep.rows) {
      lines.push('Date,Condition,High,Low,Rain Probability,Precipitation,Max Wind,Max UV');
      rep.rows.forEach(r => lines.push([r.date, `"${r.condition}"`, r.high, r.low, r.rainProb, r.precip, r.wind, r.uv].join(',')));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atmosiq_report_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Report exported as CSV!', 'success');
  }
};

const NotificationsController = {
  syncUI() {
    const prefs = Storage.notifications.load();
    document.getElementById('notifRain').checked = Boolean(prefs.rain);
    document.getElementById('notifHeavyRain').checked = Boolean(prefs.heavyRain);
    document.getElementById('notifSevere').checked = Boolean(prefs.severe);
    document.getElementById('notifDaily').checked = Boolean(prefs.dailySummary);
    document.getElementById('notifTemp').checked = Boolean(prefs.tempThreshold);
    document.getElementById('notifTempHigh').value = prefs.tempHighC ?? 35;
    document.getElementById('notifTempLow').value = prefs.tempLowC ?? 5;

    const statusEl = document.getElementById('notifPermStatus');
    if (statusEl) {
      const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
      statusEl.textContent = `Permission: ${perm}`;
    }
  },

  savePrefs() {
    const prefs = {
      rain: document.getElementById('notifRain').checked,
      heavyRain: document.getElementById('notifHeavyRain').checked,
      severe: document.getElementById('notifSevere').checked,
      dailySummary: document.getElementById('notifDaily').checked,
      tempThreshold: document.getElementById('notifTemp').checked,
      tempHighC: Number(document.getElementById('notifTempHigh').value || 35),
      tempLowC: Number(document.getElementById('notifTempLow').value || 5)
    };
    Storage.notifications.save(prefs);
    showToast('Notification preferences saved.', 'success');
    if (STATE.weatherData && STATE.currentLocation) {
      this.evaluateLive(STATE.weatherData, STATE.currentLocation);
    }
  },

  evaluateLive(weather, loc, fireBrowser = false) {
    const prefs = Storage.notifications.load();
    const triggers = Core.NotificationRules.evaluate(weather, loc, prefs, CONFIG.units);
    const box = document.getElementById('notifPreviewResults');
    if (box) {
      if (triggers.length === 0) {
        box.innerHTML = '<span class="text-muted">No active notification rules triggered for current conditions.</span>';
      } else {
        box.innerHTML = `<strong>Active Triggers (${triggers.length}):</strong><ul class="mt-1 mb-0 ps-3">${triggers.map(t => `<li><strong>${esc(t.title)}:</strong> ${esc(t.body)}</li>`).join('')}</ul>`;
      }
    }

    if (fireBrowser && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      if (triggers.length > 0) {
        triggers.slice(0, 2).forEach(t => new Notification(t.title, { body: t.body, icon: 'assets/favicon.svg' }));
      } else {
        new Notification(`AtmosIQ: ${loc.name}`, { body: 'No weather alert rules currently triggered.', icon: 'assets/favicon.svg' });
      }
    }
  }
};

// ───────────────────────────────────────────────────────────────────────────
// SIDEBAR FAVOURITES & RECENT LISTS
// ───────────────────────────────────────────────────────────────────────────
function renderFavsList() {
  const container = document.getElementById('favsList');
  if (!container) return;
  const favs = Storage.favourites.list();
  if (favs.length === 0) {
    container.innerHTML = '<p class="empty-hint">No favourites yet.</p>';
    return;
  }
  container.innerHTML = favs.map((f, idx) => `
    <div class="sidebar-item" data-idx="${idx}">
      <i class="bi bi-star-fill" style="color:#fbbf24"></i>
      <span>${esc(f.name)}${f.country ? ', ' + esc(f.country) : ''}</span>
      <i class="bi bi-x-circle item-action" data-remove-idx="${idx}" title="Remove favourite"></i>
    </div>`).join('');

  container.querySelectorAll('.sidebar-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.dataset.removeIdx !== undefined) {
        const target = favs[parseInt(e.target.dataset.removeIdx, 10)];
        if (target) Storage.favourites.remove(target.name, target.country);
        renderFavsList();
        return;
      }
      const loc = favs[parseInt(el.dataset.idx, 10)];
      if (loc) loadWeather(loc);
    });
  });
}

function renderRecentList() {
  const container = document.getElementById('recentList');
  if (!container) return;
  const recent = Storage.recent.list();
  if (recent.length === 0) {
    container.innerHTML = '<p class="empty-hint">No recent searches.</p>';
    return;
  }
  container.innerHTML = recent.map((f, idx) => `
    <div class="sidebar-item" data-idx="${idx}">
      <i class="bi bi-clock-history"></i>
      <span>${esc(f.name)}${f.country ? ', ' + esc(f.country) : ''}</span>
    </div>`).join('');

  container.querySelectorAll('.sidebar-item').forEach(el => {
    el.addEventListener('click', () => {
      const loc = recent[parseInt(el.dataset.idx, 10)];
      if (loc) loadWeather(loc);
    });
  });
}

// ───────────────────────────────────────────────────────────────────────────
// SETTINGS & BACKEND DETECTION
// ───────────────────────────────────────────────────────────────────────────
const SettingsController = {
  load() {
    const s = Storage.settings.load();
    if (s.theme) ThemeManager.apply(s.theme);
    if (s.units) {
      CONFIG.units = s.units;
      document.getElementById('unitsLabel').textContent = s.units === 'imperial' ? '°F' : '°C';
      document.querySelectorAll('[data-unit]').forEach(b => b.classList.toggle('active', b.dataset.unit === (s.units === 'imperial' ? 'fahrenheit' : 'celsius')));
    }
    if (s.windUnit) {
      CONFIG.windUnit = s.windUnit;
      document.querySelectorAll('[data-wind]').forEach(b => b.classList.toggle('active', b.dataset.wind === s.windUnit));
    }
    if (s.defaultLocation) {
      document.getElementById('defaultLocation').value = s.defaultLocation;
    }
  },

  save() {
    const s = Storage.settings.load();
    s.theme = CONFIG.theme;
    s.units = CONFIG.units;
    s.windUnit = CONFIG.windUnit;
    Storage.settings.save(s);
  },

  async checkBackend() {
    const badge = document.getElementById('backendStatusBadge');
    const notice = document.getElementById('chatApiNotice');
    const host = window.location.hostname || '';
    const isStaticHost = window.location.protocol === 'file:' ||
      host.endsWith('.github.io') ||
      host.endsWith('.netlify.app') ||
      host.endsWith('.vercel.app') ||
      host.endsWith('.pages.dev');
    if (isStaticHost) {
      if (badge) badge.textContent = 'Running in static web mode (no Node backend required).';
      return;
    }
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        CONFIG.backendAvailable = true;
        CONFIG.backendAiConfigured = Boolean(data.aiConfigured);
        if (badge) {
          badge.innerHTML = data.aiConfigured
            ? '<span class="text-success">✔ Node backend active · Server-side GEMINI_API_KEY configured</span>'
            : '<span class="text-info">✔ Node backend active · GEMINI_API_KEY not set in .env (Smart Mode active)</span>';
        }
        if (notice && data.aiConfigured) {
          notice.innerHTML = '<i class="bi bi-check-circle-fill" style="color:var(--success)"></i> Connected to <strong>AtmosIQ Server Gemini Proxy</strong> (API key protected in server <code>.env</code>).';
        }
      }
    } catch (e) {
      if (badge) badge.textContent = 'Running in static mode (backend proxy not active).';
    }
  }
};

// ───────────────────────────────────────────────────────────────────────────
// EVENT WIRING & INITIALIZATION
// ───────────────────────────────────────────────────────────────────────────
function initEventListeners() {
  document.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchTab(el.dataset.tab);
      document.getElementById('mobileNavDrawer')?.classList.remove('open');
      document.getElementById('mobileNavOverlay')?.classList.remove('show');
    });
  });

  document.getElementById('navMenuBtn')?.addEventListener('click', () => {
    const drawer = document.getElementById('mobileNavDrawer');
    const overlay = document.getElementById('mobileNavOverlay');
    const open = drawer.classList.toggle('open');
    overlay.classList.toggle('show', open);
    document.getElementById('navMenuBtn')?.setAttribute('aria-expanded', String(open));
  });

  document.getElementById('mobileNavOverlay')?.addEventListener('click', () => {
    document.getElementById('mobileNavDrawer')?.classList.remove('open');
    document.getElementById('mobileNavOverlay')?.classList.remove('show');
  });

  document.getElementById('dismissGlobalError')?.addEventListener('click', () => {
    document.getElementById('globalErrorBanner')?.classList.add('d-none');
  });

  document.getElementById('themeToggle')?.addEventListener('click', () => ThemeManager.toggle());

  const rerenderActiveUnits = () => {
    if (STATE.currentLocation && STATE.weatherData) {
      DashboardController.render(STATE.weatherData, STATE.currentLocation);
      if (document.getElementById('tab-forecast')?.classList.contains('active')) ForecastController.render(STATE.weatherData);
      if (document.getElementById('tab-locations')?.classList.contains('active')) LocationsController.compareSelected();
    }
  };

  document.getElementById('unitsToggle')?.addEventListener('click', () => {
    CONFIG.units = CONFIG.units === 'metric' ? 'imperial' : 'metric';
    document.getElementById('unitsLabel').textContent = CONFIG.units === 'imperial' ? '°F' : '°C';
    document.querySelectorAll('[data-unit]').forEach(b => b.classList.toggle('active', b.dataset.unit === (CONFIG.units === 'imperial' ? 'fahrenheit' : 'celsius')));
    SettingsController.save();
    rerenderActiveUnits();
    showToast(`Switched units to ${CONFIG.units === 'imperial' ? 'Imperial (°F)' : 'Metric (°C)'}`, 'success');
  });

  setupSearch('citySearch', 'searchSuggestions', (loc) => {
    loadWeather(loc);
    document.getElementById('citySearch').value = '';
  });

  setupSearch('locTabSearch', 'locTabSuggestions', (loc) => {
    Storage.savedCities.add(loc);
    STATE.selectedCompareKeys.add(`${loc.name}|${loc.country}`);
    document.getElementById('locTabSearch').value = '';
    LocationsController.render();
    showToast(`${loc.name} added to Saved Cities!`, 'success');
  });

  setupSearch('climateCompareCity', 'climateCompareSugg', (loc) => {
    ClimateController.compareLoc = loc;
  });

  document.getElementById('locateBtn')?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by your browser.', 'error');
      return;
    }
    const btn = document.getElementById('locateBtn');
    btn.innerHTML = '<i class="bi bi-arrow-repeat" style="animation:spin 0.9s linear infinite;display:inline-block"></i>';
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        btn.innerHTML = '<i class="bi bi-geo-alt-fill"></i>';
        try {
          const loc = await Core.GeocodingProvider.reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          loadWeather(loc);
        } catch (e) {
          loadWeather({ lat: pos.coords.latitude, lon: pos.coords.longitude, name: 'Current Location', country: '' });
        }
      },
      (err) => {
        btn.innerHTML = '<i class="bi bi-geo-alt-fill"></i>';
        const reason = err.code === 1 ? 'Location permission denied.' : 'Unable to determine location.';
        showToast(`${reason} Please search manually.`, 'error');
      },
      { timeout: 10000 }
    );
  });

  document.querySelectorAll('.quick-cities .chip').forEach(chip => {
    chip.addEventListener('click', async () => {
      const results = await Core.GeocodingProvider.search(chip.dataset.city).catch(() => []);
      if (results.length > 0) loadWeather(results[0]);
      else showToast('Could not load city data.', 'error');
    });
  });

  document.getElementById('retryWeatherBtn')?.addEventListener('click', () => {
    if (STATE.currentLocation) loadWeather(STATE.currentLocation);
  });

  document.getElementById('heroRefreshBtn')?.addEventListener('click', () => {
    if (STATE.currentLocation) loadWeather(STATE.currentLocation, { forceRefresh: true });
  });

  const toggleCurrentFav = () => {
    if (!STATE.currentLocation) { showToast('No city loaded.', 'error'); return; }
    const favs = Storage.favourites.list();
    const exists = favs.some(f => f.name.toLowerCase() === STATE.currentLocation.name.toLowerCase());
    if (exists) {
      Storage.favourites.remove(STATE.currentLocation.name, STATE.currentLocation.country);
      showToast(`${STATE.currentLocation.name} removed from favourites.`, 'info');
    } else {
      Storage.favourites.add(STATE.currentLocation);
      showToast(`${STATE.currentLocation.name} added to favourites!`, 'success');
    }
    renderFavsList();
    if (STATE.weatherData) DashboardController.render(STATE.weatherData, STATE.currentLocation);
  };

  document.getElementById('addFavBtn')?.addEventListener('click', toggleCurrentFav);
  document.getElementById('heroFavToggle')?.addEventListener('click', toggleCurrentFav);

  document.getElementById('addCurrentToSavedBtn')?.addEventListener('click', () => {
    if (!STATE.currentLocation) { showToast('Load a city first.', 'error'); return; }
    Storage.savedCities.add(STATE.currentLocation);
    STATE.selectedCompareKeys.add(`${STATE.currentLocation.name}|${STATE.currentLocation.country}`);
    LocationsController.render();
    showToast(`${STATE.currentLocation.name} saved for comparison.`, 'success');
  });

  document.getElementById('compareSelectedBtn')?.addEventListener('click', () => LocationsController.compareSelected());

  // 7-day / 14-day toggles
  document.querySelectorAll('[data-dash-days]').forEach(btn => {
    btn.addEventListener('click', () => {
      CONFIG.dashDays = parseInt(btn.dataset.dashDays, 10);
      document.querySelectorAll('[data-dash-days]').forEach(b => b.classList.toggle('active', b === btn));
      if (STATE.weatherData) DashboardController.renderDaily(STATE.weatherData.daily, CONFIG.dashDays);
    });
  });

  document.querySelectorAll('[data-forecast-days]').forEach(btn => {
    btn.addEventListener('click', () => {
      CONFIG.forecastDays = parseInt(btn.dataset.forecastDays, 10);
      document.querySelectorAll('[data-forecast-days]').forEach(b => b.classList.toggle('active', b === btn));
      if (STATE.weatherData) ForecastController.render(STATE.weatherData);
    });
  });

  // Map layers
  document.querySelectorAll('.map-layer-btn').forEach(btn => {
    btn.addEventListener('click', () => MapsController.setLayer(btn.dataset.layer));
  });
  document.getElementById('refreshMapLayerBtn')?.addEventListener('click', () => MapsController.renderActiveGrid());

  // AI Chat
  document.getElementById('chatSendBtn')?.addEventListener('click', () => AssistantController.sendMessage());
  document.getElementById('chatInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') AssistantController.sendMessage();
  });
  document.querySelectorAll('#chatChips .chip').forEach(chip => {
    chip.addEventListener('click', () => AssistantController.sendMessage(chip.dataset.q));
  });

  // Travel planner
  document.getElementById('travelSearch')?.addEventListener('click', () => TravelController.search());
  setupSearch('travelOrigin', 'travelOriginSugg', () => {});
  setupSearch('travelDest1', 'travelSugg1', () => {});
  setupSearch('travelDest2', 'travelSugg2', () => {});

  const travelDateInput = document.getElementById('travelDate');
  if (travelDateInput) {
    const today = new Date();
    const tmr = new Date(Date.now() + 86400000);
    const max = new Date(Date.now() + 13 * 86400000);
    travelDateInput.min = today.toISOString().slice(0, 10);
    travelDateInput.max = max.toISOString().slice(0, 10);
    travelDateInput.value = tmr.toISOString().slice(0, 10);
  }

  // Climate
  document.getElementById('climateSearch')?.addEventListener('click', () => ClimateController.fetchAndRender());
  document.getElementById('climateDownload')?.addEventListener('click', () => ClimateController.downloadCSV());

  // Reports & Notifications
  document.getElementById('genDailyReportBtn')?.addEventListener('click', () => ReportsController.generateDaily());
  document.getElementById('genWeeklyReportBtn')?.addEventListener('click', () => ReportsController.generateWeekly());
  document.getElementById('exportReportCsvBtn')?.addEventListener('click', () => ReportsController.exportCSV());
  document.getElementById('printReportPdfBtn')?.addEventListener('click', () => window.print());

  document.getElementById('requestNotifPermBtn')?.addEventListener('click', async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser Notifications are not supported in this browser.', 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    NotificationsController.syncUI();
    showToast(`Notification permission: ${perm}`, perm === 'granted' ? 'success' : 'info');
  });

  document.getElementById('testNotifBtn')?.addEventListener('click', () => {
    if (!STATE.weatherData || !STATE.currentLocation) {
      showToast('Load a city on Dashboard first.', 'error');
      return;
    }
    NotificationsController.evaluateLive(STATE.weatherData, STATE.currentLocation, true);
    showToast('Evaluated notification rules.', 'info');
  });

  document.getElementById('saveNotifPrefsBtn')?.addEventListener('click', () => NotificationsController.savePrefs());

  // Settings
  document.querySelectorAll('[data-unit]').forEach(btn => {
    btn.addEventListener('click', () => {
      CONFIG.units = btn.dataset.unit === 'fahrenheit' ? 'imperial' : 'metric';
      document.getElementById('unitsLabel').textContent = CONFIG.units === 'imperial' ? '°F' : '°C';
      document.querySelectorAll('[data-unit]').forEach(b => b.classList.toggle('active', b.dataset.unit === btn.dataset.unit));
      SettingsController.save();
      rerenderActiveUnits();
      showToast(`Units: ${btn.textContent.trim()}`, 'success');
    });
  });

  document.querySelectorAll('[data-wind]').forEach(btn => {
    btn.addEventListener('click', () => {
      CONFIG.windUnit = btn.dataset.wind;
      document.querySelectorAll('[data-wind]').forEach(b => b.classList.toggle('active', b.dataset.wind === btn.dataset.wind));
      SettingsController.save();
      rerenderActiveUnits();
      showToast(`Wind unit: ${btn.textContent.trim()}`, 'success');
    });
  });

  document.querySelectorAll('[data-theme-opt]').forEach(btn => {
    btn.addEventListener('click', () => ThemeManager.apply(btn.dataset.themeOpt));
  });

  document.getElementById('saveGeminiKey')?.addEventListener('click', () => {
    const key = document.getElementById('geminiKey').value.trim();
    CONFIG.sessionGeminiKey = key;
    const notice = document.getElementById('chatApiNotice');
    if (key) {
      if (notice) notice.innerHTML = '<i class="bi bi-check-circle-fill" style="color:var(--success)"></i> Session Gemini key active (stored in memory only, cleared on tab close).';
      showToast('Session Gemini key applied (in-memory only).', 'success');
    } else {
      if (notice) notice.innerHTML = '<i class="bi bi-info-circle"></i> Running in <strong>Smart Grounded Demo Mode</strong>.';
      showToast('Session key cleared.', 'info');
    }
  });

  document.getElementById('toggleKeyVisibility')?.addEventListener('click', () => {
    const input = document.getElementById('geminiKey');
    const icon = document.querySelector('#toggleKeyVisibility i');
    input.type = input.type === 'password' ? 'text' : 'password';
    if (icon) icon.className = input.type === 'password' ? 'bi bi-eye' : 'bi bi-eye-slash';
  });

  document.getElementById('saveDefaultLocation')?.addEventListener('click', () => {
    const val = document.getElementById('defaultLocation').value.trim();
    const s = Storage.settings.load();
    s.defaultLocation = val;
    Storage.settings.save(s);
    showToast(val ? `Default location set to ${val}` : 'Default location cleared.', 'success');
  });

  document.getElementById('clearFavourites')?.addEventListener('click', () => {
    Storage.save(Storage.KEY_FAV, []);
    renderFavsList();
    showToast('Favourites cleared.', 'info');
  });

  document.getElementById('clearRecent')?.addEventListener('click', () => {
    Storage.recent.clear();
    renderRecentList();
    showToast('Recent searches cleared.', 'info');
  });

  document.getElementById('clearAllData')?.addEventListener('click', () => {
    if (!confirm('Reset all saved AtmosIQ preferences, favourites, and history?')) return;
    Storage.clearAll();
    renderFavsList();
    renderRecentList();
    showToast('All local AtmosIQ data cleared.', 'info');
  });
}

async function loadDefaultLocation() {
  const params = new URLSearchParams(window.location.search);
  const queryCity = params.get('city');
  const s = Storage.settings.load();
  const targetCity = (queryCity && queryCity.trim()) || (s.defaultLocation && s.defaultLocation.trim());
  if (targetCity) {
    try {
      const results = await Core.GeocodingProvider.search(targetCity);
      if (results.length > 0) {
        await loadWeather(results[0]);
        return;
      }
    } catch (e) {}
  }
  document.getElementById('dashLoading').style.display = 'none';
  document.getElementById('welcomeState').classList.remove('d-none');
}

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  SettingsController.load();
  if (params.get('theme') === 'light' || params.get('theme') === 'dark') {
    ThemeManager.apply(params.get('theme'));
  }
  SettingsController.checkBackend();
  initEventListeners();
  renderFavsList();
  renderRecentList();
  ClimateController.initDates();
  NotificationsController.syncUI();
  await loadDefaultLocation();

  const tab = params.get('tab');
  if (tab) {
    switchTab(tab);
    if (tab === 'maps' && params.get('layer')) {
      setTimeout(() => MapsController.setLayer(params.get('layer')), 350);
    }
  }
});
