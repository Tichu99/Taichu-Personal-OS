/**
 * 可选：云端站点本机同源会话托管反代模板 (127.0.0.1:3211)
 * 如需在工作台 iframe 中免跨站 Cookie 拦截挂载私有云端站点，
 * 请将本文件复制为 server/cloud_session_proxy.js（已加入 .gitignore），并替换下方 <...> 占位符。
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PROXY_HOST = '127.0.0.1';
const PROXY_PORT = process.env.CLOUD_PROXY_PORT ? parseInt(process.env.CLOUD_PROXY_PORT, 10) : 3211;
const UPSTREAM_HOST = process.env.CLOUD_UPSTREAM_HOST || '<YOUR_CLOUD_SITE_HOST>';
const UPSTREAM_ORIGIN = 'https://' + UPSTREAM_HOST;
const DEFAULT_SHARECODE = process.env.CLOUD_SHARECODE || '<YOUR_SHARECODE>';
const COOKIE_FILE = path.join(__dirname, '.cloud_proxy_cookies.json');

function loadCookieJar() {
  try {
    if (fs.existsSync(COOKIE_FILE)) {
      const data = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf-8'));
      if (data && typeof data === 'object') return data;
    }
  } catch (e) {}
  return {};
}

function saveCookieJar(jar) {
  try {
    fs.writeFileSync(COOKIE_FILE, JSON.stringify(jar, null, 2), 'utf-8');
  } catch (e) {}
}

let cookieJar = loadCookieJar();

function updateJarFromSetCookie(setCookies) {
  if (!setCookies) return;
  const list = Array.isArray(setCookies) ? setCookies : [setCookies];
  let changed = false;
  for (const raw of list) {
    const parts = String(raw || '').split(';').map(s => s.trim());
    if (!parts.length || !parts[0].includes('=')) continue;
    const eqIdx = parts[0].indexOf('=');
    const name = parts[0].slice(0, eqIdx).trim();
    const val = parts[0].slice(eqIdx + 1).trim();
    if (!name) continue;
    const lowerAttrs = parts.slice(1).map(s => s.toLowerCase());
    const expired = val === '' || lowerAttrs.some(a => a === 'max-age=0' || a.startsWith('max-age=-'));
    if (expired) {
      if (name in cookieJar) {
        delete cookieJar[name];
        changed = true;
      }
    } else {
      cookieJar[name] = val;
      changed = true;
    }
  }
  if (changed) saveCookieJar(cookieJar);
}

function buildUpstreamCookieHeader(clientCookieHeader) {
  const merged = Object.assign({}, cookieJar);
  if (clientCookieHeader) {
    for (const pair of String(clientCookieHeader).split(';')) {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (k && !(k in merged)) merged[k] = v;
      }
    }
  }
  return Object.entries(merged).map(([k, v]) => `${k}=${v}`).join('; ');
}

function ensureShareCode(reqUrl) {
  try {
    const u = new URL(reqUrl || '/', UPSTREAM_ORIGIN);
    if (!u.searchParams.has('sharecode') && DEFAULT_SHARECODE && !DEFAULT_SHARECODE.startsWith('<')) {
      u.searchParams.set('sharecode', DEFAULT_SHARECODE);
    }
    return u.pathname + u.search;
  } catch (e) {
    return reqUrl || '/';
  }
}

function rewriteSetCookieForLocal(setCookies) {
  const list = Array.isArray(setCookies) ? setCookies : [setCookies];
  return list.map(c =>
    String(c)
      .replace(/;\s*Secure/gi, '')
      .replace(/;\s*Domain=[^;]+/gi, '')
      .replace(/;\s*SameSite=[^;]+/gi, '; SameSite=Lax')
  );
}

function createProxyServer() {
  return http.createServer((req, res) => {
    const reqUrl = req.url || '/';

    if (reqUrl.startsWith('/__proxy_ping')) {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
      });
      return res.end(JSON.stringify({ ok: true, port: PROXY_PORT, loggedIn: Boolean(Object.keys(cookieJar).length) }));
    }

    if (UPSTREAM_HOST.startsWith('<')) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Upstream host placeholder not configured.');
    }

    if (reqUrl.startsWith('/logout')) {
      cookieJar = {};
      saveCookieJar(cookieJar);
    }

    const upstreamPath = ensureShareCode(reqUrl);
    const outHeaders = Object.assign({}, req.headers);
    delete outHeaders['host'];
    delete outHeaders['connection'];
    delete outHeaders['origin'];
    delete outHeaders['sec-fetch-site'];
    delete outHeaders['sec-fetch-mode'];
    delete outHeaders['sec-fetch-dest'];

    outHeaders['host'] = UPSTREAM_HOST;
    outHeaders['origin'] = UPSTREAM_ORIGIN;
    outHeaders['referer'] = UPSTREAM_ORIGIN + '/';
    const cookieStr = buildUpstreamCookieHeader(req.headers['cookie']);
    if (cookieStr) outHeaders['cookie'] = cookieStr;
    else delete outHeaders['cookie'];

    const pReq = https.request(
      {
        hostname: UPSTREAM_HOST,
        port: 443,
        path: upstreamPath,
        method: req.method || 'GET',
        headers: outHeaders,
        timeout: 25000
      },
      (pRes) => {
        if (pRes.headers['set-cookie']) updateJarFromSetCookie(pRes.headers['set-cookie']);
        if (pRes.statusCode === 401 && Object.keys(cookieJar).length) {
          cookieJar = {};
          saveCookieJar(cookieJar);
        }

        const respHeaders = Object.assign({}, pRes.headers);
        delete respHeaders['x-frame-options'];
        delete respHeaders['content-security-policy'];
        delete respHeaders['strict-transport-security'];
        delete respHeaders['transfer-encoding'];

        if (respHeaders['set-cookie']) respHeaders['set-cookie'] = rewriteSetCookieForLocal(respHeaders['set-cookie']);
        if (respHeaders['location']) {
          let loc = String(respHeaders['location']);
          if (loc.startsWith(UPSTREAM_ORIGIN)) loc = loc.slice(UPSTREAM_ORIGIN.length) || '/';
          respHeaders['location'] = loc;
        }

        res.writeHead(pRes.statusCode || 200, respHeaders);
        pRes.pipe(res);
      }
    );

    pReq.on('timeout', () => pReq.destroy(new Error('upstream timeout')));
    pReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Upstream proxy error: ' + String(err && err.message || err));
      }
    });

    req.pipe(pReq);
  });
}

let _started = false;
function start() {
  if (_started || UPSTREAM_HOST.startsWith('<')) return;
  _started = true;
  const srv = createProxyServer();
  srv.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') return;
    console.error('[云端反代启动失败]', err.message);
  });
  srv.listen(PROXY_PORT, PROXY_HOST, () => {
    console.log('☁️  云端同源会话反代已就绪: http://' + PROXY_HOST + ':' + PROXY_PORT);
  });
  return srv;
}

if (require.main === module) {
  start();
}

module.exports = { start, PROXY_PORT };
