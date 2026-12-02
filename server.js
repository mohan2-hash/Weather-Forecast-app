/* ═══════════════════════════════════════════════════════════════════════════
   AtmosIQ – server.js
   Optional zero-dependency Node.js backend for:
   1. Serving AtmosIQ static files cleanly
   2. Proxying Gemini AI requests securely via process.env.GEMINI_API_KEY
   3. Proxying official IMD (India Meteorological Department) weather warnings
      server-side without browser CORS issues
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// Load .env manually (zero external dependencies)
function loadEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnv(path.join(__dirname, '.env'));

const PORT = parseInt(process.env.PORT || '3000', 10);
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.txt':  'text/plain; charset=utf-8'
};

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function httpsJson(urlStr, options = {}, bodyStr = null) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const req = https.request({
      hostname: parsed.hostname,
      port: parsed.port || 443,
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers: options.headers || {},
      timeout: 10000
    }, (res) => {
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, text });
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Upstream request timeout')); });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function handleAssistant(req, res) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJSON(res, 501, {
      error: 'GEMINI_API_KEY is not configured on the server.',
      mode: 'demo'
    });
  }

  try {
    const raw = await readBody(req);
    const { question, context, history } = JSON.parse(raw || '{}');
    if (!question || typeof question !== 'string' || question.length > 1000) {
      return sendJSON(res, 400, { error: 'Invalid question.' });
    }

    const systemPrompt = [
      'You are AtmosIQ Assistant, an accurate, plain-language meteorological analyst.',
      'Rules:',
      '- Use ONLY the retrieved weather context provided below for measurements, forecasts, and timestamps.',
      '- Never invent weather readings, forecasts, or alerts.',
      '- Clearly communicate forecast uncertainty and include when the weather data was last updated.',
      '- If the user asks something outside the provided data, state the limitation clearly.',
      '',
      'Retrieved Weather Context:',
      String(context || 'No city selected yet.')
    ].join('\n');

    const contents = [];
    if (Array.isArray(history)) {
      for (const turn of history.slice(-6)) {
        if (turn && (turn.role === 'user' || turn.role === 'model') && typeof turn.text === 'string') {
          contents.push({ role: turn.role, parts: [{ text: turn.text.slice(0, 1500) }] });
        }
      }
    }
    contents.push({ role: 'user', parts: [{ text: question }] });

    const payload = JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 600 }
    });

    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const upstream = await httpsJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      },
      payload
    );

    if (upstream.status < 200 || upstream.status >= 300) {
      return sendJSON(res, 502, { error: `Gemini API returned HTTP ${upstream.status}` });
    }

    const parsed = JSON.parse(upstream.text);
    const answer = parsed?.candidates?.[0]?.content?.parts?.[0]?.text || 'Unable to generate a response.';
    return sendJSON(res, 200, { answer, model });
  } catch (err) {
    return sendJSON(res, 500, { error: err.message });
  }
}

async function handleImdAlerts(req, res, query) {
  const state = (query.get('state') || '').trim();
  try {
    const upstream = await httpsJson('https://mausam.imd.gov.in/imd_latest/contents/subdivisionwise-warning.php');
    if (upstream.status !== 200) {
      return sendJSON(res, 200, {
        status: 'unavailable',
        authority: 'India Meteorological Department (IMD)',
        officialUrl: 'https://mausam.imd.gov.in/',
        secondaryUrl: 'https://sachet.ndma.gov.in/',
        reason: `IMD endpoint returned HTTP ${upstream.status}. Check official IMD or NDMA SACHET portals directly.`,
        alerts: []
      });
    }

    const textOnly = upstream.text
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const matched = state && textOnly.toLowerCase().includes(state.toLowerCase());
    return sendJSON(res, 200, {
      status: 'partial',
      authority: 'India Meteorological Department (IMD) Bulletin + NDMA SACHET',
      officialUrl: 'https://mausam.imd.gov.in/imd_latest/contents/subdivisionwise-warning.php',
      secondaryUrl: 'https://sachet.ndma.gov.in/',
      reason: matched
        ? `IMD subdivision bulletin page fetched (${state} referenced). Refer to official IMD color-coded warning map for exact district-level status.`
        : 'IMD subdivision warning portal reached. District-level CAP alerts should be verified on IMD Mausam or NDMA SACHET.',
      alerts: []
    });
  } catch (err) {
    return sendJSON(res, 200, {
      status: 'unavailable',
      authority: 'India Meteorological Department (IMD)',
      officialUrl: 'https://mausam.imd.gov.in/',
      secondaryUrl: 'https://sachet.ndma.gov.in/',
      reason: `Could not fetch IMD bulletin (${err.message}).`,
      alerts: []
    });
  }
}

function serveStatic(req, res, pathname) {
  let relPath = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  if (relPath.startsWith('/')) relPath = relPath.slice(1);
  // Prevent directory traversal and disallow reading sensitive files
  const safePath = path.normalize(path.join(ROOT_DIR, relPath));
  if (!safePath.startsWith(ROOT_DIR) || path.basename(safePath).startsWith('.env') || path.basename(safePath) === 'server.js') {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(safePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJSON(res, 200, {
        ok: true,
        service: 'AtmosIQ Backend',
        aiConfigured: Boolean(process.env.GEMINI_API_KEY),
        timestamp: new Date().toISOString()
      });
    }

    if (req.method === 'POST' && pathname === '/api/assistant') {
      return handleAssistant(req, res);
    }

    if (req.method === 'GET' && pathname === '/api/alerts/imd') {
      return handleImdAlerts(req, res, parsedUrl.searchParams);
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(req, res, pathname);
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, () => {
    console.log(`⚡ AtmosIQ server running at http://localhost:${PORT}`);
    console.log(`   Gemini AI Proxy: ${process.env.GEMINI_API_KEY ? 'CONFIGURED' : 'Not set (Smart Assistant mode active)'}`);
  });
}

module.exports = { createServer };
