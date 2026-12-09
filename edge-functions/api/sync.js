/**
 * 双端同步 · EdgeOne Pages 边缘函数 · Blob 版
 * 路由：/edge-functions/api/sync.js  →  https://<YOUR_DOMAIN>/api/sync
 */

import { getStore } from '@edgeone/pages-blob';

const MAX_FAIL = 5;
const LOCK_MS = 5 * 60 * 1000;
const MAX_BYTES = 700 * 1024;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  });
}

function store() {
  return getStore({ name: 'dashboard', consistency: 'strong' });
}

async function hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function randSalt() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
}

function mergeList(a, b) {
  const m = new Map();
  for (const it of [...(a || []), ...(b || [])]) {
    if (!it || !it.id) continue;
    const prev = m.get(it.id);
    if (!prev || (it._u || 0) > (prev._u || 0)) m.set(it.id, it);
  }
  return Array.from(m.values());
}

function mergeAll(server, client) {
  const out = Object.assign({}, server || {});
  for (const [k, cv] of Object.entries(client || {})) {
    if (k.startsWith('_')) continue;
    const sv = out[k];
    if (Array.isArray(cv)) out[k] = mergeList(Array.isArray(sv) ? sv : [], cv);
    else if (sv === undefined || sv === null) out[k] = cv;
  }
  return out;
}

export async function onRequestPost(context) {
  const { request } = context;
  const s = store();

  let body;
  try { body = await request.json(); }
  catch { return json({ error: '请求格式不对' }, 400); }

  const user = String(body.user || '').trim().toLowerCase();
  const pass = String(body.pass || '');
  const action = String(body.action || 'pull');

  if (user.length < 3 || user.length > 32) return json({ error: '用户名需要 3-32 个字符' }, 400);
  if (pass.length < 8) return json({ error: '密码至少 8 位' }, 400);

  const uid = await hex('u|' + user);
  const kAuth = `auth/${uid}`;
  const kData = `data/${uid}`;
  const kRate = `rate/${uid}`;

  const get = k => s.get(k, { type: 'json' });

  const rate = (await get(kRate)) || { n: 0, until: 0 };
  const now = Date.now();
  if (rate.until && now < rate.until) {
    const mins = Math.ceil((rate.until - now) / 60000);
    return json({ error: `密码错误次数过多，请 ${mins} 分钟后再试` }, 429);
  }

  const auth = await get(kAuth);

  if (!auth) {
    if (action !== 'register' && action !== 'push') {
      return json({ error: 'NO_ACCOUNT' }, 404);
    }
    const salt = randSalt();
    await s.setJSON(kAuth, { salt, hash: await hex(pass + '|' + salt), createdAt: now });
    await s.setJSON(kData, body.data || {});
    return json({ ok: true, created: true, data: body.data || {} });
  }

  const h = await hex(pass + '|' + auth.salt);
  if (h !== auth.hash) {
    const n = (rate.n || 0) + 1;
    await s.setJSON(kRate, { n, until: n >= MAX_FAIL ? now + LOCK_MS : 0 });
    const left = MAX_FAIL - n;
    return json({ error: left > 0 ? `密码不对，还能试 ${left} 次` : '密码错误次数过多，已锁定 5 分钟' }, 401);
  }
  if (rate.n) await s.setJSON(kRate, { n: 0, until: 0 });

  if (action === 'chpass') {
    const np = String(body.newPass || '');
    if (np.length < 8) return json({ error: '新密码至少 8 位' }, 400);
    const salt = randSalt();
    await s.setJSON(kAuth, {
      salt, hash: await hex(np + '|' + salt), createdAt: auth.createdAt, changedAt: now
    });
    return json({ ok: true, changed: true });
  }

  if (action === 'pull') {
    return json({ ok: true, data: (await get(kData)) || {} });
  }

  if (action === 'push') {
    const raw = JSON.stringify(body.data || {});
    if (raw.length > MAX_BYTES) {
      return json({ error: '数据太大了（超过 700KB）。图片类内容不要参与同步' }, 413);
    }
    const merged = mergeAll((await get(kData)) || {}, body.data || {});
    await s.setJSON(kData, merged);
    return json({ ok: true, data: merged });
  }

  return json({ error: '未知操作' }, 400);
}

export function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: { 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' }
  });
}
