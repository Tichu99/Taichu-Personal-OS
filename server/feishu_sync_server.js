/**
 * 太初的工作台 · 本地双端同步与智能数据网关服务 (v9.0 旗舰重构版)
 * 功能：
 * 1. 提供手机+电脑双端局域网与本地 Web 服务（默认端口 3210）
 * 2. 本机回环 (127.0.0.1 / ::1) 免口令无感直通；局域网外部设备强口令网关鉴权
 * 3. /api/ping 实时心跳探针，驱动前端真实连接状态指示灯
 * 4. /api/sync & /api/feishu/sync 本地增量合并落盘（taichu_sync_store.json），消除 file:// 与 http:// 双源分裂
 * 5. /api/health & /api/health/sync 小米手环体征查询与云端全量同步
 * 6. /api/duzi & /api/duzi/sync 独自档案 Excel 动态重算与同步
 * 7. /api/bills & /api/bills/party 消费账本查询与商户星级/避雷实时落库（同步刷新离线快照）
 * 8. /api/ai/proxy & /api/ai/stream 大模型安全代填密钥与 SSE 实时流式打字机转发
 * 9. /api/news 高信噪比 AI / 开源工具 / 具身智能前沿雷达（剔除纯股价涨跌噪音）
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const url = require('url');
const zlib = require('zlib');
const cp = require('child_process');

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3210;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_FILE = path.join(__dirname, 'taichu_sync_store.json');
const AUTH_FILE = path.join(__dirname, 'auth.json');
const CONFIG_FILE = path.join(__dirname, 'config.json');
const NEWS_CACHE_FILE = path.join(__dirname, 'news_cache.json');
const NEWS_ZH_DICT_FILE = path.join(__dirname, 'news_zh_dict.json');

const HEALTH_FILE = path.join(ROOT_DIR, '0.资料', '2.健康体征', 'health_daily.json');
const DUZI_FILE = path.join(ROOT_DIR, '0.资料', '1.独自档案', 'duzi_data.json');
const INVEST_FILE = path.join(ROOT_DIR, '0.资料', '3.财务理财', 'invest_sync.json');
const BILLS_CACHE_FILE = path.join(__dirname, 'bills_cache.json');

const EXTRACT_HEALTH_SCRIPT = path.join(__dirname, 'extract_health.py');
const SYNC_HEALTH_SCRIPT = path.join(__dirname, 'sync_all_health.py');
const EXTRACT_DUZI_SCRIPT = path.join(__dirname, 'extract_duzi.py');
const BILLS_SCRIPT = path.join(__dirname, 'bills_service.py');
const SYNC_INVEST_SCRIPT = path.join(__dirname, 'sync_invest.py');

const COOKIE_NAME = 'taichu_pass';

function loadConfig() {
  let cfg = {
    access: {
      enabled: true,
      code: 'change-me-in-config',
      secret: ''
    },
    ownerCode: '太初',
    ai: {
      apiKey: '',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-4-flash-250414'
    }
  };
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      cfg = Object.assign(cfg, parsed);
    }
  } catch (e) {}

  if (!cfg.access) {
    cfg.access = { enabled: true, code: 'change-me-in-config', secret: '' };
  }
  if (!cfg.access.secret) {
    cfg.access.secret = crypto.randomBytes(24).toString('hex');
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
    } catch (e) {}
  }
  return cfg;
}

let CFG = loadConfig();

function accessCode() {
  return String((CFG.access && CFG.access.code) || '');
}

function accessOn() {
  return !!(CFG.access && CFG.access.enabled && accessCode());
}

function accessSecret() {
  if (!CFG.access.secret) {
    CFG.access.secret = crypto.randomBytes(24).toString('hex');
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(CFG, null, 2), 'utf-8');
    } catch (e) {}
  }
  return CFG.access.secret;
}

function tokenOf(code) {
  return crypto.createHmac('sha256', accessSecret()).update(String(code)).digest('hex');
}

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(function (p) {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function safeEq(a, b) {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  if (A.length !== B.length) return false;
  return crypto.timingSafeEqual(A, B);
}

function isLocalLoopback(req) {
  const ip = String((req.socket && req.socket.remoteAddress) || '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function isAuthed(req) {
  if (isLocalLoopback(req)) return true; // 本机物理回环免输口令
  if (!accessOn()) return true;
  const c = parseCookies(req)[COOKIE_NAME];
  return !!c && safeEq(c, tokenOf(accessCode()));
}

function cookieStr(req, val, maxAge) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return COOKIE_NAME + '=' + encodeURIComponent(val) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (proto === 'https' ? '; Secure' : '');
}

function loginPage(err) {
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<title>太初的工作台 · 访问验证</title><style>' +
    '*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}' +
    'body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;' +
    'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",system-ui,sans-serif;' +
    'background:linear-gradient(160deg,#F0F6FF 0%,#EEF3FA 46%,#E2ECF9 100%);color:#0F172A}' +
    '.box{width:100%;max-width:360px;background:#ffffff;border:1px solid rgba(15,23,42,.09);border-radius:22px;' +
    'padding:32px 26px 26px;box-shadow:0 18px 45px -12px rgba(37,99,235,.2)}' +
    '.logo{width:56px;height:56px;border-radius:18px;background:linear-gradient(135deg,#2563EB,#3B82F6);' +
    'display:flex;align-items:center;justify-content:center;font-size:28px;margin:0 auto 16px;' +
    'box-shadow:0 10px 22px -8px rgba(37,99,235,.45);color:#fff}' +
    'h1{margin:0 0 6px;font-size:20px;font-weight:800;text-align:center;letter-spacing:.2px;color:#0F172A}' +
    'p.sub{margin:0 0 24px;font-size:13px;color:#64748B;text-align:center;line-height:1.6}' +
    'input{width:100%;padding:14px 16px;font-size:16px;letter-spacing:2px;text-align:center;' +
    'border:1.5px solid #CBD5E1;border-radius:14px;background:#F8FAFC;color:#0F172A;outline:none;' +
    'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;transition:border-color .18s,background .18s}' +
    'input:focus{border-color:#2563EB;background:#fff;box-shadow:0 0 0 4px rgba(37,99,235,.15)}' +
    'button{width:100%;margin-top:16px;padding:14px;font-size:15px;font-weight:800;border:0;' +
    'border-radius:14px;background:linear-gradient(135deg,#2563EB,#3B82F6);color:#fff;cursor:pointer;' +
    'box-shadow:0 10px 22px -10px rgba(37,99,235,.5);transition:transform .12s,box-shadow .18s}' +
    'button:active{transform:translateY(1px)}' +
    '.err{margin-top:14px;padding:11px 13px;border-radius:12px;background:#FEF2F2;border:1px solid #FEE2E2;' +
    'color:#E11D48;font-size:12.5px;text-align:center;line-height:1.55;font-weight:600}' +
    '.foot{margin-top:22px;font-size:11.5px;color:#94A3B8;text-align:center;line-height:1.7}' +
    '</style></head><body><form class="box" method="POST" action="/api/login">' +
    '<div class="logo">🌿</div><h1>太初的工作台</h1>' +
    '<p class="sub">局域网跨设备访问 · 请输入访问口令</p>' +
    '<input type="password" name="code" id="code" placeholder="访问口令" autocomplete="current-password" autofocus>' +
    (err ? '<div class="err">' + err + '</div>' : '') +
    '<button type="submit">进入主控台</button>' +
    '<div class="foot">本机访问免密 · 局域网其他设备受口令保护</div>' +
    '</form></body></html>';
}

/* ============================================================
   /api/sync 鉴权与防爆破限流 (auth.json)
   ============================================================ */
const MAX_FAIL = 5;
const LOCK_MS = 5 * 60 * 1000;

function loadAuth() {
  try {
    if (fs.existsSync(AUTH_FILE)) {
      return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8'));
    }
  } catch (e) {}
  return { user: '', salt: '', hash: '', fail: 0, until: 0 };
}

function saveAuth(data) {
  try {
    fs.writeFileSync(AUTH_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {}
}

function hashPassword(pass, salt) {
  return crypto.createHash('sha256').update(String(pass) + '|' + String(salt)).digest('hex');
}

function checkSyncAuth(bodyObj) {
  const auth = loadAuth();
  const now = Date.now();
  if (auth.until && now < auth.until) {
    const remainSec = Math.ceil((auth.until - now) / 1000);
    return { ok: false, status: 429, error: `连续输入错误过多，同步接口已锁定，请 ${remainSec} 秒后再试` };
  }
  const u = String((bodyObj && bodyObj.user) || '').trim().toLowerCase();
  const p = String((bodyObj && bodyObj.pass) || '');
  if (!auth.user) {
    if (u.length >= 3 && p.length >= 8) {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPassword(p, salt);
      saveAuth({ user: u, salt, hash, fail: 0, until: 0 });
      return { ok: true, created: true };
    }
    return { ok: false, status: 401, error: '未初始化同步账号，首次请求请携带 user(≥3位) 与 pass(≥8位)' };
  }
  if (u && p && u === auth.user) {
    const expectedHash = hashPassword(p, auth.salt);
    if (safeEq(expectedHash, auth.hash)) {
      if (auth.fail > 0 || auth.until > 0) {
        auth.fail = 0; auth.until = 0; saveAuth(auth);
      }
      return { ok: true, created: false };
    }
  }
  auth.fail = (auth.fail || 0) + 1;
  let errorMsg = '同步口令错误';
  if (auth.fail >= MAX_FAIL) {
    auth.until = now + LOCK_MS;
    errorMsg = '同步口令连续错误达到 5 次，接口锁定 5 分钟';
  }
  saveAuth(auth);
  return { ok: false, status: 401, error: errorMsg };
}

/* ============================================================
   本地 Store 数据落盘与合并逻辑
   ============================================================ */
function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  } catch (e) {}
  return {};
}

function saveStore(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {}
}

function mergeList(a, b, key = '') {
  const m = new Map();
  for (const it of [...(a || []), ...(b || [])]) {
    if (!it || !it.id) continue;
    const prev = m.get(it.id);
    if (!prev || (it._u || 0) > (prev._u || 0)) m.set(it.id, it);
  }
  const merged = Array.from(m.values());
  if (key === 'long_plans' || key === 'short_plans') {
    const byTxt = new Map();
    for (const it of merged) {
      if (it._d) { byTxt.set('__del_' + it.id, it); continue; }
      const sig = String(it.title || it.text || '').trim();
      if (!sig) { byTxt.set('__id_' + it.id, it); continue; }
      const prev = byTxt.get(sig);
      if (!prev) {
        byTxt.set(sig, it);
      } else {
        const prevIsSeed = String(prev.id).startsWith('seed_');
        const curIsSeed = String(it.id).startsWith('seed_');
        if (prevIsSeed && !curIsSeed) byTxt.set(sig, it);
        else if (!prevIsSeed && curIsSeed) { /* 保留已有正式条目，忽略重复种子 */ }
        else if ((it._u || 0) > (prev._u || 0)) byTxt.set(sig, it);
      }
    }
    return Array.from(byTxt.values());
  }
  return merged;
}

function mergeAll(serverData, clientData) {
  const out = {};
  for (const [sk, sv] of Object.entries(serverData || {})) {
    if (sk.startsWith('_') || /cache|snapshot|zh_dict|^test_item$/i.test(sk)) continue;
    out[sk] = sv;
  }
  for (const [k, cv] of Object.entries(clientData || {})) {
    if (k.startsWith('_') || /cache|snapshot|zh_dict|^test_item$/i.test(k)) continue;
    const sv = out[k];
    if (Array.isArray(cv)) out[k] = mergeList(Array.isArray(sv) ? sv : [], cv, k);
    else if (cv !== undefined && cv !== null) out[k] = cv;
  }
  return out;
}

/* ============================================================
   安全静态文件映射
   ============================================================ */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
};

const safeJoin = (base, rel) => {
  if (rel.split(/[/\\]/).some(part => part === '..')) return null;
  const p = path.resolve(base, '.' + path.posix.normalize('/' + rel));
  return (p.startsWith(base + path.sep) || p === base) ? p : null;
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        resolve({ _raw: body });
      }
    });
    req.on('error', reject);
  });
}

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  const virtualIfRe = /mihomo|clash|meta|tun|tap|vmware|vbox|virtual|wsl|vethernet|hyper-v|docker|loopback|tailscale|zerotier/i;
  for (const name of Object.keys(nets)) {
    const isVirtName = virtualIfRe.test(name);
    for (const net of (nets[name] || [])) {
      if (net.family !== 'IPv4' || net.internal) continue;
      const ip = String(net.address || '');
      if (!ip || ip.startsWith('198.18.') || ip.startsWith('198.19.') || ip.startsWith('169.254.') || ip.startsWith('100.')) continue;
      const hasRealMac = net.mac && net.mac !== '00:00:00:00:00:00';
      let score = 0;
      if (!isVirtName) score += 50;
      if (hasRealMac) score += 40;
      if (ip.startsWith('192.168.')) score += 30;
      else if (ip.startsWith('10.')) score += 20;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) score += 10;
      candidates.push({ ip, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length ? candidates[0].ip : '127.0.0.1';
}

function getTailscaleIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of (nets[name] || [])) {
      if (net.family !== 'IPv4' || net.internal) continue;
      const ip = String(net.address || '');
      const parts = ip.split('.').map(Number);
      if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return ip;
    }
  }
  return '';
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache'
  });
  res.end(JSON.stringify(obj));
}

function fetchHttpsText(targetUrl, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const req = https.get(targetUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) TaichuDashboard/9.2' },
      timeout: timeoutMs
    }, (r) => {
      let raw = '';
      r.on('data', c => raw += c);
      r.on('end', () => resolve(raw));
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.on('error', reject);
  });
}

function postHttpsJson(targetUrl, headers, bodyObj, timeoutMs = 9000) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const data = JSON.stringify(bodyObj);
    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + (u.search || ''),
      method: 'POST',
      headers: Object.assign({
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        'User-Agent': 'Mozilla/5.0 TaichuDashboard/9.2'
      }, headers || {}),
      timeout: timeoutMs
    }, (r) => {
      let raw = '';
      r.on('data', c => raw += c);
      r.on('end', () => {
        if (r.statusCode >= 200 && r.statusCode < 300) resolve(raw);
        else reject(new Error('HTTP ' + r.statusCode + ': ' + raw.slice(0, 120)));
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function loadNewsZhDict() {
  try {
    if (fs.existsSync(NEWS_ZH_DICT_FILE)) return JSON.parse(fs.readFileSync(NEWS_ZH_DICT_FILE, 'utf-8'));
  } catch (e) {}
  return {};
}

function saveNewsZhDict(dict) {
  try {
    const keys = Object.keys(dict);
    if (keys.length > 400) {
      keys.slice(0, keys.length - 400).forEach(k => delete dict[k]);
    }
    fs.writeFileSync(NEWS_ZH_DICT_FILE, JSON.stringify(dict, null, 2), 'utf-8');
  } catch (e) {}
}

function countCjk(str) {
  return ((String(str || '')).match(/[\u4e00-\u9fa5]/g) || []).length;
}

// 双保险英文资讯汉化与一句话白话导读引擎：
// 第一顺位：智谱永久 0 元免费模型 glm-4-flash-250414（生成地道中文标题 + 一句话核心看点，绝不扣费）
// 第二顺位：Google GTX 免密钥实时翻译通道（无需任何 Key，永不失效自动兜底）
async function enrichEnglishNewsItems(items) {
  const dict = loadNewsZhDict();
  let dictDirty = false;
  const todo = [];

  for (const it of items) {
    if (!it._enRaw) continue;
    // 如果原始描述本身已经有充足中文（如国产开源项目），直接组织成清晰看点，无需翻译
    if (countCjk(it._enTitle + ' ' + it._enDesc) >= 8) {
      if (it._kind === 'gh') {
        it.title = `[开源新秀] ${it._repoName}：${it._enDesc.slice(0, 72)}`;
        it.summary = `💡 核心内容：${it._enDesc} · 语言: ${it._lang} · ⭐ ${it._stars}`;
      }
      delete it._enRaw;
      continue;
    }
    const cached = dict[it.id];
    if (cached && cached.zhTitle && cached.zhGuide) {
      applyZhToItem(it, cached.zhTitle, cached.zhGuide);
      continue;
    }
    todo.push(it);
  }

  if (todo.length > 0) {
    let resolvedByLlm = false;
    const cfgNow = loadConfig();
    const apiKey = String((cfgNow.ai && cfgNow.ai.apiKey) || '').trim();
    // 1. 优先使用 0 元免费的 glm-4-flash-250414 批量提炼「中文标题 + 一句话大白话导读」
    if (apiKey) {
      try {
        const inputLines = todo.map((it, idx) => ({
          i: idx,
          type: it._kind === 'gh' ? 'GitHub开源项目' : 'HackerNews技术热帖',
          name: it._repoName || '',
          title: it._enTitle,
          desc: (it._enDesc || '').slice(0, 200),
          tags: it._topics || ''
        }));
        const prompt = '请将以下英文科技/开源条目逐条转化为面向中国工程师的大白话中文导读，让读者不点进去也能一眼看懂它是干嘛的。\n' +
          '严格只输出纯 JSON 数组（不要 markdown 代码块），每个元素格式为：{"i":序号,"t":"简明准确的中文标题(12~28字)","g":"一句话大白话说明它具体解决什么问题、怎么用或适合谁看(25~55字)"}\n' +
          '待处理列表：\n' + JSON.stringify(inputLines);
        const rawResp = await postHttpsJson(
          'https://open.bigmodel.cn/api/paas/v4/chat/completions',
          { 'Authorization': 'Bearer ' + apiKey },
          {
            model: 'glm-4-flash-250414', // 锁死智谱官方 0 元免费模型，绝不消耗付费余额
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: 1800
          },
          13000
        );
        const j = JSON.parse(rawResp);
        let content = String(j.choices?.[0]?.message?.content || '').trim();
        content = content.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
        let arr = [];
        try {
          arr = JSON.parse(content.startsWith('[') && !content.endsWith(']') ? (content + ']') : content);
        } catch (parseErr) {
          // 防呆容错：逐个提取 JSON 对象，免疫大模型漏写末尾 ']'
          const objMatches = content.match(/\{[^{}]+\}/g) || [];
          for (const mStr of objMatches) {
            try { arr.push(JSON.parse(mStr)); } catch (e2) {}
          }
        }
        if (Array.isArray(arr) && arr.length > 0) {
          for (const row of arr) {
            const target = todo[row.i];
            if (target && row.t && row.g) {
              dict[target.id] = { zhTitle: String(row.t).trim(), zhGuide: String(row.g).trim(), ts: Date.now() };
              applyZhToItem(target, dict[target.id].zhTitle, dict[target.id].zhGuide);
              dictDirty = true;
            }
          }
          resolvedByLlm = true;
        }
      } catch (e) {}
    }

    // 2. 免密钥 Google GTX 全并发自动兜底（1秒内并发完成所有未命中的残余英文条目）
    await Promise.allSettled(todo.filter(it => it._enRaw).map(async (it) => {
      try {
        const srcText = it._kind === 'gh'
          ? `${it._enDesc || it._enTitle}`
          : `${it._enTitle}${it._enDesc ? ' — ' + it._enDesc.slice(0, 120) : ''}`;
        const gUrl = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' + encodeURIComponent(srcText);
        const gRaw = await fetchHttpsText(gUrl, 3800);
        const gJson = JSON.parse(gRaw);
        const zhFull = (gJson[0] || []).map(seg => (seg && seg[0]) ? seg[0] : '').join('').trim();
        if (zhFull) {
          const zhTitle = zhFull.split(/[—。；！]/)[0].slice(0, 38);
          dict[it.id] = { zhTitle, zhGuide: zhFull, ts: Date.now() };
          applyZhToItem(it, zhTitle, zhFull);
          dictDirty = true;
        }
      } catch (e) {
        delete it._enRaw;
      }
    }));
  }

  if (dictDirty) saveNewsZhDict(dict);
  return items;
}

function applyZhToItem(it, zhTitle, zhGuide) {
  if (it._kind === 'gh') {
    it.title = `[开源新秀] ${zhTitle} (${it._repoName})`;
    it.origTitle = it._enDesc ? `${it._repoName}: ${it._enDesc}` : it._repoName;
    it.summary = `💡 看点：${zhGuide} · 语言: ${it._lang} · ⭐ ${it._stars}`;
  } else {
    it.title = zhTitle;
    it.origTitle = it._enTitle;
    it.summary = `💡 看点：${zhGuide} · 极客热度 ${it._points}🔥 / 评论 ${it._comments}`;
  }
  it.digest = it.summary;
  delete it._enRaw; delete it._kind; delete it._repoName; delete it._enTitle;
  delete it._enDesc; delete it._topics; delete it._lang; delete it._stars;
  delete it._points; delete it._comments;
}

/* ============================================================
   HTTP 服务主逻辑
   ============================================================ */
const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  // 严禁对外暴露服务端目录、备份文件与 0.资料 中的个人原始敏感文档（仅白名单放行前端脱敏快照）
  if (/^\/server(\/|$)/i.test(pathname) || /^\/\./.test(pathname) || /\.bak/i.test(pathname) || /^\/index_backup/i.test(pathname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('403 Forbidden');
  }
  if (/^\/0\.资料(\/|$)/.test(pathname)) {
    const ALLOWED_DATA_ASSETS = new Set([
      '/0.资料/local_ai_secret.js',
      '/0.资料/1.独自档案/duzi_data.js',
      '/0.资料/1.独自档案/duzi_data.json',
      '/0.资料/2.健康体征/health_daily.js',
      '/0.资料/2.健康体征/health_daily.json',
      '/0.资料/3.财务理财/bills_daily.js',
      '/0.资料/3.财务理财/invest_sync.js',
      '/0.资料/3.财务理财/invest_sync.json',
      '/0.资料/3.财务理财/ashare_dict.json',
    ]);
    if (!ALLOWED_DATA_ASSETS.has(pathname)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('403 Forbidden: Raw personal archive protected');
    }
  }
  if (/local_ai_secret\.js$/i.test(pathname)) {
    if (!isLocalLoopback(req)) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end('/* remote masked */');
    }
    const localSecretFile = path.join(ROOT_DIR, '0.资料', 'local_ai_secret.js');
    if (!fs.existsSync(localSecretFile)) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end('/* optional local_ai_secret.js not configured */');
    }
  }

  // 全局 CORS 预检请求放行
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Cookie'
    });
    return res.end();
  }

  // 0. 毫秒级心跳探针
  if (pathname === '/api/ping') {
    return sendJson(res, 200, {
      ok: true,
      ts: Date.now(),
      lanIp: getLanIp(),
      tailscaleIp: getTailscaleIp(),
      port: PORT,
      hasServerAiKey: !!(CFG.ai && CFG.ai.apiKey)
    });
  }

  // 1. 口令登录与登出
  if (pathname === '/api/login' && req.method === 'POST') {
    let code = '';
    const ctype = String(req.headers['content-type'] || '');
    try {
      if (ctype.indexOf('application/json') >= 0) {
        const j = await readBody(req);
        code = String(j.code || '');
      } else {
        let raw = '';
        await new Promise(r => { req.on('data', c => raw += c); req.on('end', r); });
        const q = url.parse('/?' + raw, true).query || {};
        code = String(q.code || '').trim();
      }
    } catch (e) { code = ''; }

    if (code && accessCode() && safeEq(code, accessCode())) {
      res.writeHead(302, {
        'Set-Cookie': cookieStr(req, tokenOf(accessCode()), 60 * 60 * 24 * 30),
        'Location': '/',
        'Cache-Control': 'no-store'
      });
      return res.end();
    }
    res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(loginPage('口令不对，请重试'));
  }

  if (pathname === '/api/logout') {
    res.writeHead(302, {
      'Set-Cookie': cookieStr(req, '', 0),
      'Location': '/',
      'Cache-Control': 'no-store'
    });
    return res.end();
  }

  // 2. 静态路径安全校验
  const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  const filePath = safeJoin(ROOT_DIR, safeRel);
  if (!filePath && !pathname.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 Not Found');
  }

  // 3. 访问鉴权（本机回环已在 isAuthed 中自动放行，file:// 本机跨域接口也仅服务本机或已登录端）
  const isPublicAsset = pathname === '/icon.png' || pathname === '/favicon.png' || pathname === '/favicon.ico' || pathname === '/manifest.json';
  if (!isAuthed(req) && !isPublicAsset) {
    if (pathname.startsWith('/api/')) {
      return sendJson(res, 401, { ok: false, auth: false, error: '未授权：请先输入访问口令' });
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(loginPage(''));
  }

  // 4a. 本地同步库直通通道（支持 GET 拉取与 POST 合并，消除 file:// 与 http:// 数据分裂）
  if (pathname === '/api/feishu/sync') {
    if (req.method === 'GET') {
      return sendJson(res, 200, { ok: true, data: loadStore() });
    }
    if (req.method === 'POST') {
      try {
        const parsed = await readBody(req);
        const current = loadStore();
        const merged = mergeAll(current, parsed.data || {});
        saveStore(merged);
        return sendJson(res, 200, {
          ok: true,
          data: merged,
          feishu: { synced: false, disabled: true, reason: '本地同步库已实时合并落盘' }
        });
      } catch (e) {
        return sendJson(res, 400, { ok: false, error: e.message });
      }
    }
  }

  // 4b. 局域网双端同步接口（带账号口令）
  if (req.method === 'POST' && pathname === '/api/sync') {
    try {
      const parsed = await readBody(req);
      const action = String(parsed.action || 'push');
      if (action === 'chpass') {
        const v = checkSyncAuth(parsed);
        if (!v.ok) return sendJson(res, v.status || 401, { ok: false, error: v.error });
        const np = String(parsed.newPass || '');
        if (np.length < 8) return sendJson(res, 400, { ok: false, error: '新口令至少 8 位' });
        const a = loadAuth();
        a.salt = crypto.randomBytes(16).toString('hex');
        a.hash = hashPassword(np, a.salt);
        a.fail = 0; a.until = 0;
        saveAuth(a);
        return sendJson(res, 200, { ok: true, changed: true });
      }
      const authRes = checkSyncAuth(parsed);
      if (!authRes.ok) return sendJson(res, authRes.status || 401, { ok: false, error: authRes.error });
      if (action === 'pull') {
        return sendJson(res, 200, { ok: true, data: loadStore() });
      }
      const current = loadStore();
      const merged = mergeAll(current, parsed.data || {});
      saveStore(merged);
      return sendJson(res, 200, { ok: true, created: !!authRes.created, data: merged });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  // 5a. 小米手环健康体征接口
  if (pathname === '/api/health' && req.method === 'GET') {
    try {
      if (!fs.existsSync(HEALTH_FILE)) {
        try { cp.execFileSync('python', [EXTRACT_HEALTH_SCRIPT], { encoding: 'utf-8', timeout: 15000 }); } catch (e) {}
      }
      if (fs.existsSync(HEALTH_FILE)) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        return res.end(fs.readFileSync(HEALTH_FILE, 'utf-8'));
      }
      return sendJson(res, 404, { ok: false, error: '暂无健康数据' });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/health/sync' && req.method === 'POST') {
    cp.execFile('python', [SYNC_HEALTH_SCRIPT], { encoding: 'utf-8', timeout: 45000 }, (error) => {
      if (error) {
        try { cp.execFileSync('python', [EXTRACT_HEALTH_SCRIPT], { encoding: 'utf-8', timeout: 15000 }); } catch (e) {}
      }
      try {
        const raw = fs.readFileSync(HEALTH_FILE, 'utf-8');
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        return res.end(raw);
      } catch (e) {
        return sendJson(res, 500, { ok: false, error: '读取健康数据失败: ' + e.message });
      }
    });
    return;
  }

  // 5b. 个人多市场投研系统实时桥接接口 (/api/invest & /api/invest/sync)
  if (pathname === '/api/invest' && req.method === 'GET') {
    try {
      if (fs.existsSync(INVEST_FILE)) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        return res.end(fs.readFileSync(INVEST_FILE, 'utf-8'));
      }
      return sendJson(res, 404, { ok: false, error: '暂无投研联动快照，请运行 python server/sync_invest.py sync 或外部 Taichu-Invest-Sys' });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/invest/sync' && req.method === 'POST') {
    cp.execFile('python', [SYNC_INVEST_SCRIPT, 'sync'], { encoding: 'utf-8', timeout: 35000 }, () => {
      try {
        if (fs.existsSync(INVEST_FILE)) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          return res.end(fs.readFileSync(INVEST_FILE, 'utf-8'));
        }
        return sendJson(res, 404, { ok: false, error: '同步未生成持仓快照，请先配置同花顺授权、导表或持仓数据.md' });
      } catch (e) {
        return sendJson(res, 500, { ok: false, error: '读取投资持仓快照失败: ' + e.message });
      }
    });
    return;
  }

  // 5b. 独自档案 Excel 动态重算同步接口
  if (pathname === '/api/duzi' && req.method === 'GET') {
    try {
      if (!fs.existsSync(DUZI_FILE)) {
        cp.execFileSync('python', [EXTRACT_DUZI_SCRIPT], { encoding: 'utf-8', timeout: 20000 });
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      return res.end(fs.readFileSync(DUZI_FILE, 'utf-8'));
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/duzi/sync' && req.method === 'POST') {
    cp.execFile('python', [EXTRACT_DUZI_SCRIPT], { encoding: 'utf-8', timeout: 25000 }, (err) => {
      if (err) return sendJson(res, 500, { ok: false, error: '解析独自档案 Excel 失败: ' + err.message });
      try {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        return res.end(fs.readFileSync(DUZI_FILE, 'utf-8'));
      } catch (e) {
        return sendJson(res, 500, { ok: false, error: e.message });
      }
    });
    return;
  }

  // 5c. 个人消费账本与商户打分避雷接口
  if (pathname === '/api/bills' && req.method === 'GET') {
    const forceRefresh = urlObj.searchParams && urlObj.searchParams.get('refresh') === '1';
    if (!forceRefresh && fs.existsSync(BILLS_CACHE_FILE)) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      return res.end(fs.readFileSync(BILLS_CACHE_FILE, 'utf-8'));
    }
    cp.execFile('python', [BILLS_SCRIPT, 'summary'], { encoding: 'utf-8', timeout: 15000 }, (error, stdout) => {
      if (error) {
        if (fs.existsSync(BILLS_CACHE_FILE)) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          return res.end(fs.readFileSync(BILLS_CACHE_FILE, 'utf-8'));
        }
        return sendJson(res, 500, { ok: false, error: '查询账本失败: ' + error.message });
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(stdout);
    });
    return;
  }

  if ((pathname === '/api/bills/party' || pathname === '/api/bills/rate') && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const pyProc = cp.spawn('python', [BILLS_SCRIPT, 'update_party']);
        let outStr = '';
        pyProc.stdout.on('data', d => { outStr += d; });
        pyProc.on('close', () => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(outStr || JSON.stringify({ ok: true, msg: '保存成功' }));
        });
        pyProc.stdin.write(body);
        pyProc.stdin.end();
      } catch (e) {
        sendJson(res, 500, { ok: false, error: e.message });
      }
    });
    return;
  }

  // 5d. 高信噪比 AI & 硬核工程科技资讯四源实时聚合接口（IT之家RSS + 产业科技 + GitHub热门 + HN极客）
  if (pathname === '/api/news' && req.method === 'GET') {
    const force = urlObj.searchParams.get('force') === '1';
    try {
      if (!force && fs.existsSync(NEWS_CACHE_FILE)) {
        const st = fs.statSync(NEWS_CACHE_FILE);
        if (Date.now() - st.mtimeMs < 300000) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          return res.end(fs.readFileSync(NEWS_CACHE_FILE, 'utf-8'));
        }
      }
    } catch (e) {}

    const techKw = /AI|人工智能|大模型|智能体|Agent|MCP|DeepSeek|Claude|GPT|Gemini|Qwen|千问|智谱|开源|机器人|具身|芯片|半导体|光刻|算力|云计算|软件工程|传感器|自动化|英伟达|NVIDIA|华为|鸿蒙/i;
    const stockNoise = /涨幅|跌幅|涨超|跌超|刷新日高|刷新日低|盘前|盘中|成交额|主力资金|净流入|净流出|跌停|涨停|收盘|开盘|股价|市值蒸发|指数/;

    const tasks = await Promise.allSettled([
      // 源 1：IT之家实时中文科技/AI RSS (毫秒级国内直连)
      (async () => {
        const xml = await fetchHttpsText('https://www.ithome.com/rss/', 3800);
        const items = [];
        const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
        for (const blk of blocks) {
          const title = ((blk.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/) || blk.match(/<title>([\s\S]*?)<\/title>/)) || [])[1] || '';
          const link = ((blk.match(/<link>([\s\S]*?)<\/link>/)) || [])[1] || '';
          const pub = ((blk.match(/<pubDate>([\s\S]*?)<\/pubDate>/)) || [])[1] || '';
          const descRaw = ((blk.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/) || blk.match(/<description>([\s\S]*?)<\/description>/)) || [])[1] || '';
          const unescaped = descRaw.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
          const cleanTitle = title.replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
          const digest = unescaped.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 110);
          if (cleanTitle && techKw.test(cleanTitle + ' ' + digest)) {
            const dObj = pub ? new Date(pub) : null;
            const tStr = (dObj && !isNaN(dObj)) ? new Date(dObj.getTime() + 8 * 3600000).toISOString().replace('T', ' ').slice(0, 16) : '';
            items.push({ id: 'it_' + Buffer.from(link || cleanTitle).toString('base64').slice(0, 12), source: 'IT之家·实时', title: cleanTitle, summary: digest, digest, time: tStr, showtime: tStr, url: link.trim() });
          }
          if (items.length >= 8) break;
        }
        return items;
      })(),
      // 源 2：产业科技快讯（去噪股市涨跌水贴）
      (async () => {
        const raw = await fetchHttpsText('https://newsapi.eastmoney.com/kuaixun/v1/getlist_102_ajaxResult_100_1_.html', 3800);
        const jsonStr = raw.replace(/^var\s+ajaxResult\s*=\s*/, '').replace(/;\s*$/, '');
        const data = JSON.parse(jsonStr);
        const items = [];
        for (const it of (data.LivesList || [])) {
          const text = (it.title || '') + ' ' + (it.digest || '');
          if (techKw.test(text) && !stockNoise.test(it.title || '')) {
            const cleanTitle = (it.title || '').replace(/^【[^】]+】/, '').trim() || it.title;
            const cleanDigest = (it.digest || '').replace(/^【[^】]+】/, '').trim().slice(0, 110);
            items.push({ id: 'em_' + (it.id || Math.random()), source: '产业快讯', title: cleanTitle, summary: cleanDigest, digest: cleanDigest, time: it.showtime || '', showtime: it.showtime || '', url: it.url_w || it.url_m || 'https://finance.eastmoney.com/kuaixun.html' });
          }
          if (items.length >= 6) break;
        }
        return items;
      })(),
      // 源 3：GitHub 近期活跃高星 AI / Agent 开源仓库（携带完整英文简介与标签供双保险汉化导读）
      (async () => {
        const since = new Date(Date.now() - 25 * 86400000).toISOString().slice(0, 10);
        const ghRaw = await fetchHttpsText(`https://api.github.com/search/repositories?q=topic:ai+created:>${since}&sort=stars&order=desc&per_page=6`, 4200);
        const ghData = JSON.parse(ghRaw);
        return (ghData.items || []).map(repo => ({
          id: 'gh_' + repo.id,
          source: `GitHub ⭐${repo.stargazers_count}`,
          title: `[开源新秀] ${repo.full_name}：${(repo.description || '近期飙升 AI 开源工具').slice(0, 68)}`,
          summary: `语言: ${repo.language || 'Multi'} · 近期新增高星开源项目 · 更新于 ${(repo.pushed_at || '').slice(0, 10)}`,
          digest: repo.description || '',
          time: (repo.pushed_at || '').replace('T', ' ').slice(0, 16),
          showtime: (repo.pushed_at || '').replace('T', ' ').slice(0, 16),
          url: repo.html_url,
          _enRaw: true,
          _kind: 'gh',
          _repoName: repo.full_name,
          _enTitle: repo.name,
          _enDesc: repo.description || '',
          _topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 5).join(', ') : '',
          _lang: repo.language || 'Multi',
          _stars: repo.stargazers_count || 0
        }));
      })(),
      // 源 4：Hacker News 全球极客最新 AI / LLM 热帖（提取作者正文自述供精准中文导读）
      (async () => {
        const hnRaw = await fetchHttpsText('https://hn.algolia.com/api/v1/search_by_date?query=LLM%20OR%20Claude%20OR%20DeepSeek%20OR%20MCP&tags=story&numericFilters=points>15&hitsPerPage=6', 4000);
        const hnData = JSON.parse(hnRaw);
        return (hnData.hits || []).filter(h => h.title).map(h => {
          const dt = h.created_at ? h.created_at.replace('T', ' ').slice(0, 16) : '';
          const rawStory = String(h.story_text || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const msg = `Hacker News 极客实时热议（热度 ${h.points || 20}🔥 · 评论 ${h.num_comments || 0}）`;
          return {
            id: 'hn_' + h.objectID,
            source: `HN ${h.points || 20}🔥`,
            title: h.title,
            summary: msg,
            digest: msg,
            time: dt,
            showtime: dt,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
            _enRaw: true,
            _kind: 'hn',
            _enTitle: h.title,
            _enDesc: rawStory,
            _points: h.points || 20,
            _comments: h.num_comments || 0
          };
        });
      })()
    ]);

    const listOut = [];
    const seenDesc = new Set();
    for (const r of tasks) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        for (const x of r.value) {
          const dedupKey = (x._enDesc || x.title || '').trim().toLowerCase().slice(0, 50);
          if (dedupKey && seenDesc.has(dedupKey)) continue;
          if (dedupKey) seenDesc.add(dedupKey);
          listOut.push(x);
        }
      }
    }

    // 执行双保险英文汉化 + 一句话白话导读（命中本地缓存 0ms，新帖自动批处理落盘）
    await enrichEnglishNewsItems(listOut);

    const finalItems = listOut.slice(0, 24);
    const resultObj = { ok: true, updatedAt: Date.now(), items: finalItems, list: finalItems };
    if (finalItems.length > 0) {
      try { fs.writeFileSync(NEWS_CACHE_FILE, JSON.stringify(resultObj), 'utf-8'); } catch (e) {}
    }
    return sendJson(res, 200, resultObj);
  }

  // 5e. AI 大模型代理与 SSE 流式转发接口（自动安全代填服务端默认密钥）
  if ((pathname === '/api/ai/proxy' || pathname === '/api/ai/stream') && req.method === 'POST') {
    CFG = loadConfig();
    const payload = await readBody(req);
    let rawBase = String(payload.endpoint || payload.baseUrl || (CFG.ai && CFG.ai.baseUrl) || 'https://open.bigmodel.cn/api/paas/v4').trim().replace(/\/+$/, '');
    const endpoint = /\/chat\/completions$/i.test(rawBase) ? rawBase : (rawBase + '/chat/completions');
    let apiKey = String(payload.apiKey || '').trim();
    if (!apiKey || apiKey === '__SERVER_DEFAULT__') {
      apiKey = String((CFG.ai && CFG.ai.apiKey) || '').trim();
    }
    if (!apiKey) {
      return sendJson(res, 400, { error: '未配置大模型 API Key，请在设置中填入' });
    }
    const reqData = payload.data ? Object.assign({}, payload.data) : {
      model: payload.model || (CFG.ai && CFG.ai.model) || 'glm-4-flash-250414',
      messages: payload.messages || [],
      temperature: payload.temperature ?? 0.55
    };
    const isStream = pathname === '/api/ai/stream' || !!reqData.stream;
    if (isStream) reqData.stream = true;

    try {
      const uObj = new URL(endpoint);
      const postData = JSON.stringify(reqData);
      const client = uObj.protocol === 'http:' ? http : https;
      const options = {
        hostname: uObj.hostname,
        port: uObj.port || (uObj.protocol === 'http:' ? 80 : 443),
        path: uObj.pathname + (uObj.search || ''),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + apiKey,
          'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 65000
      };
      const pReq = client.request(options, (pRes) => {
        if (isStream && pRes.statusCode >= 200 && pRes.statusCode < 300) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'Access-Control-Allow-Origin': '*'
          });
          pRes.pipe(res);
          return;
        }
        let resBody = '';
        pRes.on('data', d => { resBody += d; });
        pRes.on('end', () => {
          res.writeHead(pRes.statusCode || 200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(resBody);
        });
      });
      pReq.on('error', (e) => sendJson(res, 500, { error: '大模型代理请求失败: ' + e.message }));
      pReq.write(postData);
      pReq.end();
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
    return;
  }

  // 6. 静态文件分发
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    if (ext === '.js' || ext === '.json' || ext === '.html') {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
  }
});

if (require.main === module) {
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.log('[网关] 端口 ' + PORT + ' 已在运行中，跳过重复监听。');
      process.exit(0);
    }
    console.error('[网关启动失败]', err);
    process.exit(1);
  });
  server.listen(PORT, '0.0.0.0', () => {
    const ip = getLanIp();
    const tsIp = getTailscaleIp();
    console.log('====================================================');
    console.log('🌿 太初的工作台 v9.3 · 本地智能网关已启动！');
    console.log('💻 电脑端直通地址 (免输口令): http://localhost:' + PORT);
    console.log('📱 手机端同WiFi局域网地址:   http://' + ip + ':' + PORT);
    if (tsIp) console.log('🌐 Tailscale 异地直连地址:   http://' + tsIp + ':' + PORT);
    console.log('====================================================');
    const proxyScript = path.join(__dirname, 'cloud_session_proxy.js');
    if (fs.existsSync(proxyScript)) {
      try { require(proxyScript).start(); } catch (e) {}
    }
  });
}

module.exports = server;
