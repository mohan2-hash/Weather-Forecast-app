<p align="center">
  <img src="docs/banner.svg" alt="AtmosIQ – AI-Powered Weather Intelligence & Climate Analytics Platform" width="100%" />
</p>

<h1 align="center">AtmosIQ — AI-Powered Weather Intelligence &amp; Climate Analytics Platform</h1>

<p align="center">
  <strong>Understand Weather. Explore Climate. Make Smarter Decisions.</strong>
</p>

<p align="center">
  <a href="https://mohan2-hash.github.io/Weather-Forecast-app/" target="_blank">
    <img src="https://img.shields.io/badge/Live%20Demo-Open%20AtmosIQ-6366f1?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Demo" />
  </a>
</p>

<p align="center">
  <strong>🌐 Live Demo:</strong> <a href="https://mohan2-hash.github.io/Weather-Forecast-app/">https://mohan2-hash.github.io/Weather-Forecast-app/</a>
</p>

<p align="center">
  <a href="#1-project-overview">Overview</a> •
  <a href="#2-product-screenshots">Screenshots</a> •
  <a href="#3-main-features">Features</a> •
  <a href="#5-system-architecture">Architecture</a> •
  <a href="#6-data-providers-and-api-sources">APIs</a> •
  <a href="#7-installation-instructions">Installation</a> •
  <a href="#10-testing-instructions">Testing</a> •
  <a href="#11-deployment-instructions">Deployment</a>
</p>

---

## 1. Project Overview

**AtmosIQ** is a production-quality weather intelligence and climate analytics platform evolved from [`mohan2-hash/Weather-Forecast-app`](https://github.com/mohan2-hash/Weather-Forecast-app). Keeping the fast, zero-framework HTML/CSS/JS + Bootstrap 5 architecture, legacy unused files were cleaned out and the application was rebuilt into a modular 11-module meteorological platform powered by live, source-attributed APIs.

> **Live Demo**: [https://mohan2-hash.github.io/Weather-Forecast-app/](https://mohan2-hash.github.io/Weather-Forecast-app/) *(auto-deployed via [`.github/workflows/pages.yml`](.github/workflows/pages.yml) once GitHub Pages source is set to **GitHub Actions** in repository Settings → Pages).*

### What Was Upgraded from `Weather-Forecast-app`
- **Security & Provider Architecture**: Replaced hardcoded OpenWeatherMap keys with modular, keyless [Open-Meteo](https://open-meteo.com/) APIs, [RainViewer](https://www.rainviewer.com/) radar, [NOAA NWS](https://www.weather.gov/documentation/services-web-api) / [GDACS](https://www.gdacs.org/) / IMD alerts, and an optional zero-dependency Node.js backend ([`server.js`](server.js)) keeping `GEMINI_API_KEY` strictly server-side.
- **Bug Fixes**: Fixed the malformed hourly endpoint URL, corrected browser-vs-target-city timezone skew in hourly forecasts and sunrise/sunset arcs, added explicit loading/error/permission-denied states, and restored favicon/asset paths.
- **Full Feature Expansion**: Added Location Intelligence & multi-city comparison, 14-day forecasts, live regional grid & radar weather maps, ERA5 historical climate analytics & CSV export, AQI + pollen monitoring, official + threshold alert centre, grounded AtmosIQ AI Assistant, Travel Weather Planner, Browser Notifications, and Printable PDF/CSV Reports.

---

## 2. Product Screenshots

### Main Dashboard (Dark Theme — Visakhapatnam, India)
![AtmosIQ Dashboard Dark Theme](docs/screenshots/dashboard-dark.png)

### Main Dashboard (Light Theme — London, United Kingdom)
![AtmosIQ Dashboard Light Theme](docs/screenshots/dashboard-light.png)

### Interactive Weather Map (Live Open-Meteo Temperature Grid)
![AtmosIQ Interactive Temperature Map](docs/screenshots/maps-temperature.png)

### Historical Climate Analytics (ERA5 Reanalysis Charts & Extremes)
![AtmosIQ Historical Climate Analytics](docs/screenshots/climate-analytics.png)

---

## 3. Main Features

| Module | Implemented Capabilities |
|--------|--------------------------|
| **Dashboard** | Worldwide city/state/country autocomplete, browser geolocation with permission handling, live target-timezone clock, coordinates & timezone badges, data last-updated timestamp, current & feels-like temps, min/max, humidity, wind speed & direction, pressure, visibility, UV index, cloud cover, dew point, precipitation, sunrise/sunset progress arc, 24-hour horizontal scroll, and **7-day / 14-day** forecast toggle. |
| **Extended Forecast** | Interactive 7-day and 14-day temperature trend, precipitation, and max wind speed [Chart.js](https://www.chartjs.org/) visualizations plus full daily and 24-hour local-time breakdown tables. |
| **Location Intelligence** | Worldwide search, saved & favourite cities manager, recent search history, and side-by-side live comparison for up to 4 cities with comparative temperature & humidity bar charts. |
| **Interactive Weather Maps** | [Leaflet.js](https://leafletjs.com/) + [OpenStreetMap](https://www.openstreetmap.org/) base map with interactive zoom/pan, location markers, and 5 live provider-backed layers: **Temperature**, **Precipitation & RainViewer Radar**, **Wind Speed & Direction**, **Cloud Coverage**, and **Atmospheric Pressure (hPa)** with dynamic color legends and timestamps. |
| **Climate Analytics** | Historical lookup via [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) (Copernicus ERA5/IFS reanalysis), extreme records cards (highest max, lowest min, wettest day, peak wind, mean humidity), daily temperature trends, monthly average temperatures, monthly rainfall statistics, annual comparisons, humidity trends, **two-city historical comparison**, and CSV export. |
| **Air Quality & Environment** | European AQI gauge & category guidance, PM2.5, PM10, NO₂, O₃, SO₂, CO cards, UV index, regional pollen readings (where supported by CAMS Europe), and 3-day historical + forecast AQI/PM2.5 trend chart. |
| **Severe Weather & Alert Centre** | Official meteorological warning feeds (**NOAA NWS** for US, **GDACS** global cyclone/flood/heatwave feed, and server-proxied **IMD** bulletin + **NDMA SACHET** links for India) plus forecast-based hazard threshold advisories (heatwaves, cold waves, heavy rainfall/flooding, thunderstorms, strong winds, snowstorms, low visibility) with explicit unsupported-region disclaimers. |
| **AtmosIQ AI Assistant** | Grounded conversational assistant using retrieved live weather, AQI, and historical data with update timestamps. Answers rain, UV, outdoor suitability, meteorology science (humidity/feels-like, precipitation vs. rainfall), **live two-city comparisons**, and **12-month historical rainfall patterns**. Supports server-side Gemini AI via `/api/assistant` or grounded offline Smart Mode. |
| **Travel Weather Planner** | Origin + up to 2 destinations comparison on a chosen travel date (up to 14 days out), precipitation probability, wind, weather-based packing suggestions, and meteorological warnings (with clear non-traffic disclaimer). |
| **Reports & Notifications** | Daily Weather Report & 7-Day Weekly Summary generator with location, coordinates, date range, data source, and units; **CSV export** and **Printable PDF** (`@media print` layout). Configurable browser notifications (rain, heavy rain, custom min/max temp thresholds, severe weather, daily summary) gated by explicit `Notification.requestPermission()`. |
| **Accessibility & Themes** | Dark and Light themes via CSS custom properties, °C/°F & km/h/mph/m/s unit switching, skip-to-content link, ARIA roles/labels, responsive mobile drawer, and global error boundary. |

---

## 4. Technology Stack

- **Frontend Core**: Semantic HTML5 ([`index.html`](index.html)), CSS3 Custom Properties & Glassmorphism ([`index.css`](index.css)), Modular Vanilla JavaScript ([`core.js`](core.js), [`app.js`](app.js))
- **UI & Visualization**: [Bootstrap 5.3](https://getbootstrap.com/), [Bootstrap Icons](https://icons.getbootstrap.com/), [Chart.js 4.4](https://www.chartjs.org/), [Leaflet.js 1.9](https://leafletjs.com/)
- **Fonts**: [Comfortaa](https://fonts.google.com/specimen/Comfortaa) & [Inter](https://fonts.google.com/specimen/Inter)
- **Optional Backend**: Zero-dependency Node.js HTTP server ([`server.js`](server.js)) using built-in `http`, `https`, `fs`, and `path` modules
- **Testing & Tooling**: Built-in Node.js test runner (`node --test`), custom static lint & DOM/security check ([`scripts/lint.js`](scripts/lint.js)), and static production bundler ([`scripts/build.js`](scripts/build.js))

---

## 5. System Architecture

```text
AtmosIQ/
├── index.html                  # Single-page application shell (11 modular sections)
├── index.css                   # Theme tokens (dark/light), responsive grid, print PDF styles
├── core.js                     # UMD module: providers, TTL cache, retry, units, climate, alerts, AI, reports
├── app.js                      # Browser UI controllers, Leaflet map overlays, Chart.js graphs, events
├── server.js                   # Optional zero-dependency Node server (/api/health, /api/assistant, /api/alerts/imd)
├── package.json                # Scripts: start, test, lint, build
├── .env.example                # Environment variable template (PORT, GEMINI_API_KEY, GEMINI_MODEL)
├── .gitignore                  # Excludes .env, dist/, node_modules/
├── tests/
│   └── atmosiq.test.js         # 10 unit & integration test suites (node:test)
├── scripts/
│   ├── lint.js                 # Syntax check, DOM ID verification, secret-leak guard
│   └── build.js                # Builds clean static production bundle into dist/
├── docs/
│   ├── banner.svg              # Project banner graphic
│   └── screenshots/            # Verified screenshots of the working application
├── assets/
│   └── favicon.svg             # AtmosIQ vector app icon
└── .github/workflows/
    └── pages.yml               # Automated lint, test, build & GitHub Pages deployment
```

### Architectural Highlights
1. **Shared UMD Logic ([`core.js`](core.js))**: Pure meteorological logic, API clients, caching (`CacheManager`), retry (`fetchWithRetry`), historical aggregation, alert thresholds, and report builders run identically in the browser and in Node.js tests.
2. **No Secrets in Browser Storage**: `Storage.settings.save()` explicitly strips any `geminiKey`/`apiKey` fields so credentials are never persisted in `localStorage` or cookies. When running [`server.js`](server.js), `GEMINI_API_KEY` stays strictly server-side in `.env`.
3. **Dual Execution Mode**: Runs out-of-the-box as a static site (e.g., GitHub Pages or `dist/`) OR with `npm start` for server-side Gemini proxying and IMD bulletin fetching.

---

## 6. Data Providers and API Sources

| Provider | Purpose | Auth / Key | Attribution & Notes |
|----------|---------|------------|---------------------|
| [Open-Meteo Forecast API](https://open-meteo.com/en/docs) | Current conditions, hourly, and 7/14-day forecasts + regional map grid | None required | CC BY 4.0 |
| [Open-Meteo Historical API](https://open-meteo.com/en/docs/historical-weather-api) | ERA5 / IFS reanalysis historical temperature, rainfall, wind & humidity | None required | Reanalysis dataset (~5–6 day lag for latest dates) |
| [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) | European AQI, PM2.5, PM10, NO₂, O₃, SO₂, CO, UV & Europe pollen | None required | Copernicus Atmosphere Monitoring Service (CAMS) |
| [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) | Worldwide city, state, and country search | None required | Free & open source |
| [Nominatim (OpenStreetMap)](https://nominatim.openstreetmap.org/) | Reverse geocoding for browser geolocation coordinates | None required | Subject to Nominatim 1 req/sec usage policy |
| [RainViewer Weather Maps API](https://www.rainviewer.com/api.html) | Live global precipitation radar map tiles | None required | Free public radar frames |
| [NOAA NWS API](https://www.weather.gov/documentation/services-web-api) | Official US severe weather alerts (`api.weather.gov`) | None required | US locations only |
| [GDACS API](https://www.gdacs.org/) | Global cyclone, flood, and disaster alerts | None required | UN / European Commission |
| [IMD](https://mausam.imd.gov.in/) & [NDMA SACHET](https://sachet.ndma.gov.in/) | Official India meteorological bulletins | None required | Proxied via `/api/alerts/imd` when running Node server; linked directly in static mode |
| [Google Gemini API](https://ai.google.dev/) *(Optional)* | Conversational LLM weather assistant | `GEMINI_API_KEY` | Optional; Smart Grounded Mode runs without a key |

---

## 7. Installation Instructions

### Prerequisites
- Modern web browser (Chrome, Edge, Firefox, Safari)
- [Node.js](https://nodejs.org/) v18+ (only required for running the optional backend server, tests, linter, and build script)

### Clone the Repository
```bash
git clone https://github.com/mohan2-hash/Weather-Forecast-app.git
cd Weather-Forecast-app
```

*(Zero `npm install` dependencies are required — all Node scripts use built-in Node.js modules.)*

---

## 8. Environment Variable Configuration

Copy [`.env.example`](.env.example) to `.env` if you want to run the Node.js server with live Gemini AI proxying:

```bash
cp .env.example .env
```

Edit `.env`:
```env
PORT=3000
GEMINI_API_KEY=your_google_ai_studio_key_here
GEMINI_MODEL=gemini-2.0-flash
```

> **Security Note**: Never commit `.env` to Git. `.gitignore` excludes `.env` automatically, and the frontend never stores API keys in `localStorage`.

---

## 9. Development Commands

| Command | Description |
|---------|-------------|
| `npm start` | Starts the optional Node.js server at `http://localhost:3000` (with `/api/health`, `/api/assistant`, `/api/alerts/imd`) |
| `npm run lint` | Runs JS syntax checks across all modules, verifies DOM IDs in `index.html`, and scans for leaked secrets |
| `npm test` | Runs the automated test suite (`tests/atmosiq.test.js`) using `node --test` |
| `npm run build` | Builds the static production bundle into `dist/` |

*(On Windows PowerShell if `npm.ps1` execution policy is restricted, run `npm.cmd start`, `npm.cmd test`, etc., or invoke `node server.js` directly.)*

---

## 10. Testing Instructions

Run the linter and unit/integration tests:

```bash
npm run lint
npm test
```

Test coverage in [`tests/atmosiq.test.js`](tests/atmosiq.test.js) verifies:
- Unit conversion (`°C`/`°F`, `km/h`/`mph`/`m/s`, visibility, wind cardinal directions, UV labels, coordinate formatting, wall-clock time formatting)
- WMO weather code and European AQI category mapping
- Geocoding search parsing and TTL caching
- 14-day forecast retrieval, retry logic, and HTTP error handling
- Historical ERA5 reanalysis processing (monthly averages, annual totals, extreme records, CSV generation)
- Saved locations, deduplication, and stripping of sensitive keys from browser storage
- Forecast threshold alert evaluation and notification rule triggers
- AI Assistant grounded context building, meteorological science Q&A, and live two-city comparison parsing
- Daily & weekly report generation with metadata and units
- HTML section coverage and CSS responsive/print rules

---

## 11. Deployment Instructions

### Option A: GitHub Pages (Automated Live Demo)
1. In your GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Every push to `main` runs [`.github/workflows/pages.yml`](.github/workflows/pages.yml) (`npm run lint`, `npm test`, `npm run build`) and publishes `dist/` to `https://mohan2-hash.github.io/Weather-Forecast-app/`.

### Option B: Static Hosting (Netlify, Vercel, Cloudflare Pages)
1. Run `npm run build` to generate the self-contained static bundle in `dist/`.
2. Deploy the `dist/` folder to any static host.
3. All weather, 14-day forecast, maps, climate analytics, air quality, travel, reports, notifications, and Smart Grounded Assistant features work with zero server required.

### Option C: Full-Stack Node.js Hosting (Render, Railway, Fly.io, VPS)
1. Set environment variables (`PORT`, `GEMINI_API_KEY`, optional `GEMINI_MODEL`) in your hosting provider dashboard.
2. Start command: `npm start` (`node server.js`).
3. Verify server readiness at `/api/health`.

---

## 12. Known Limitations

1. **Historical Data Latency & Source**: Open-Meteo Archive provides ERA5/IFS reanalysis estimates rather than direct local rain-gauge station observations, and recent dates typically trail by 5–6 days.
2. **Official Severe Weather Alerts Coverage**: NOAA NWS alerts cover the United States, and GDACS covers major global hazards. Direct browser calls to IMD (`mausam.imd.gov.in`) are blocked by CORS in static mode and subject to upstream redirects/HTML layout changes even via the Node proxy — official IMD and NDMA SACHET portal links are always surfaced transparently.
3. **Pollen Availability**: Open-Meteo pollen counts are provided by CAMS primarily for Europe; non-European locations display an explicit unavailability notice rather than estimated numbers.
4. **Browser Notifications Lifecycle**: Web Notifications require explicit user permission and only trigger while AtmosIQ is open in the browser (background delivery after closing the app would require a dedicated Web Push / VAPID backend service worker).
5. **Travel Planner Scope**: Provides meteorological conditions and packing advice only; it does not calculate road traffic, road closures, or aviation delays.

---

## 13. Future Improvements

- Web Push / VAPID Service Worker backend scheduler for offline/closed-tab severe weather notifications
- Multi-station official WMO CAP (Common Alerting Protocol) aggregator feed
- Interactive animated RainViewer radar timeline playback slider
- PWA manifest and offline caching of last-viewed forecast snapshots

---

## License & Attribution

- Weather, Forecast, Reanalysis & Air Quality data powered by [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- Interactive maps powered by [Leaflet.js](https://leafletjs.com/), [OpenStreetMap](https://www.openstreetmap.org/copyright), and [RainViewer](https://www.rainviewer.com/).
- Project repository: [https://github.com/mohan2-hash/Weather-Forecast-app](https://github.com/mohan2-hash/Weather-Forecast-app)
