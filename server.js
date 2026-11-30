'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';
const publicFiles = new Set(['index.html', 'styles.css', 'auth.js', 'firebase-config.js', 'app.js', 'logo.png']);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function createServer(options = {}) {
  const rootDir = __dirname;
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(rootDir, 'data', 'dinka.sqlite');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
  `);
  const server = http.createServer((request, response) => {
    request.setTimeout(30 * 1000, () => {
      if (!response.headersSent) sendJson(response, 408, { error: 'अनुरोध का समय समाप्त हुआ।' });
      response.destroy();
    });
    response.setTimeout(30 * 1000);
    Promise.resolve(handleRequest(request, response, {
      db,
      rootDir
    })).catch((error) => {
      if (!(error instanceof HttpError)) console.error('Request failed:', error);
      if (!response.headersSent) {
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof HttpError ? error.message : 'सर्वर में समस्या हुई।';
        sendJson(response, status, { error: message });
      }
      else response.destroy();
    });
  });

  server.on('close', () => {
    db.close();
  });
  return server;
}

async function handleRequest(request, response, context) {
  const requestUrl = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  setSecurityHeaders(response);
  if (requestUrl.pathname.startsWith('/api/')) {
    if (request.method !== 'GET' && request.method !== 'HEAD') validateOrigin(request);
    await routeApi(request, response, requestUrl, context);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, 405, { error: 'यह अनुरोध स्वीकार नहीं है।' });
    return;
  }

  let relativePath;
  try {
    relativePath = decodeURIComponent(requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname).slice(1);
  } catch {
    sendJson(response, 400, { error: 'पता सही नहीं है।' });
    return;
  }
  if (!publicFiles.has(relativePath)) {
    sendJson(response, 404, { error: 'पेज नहीं मिला।' });
    return;
  }

  const filePath = path.join(context.rootDir, relativePath);
  fs.readFile(filePath, (error, content) => {
    if (error) {
      console.error(`Unable to serve ${relativePath}:`, error);
      sendJson(response, 500, { error: 'पेज लोड नहीं हो सका।' });
      return;
    }
    const contentTypes = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.png': 'image/png'
    };
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': ['index.html', 'styles.css', 'auth.js', 'firebase-config.js'].includes(relativePath)
        ? 'no-store'
        : 'public, max-age=3600',
    });
    response.end(content);
  });
}

async function routeApi(request, response, url, context) {
  const { db } = context;
  const pathname = url.pathname;
  const method = request.method;

  if (method === 'GET' && pathname === '/api/health') {
    db.prepare('SELECT 1').get();
    sendJson(response, 200, { status: 'ok', database: 'ready', timestamp: new Date().toISOString() });
    return;
  }
  sendJson(response, 404, { error: 'API नहीं मिली।' });
}

function validateOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;
  const host = request.headers.host;
  try {
    if (!host || new URL(origin).host !== host) throw new HttpError(403, 'यह अनुरोध स्वीकार नहीं है।');
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(403, 'यह अनुरोध स्वीकार नहीं है।');
  }
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16 * 1024) throw new HttpError(413, 'अनुरोध बहुत बड़ा है।');
  }
  try {
    const parsed = JSON.parse(body || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid body');
    return parsed;
  } catch {
    throw new HttpError(400, 'फॉर्म का डेटा सही नहीं है।');
  }
}

function setSecurityHeaders(response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://www.gstatic.com https://www.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://www.gstatic.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://www.gstatic.com https://www.google.com; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com; frame-src https://*.firebaseapp.com https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (process.env.NODE_ENV === 'production') {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function sendJson(response, status, payload) {
  if (response.headersSent) return;
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`DINKA Milk & Dairy app running at http://${HOST}:${PORT}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
    });
  }
}

module.exports = { createServer };
