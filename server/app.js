/** HTTP app: router, auth middleware, security headers, static files. Exported for tests. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config } from './lib/config.js';
import { get } from './lib/db.js';
import { verifyJwt } from './lib/security.js';
import { HttpError, sendJson, readJson, rateLimit } from './lib/http.js';
import { authRoutes } from './routes/auth.js';
import { apiRoutes } from './routes/api.js';

const routes = [...authRoutes, ...apiRoutes].map(([method, pattern, handler, opts = {}]) => {
  const keys = [];
  // Match the pattern against the pathname (without query string), but also allow query params
  const re = new RegExp(`^${pattern.replace(/:([a-z]+)/gi, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  return { method, re, keys, handler, opts };
});

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), geolocation=(self), microphone=(self)',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com; font-src 'self' https://cdnjs.cloudflare.com https://fonts.gstatic.com; img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://tiles.stadiamaps.com; media-src 'self' blob:; connect-src 'self' https://tile.openstreetmap.org https://*.tile.openstreetmap.org http://localhost:11434; base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'none'",
  ...(config.production ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
};

const SENSITIVE_DIAGNOSTIC_KEY = /password|passwd|secret|token|authorization|cookie|email|phone|address|reaction|notes|image|base64|profile|birth|patient|medic(?:ine|ation)|symptom|diagnos|allerg|condition|dosage/i;

function diagnosticBody(value, key = '', depth = 0) {
  if (SENSITIVE_DIAGNOSTIC_KEY.test(key)) return '[REDACTED]';
  if (depth > 5) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => diagnosticBody(item, '', depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 50).map(([childKey, child]) => [childKey, diagnosticBody(child, childKey, depth + 1)]));
  if (typeof value === 'string' && value.length > 300) return `${value.slice(0, 300)}…[${value.length} chars]`;
  return value;
}

function diagnosticUrl(url) {
  const safe = new URL(url, 'http://localhost');
  for (const key of safe.searchParams.keys()) if (SENSITIVE_DIAGNOSTIC_KEY.test(key) || /^(q|query|code|state)$/i.test(key)) safe.searchParams.set(key, '[REDACTED]');
  return `${safe.pathname}${safe.search}`;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const PUBLIC = [
  /^index\.html$/, /^shared-report\.html$/, /^sw\.js$/, /^manifest\.json$/,
  /^Images\/(doctor|patient)-portraits\.png$/,
  /^(css|js|icons)\//, /^data\/medicines\.json$/,
  /^node_modules\/leaflet\/dist\/leaflet\.(js|css)$/,
  /^node_modules\/chart.js\/dist\/chart\.umd\.js$/,
  /^node_modules\/@fortawesome\/fontawesome-free\/css\/all\.min\.css$/,
  /^node_modules\/@fortawesome\/fontawesome-free\/webfonts\/fa-[\w-]+\.(woff2?|ttf|eot)$/,
  /^node_modules\/leaflet\/dist\/images\/(layers(-2x)?|marker-icon(-2x)?|marker-shadow)\.png$/,
];

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || !PUBLIC.some((re) => re.test(path.relative(ROOT, file).split(path.sep).join('/')))) {
    return sendJson(res, 404, { error: 'Not found.' });
  }
  fs.readFile(file, (err, buf) => {
    if (err) return sendJson(res, 404, { error: 'Not found.' });
    const pageHeaders = rel === 'shared-report.html'
      ? { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
      : { 'Cache-Control': 'no-cache' };
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', ...pageHeaders, ...SECURITY_HEADERS });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

async function authenticate(req, level) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const payload = m ? verifyJwt(m[1]) : null;
  const user = payload ? get('SELECT * FROM users WHERE id = ?', payload.sub) : null;
  if (level === 'optional') return user;
  if (!user) throw new HttpError(401, 'Please log in.');
  if (level === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Admin access only.');
  if (level === 'doctor' && user.role !== 'doctor') throw new HttpError(403, 'Doctor access only.');
  return user;
}

export function createApp() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let requestBody = '[not parsed]';
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
        return serveStatic(req, res, url.pathname);
      }
      rateLimit(`global:${req.socket.remoteAddress}`, 300);
      let match = null; let pathMatched = false;
      for (const r of routes) {
        const m = r.re.exec(url.pathname);
        if (!m) continue;
        pathMatched = true;
        if (r.method === req.method) { match = { r, m }; break; }
      }
      if (!match) throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'Method not allowed.' : 'Not found.');
      const { r, m } = match;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const user = r.opts.auth ? await authenticate(req, r.opts.auth) : null;
      const bodyLimit = ['/api/ai/generate', '/api/ai/analyze-image', '/api/medicine/analyze', '/api/medicine/ocr'].includes(url.pathname) ? 8_000_000
        : ['/api/profile', '/api/admin/doctors'].includes(url.pathname) ? 2_000_000 : 100_000;
      const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readJson(req, bodyLimit) : {};
      requestBody = body;
      const out = await r.handler({ req, res, url, params, query: Object.fromEntries(url.searchParams), body, user });
      const headers = { ...SECURITY_HEADERS, ...(out.headers || {}) };
      if (out.redirect) { res.writeHead(302, { Location: out.redirect, 'Cache-Control': 'no-store', ...headers }); return res.end(); }
      if (out.body?.available === false) {
        const status = out.status || 200;
        const responseBody = diagnosticBody(out.body);
        console.error('[Request failure]', {
          url: diagnosticUrl(req.url), method: req.method, status,
          requestBody: diagnosticBody(requestBody), responseBody,
          responseHeaders: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': String(Buffer.byteLength(JSON.stringify(out.body))),
            'Cache-Control': 'no-store', ...headers,
          },
          validationError: { name: 'ServiceUnavailable', message: out.body.reason || 'Service is unavailable.' },
        });
      }
      sendJson(res, out.status || 200, out.body ?? {}, headers);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (e?.bodyBytes != null) requestBody = `[unparsed request body: ${e.bodyBytes} bytes]`;
      const responseBody = { error: e instanceof HttpError ? e.message : 'Something went wrong on the server.' };
      const responseHeaders = {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': String(Buffer.byteLength(JSON.stringify(responseBody))),
        'Cache-Control': 'no-store', ...SECURITY_HEADERS,
      };
      console.error('[Request failure]', {
        url: diagnosticUrl(req.url), method: req.method, status,
        requestBody: diagnosticBody(requestBody), responseBody,
        responseHeaders, validationError: { name: e?.name || 'Error', message: e?.message || String(e) },
      });
      sendJson(res, status, responseBody, SECURITY_HEADERS);
    }
  });
}
