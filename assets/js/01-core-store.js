/* ============================================================
   1. 本地优先存储抽象层 (Store) + 跨源自动桥接
   ============================================================ */
const Store = (() => {
  const NS  = 'taichu_os:';
  const SEC = 'taichu_os$secret:';
  const TOMB_TTL = 30 * 864e5;
  const driver = {
    get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k,v){
      try { localStorage.setItem(k, JSON.stringify(v)); return true; }
      catch(e){ UI.toast('本地存储已满，请先导出备份'); return false; }
    },
    remove(k){ localStorage.removeItem(k); },
    keys(){ return Object.keys(localStorage); }
  };
  const now = () => Date.now();
  function mergeList(a, b, key = ''){
    const m = new Map();
    for (const it of [...(a || []), ...(b || [])]) {
      if (!it || !it.id) continue;
      const prev = m.get(it.id);
      if (!prev || (it._u || 0) > (prev._u || 0)) m.set(it.id, it);
    }
    const merged = [...m.values()];
    if (key === 'long_plans' || key === 'short_plans') {
      const byTxt = new Map();
      const out = [];
      for (const it of merged) {
        if (it._d) { out.push(it); continue; }
        const sig = String(it.title || it.text || '').trim();
        if (!sig) { out.push(it); continue; }
        const prev = byTxt.get(sig);
        if (!prev) {
          byTxt.set(sig, it);
        } else {
          const prevSeed = String(prev.id).startsWith('seed_');
          const curSeed = String(it.id).startsWith('seed_');
          if (prevSeed && !curSeed) byTxt.set(sig, it);
          else if (!prevSeed && curSeed) { /* 忽略重复默认种子 */ }
          else if ((it._u || 0) > (prev._u || 0)) byTxt.set(sig, it);
        }
      }
      return [...out, ...byTxt.values()];
    }
    return merged;
  }
  return {
    get(key, fallback = null){
      const v = driver.get(NS + key);
      return v === null || v === undefined ? fallback : v;
    },
    set(key, val, silent = false){
      const ok = driver.set(NS + key, val);
      if (ok && !silent) this._touch();
      return ok;
    },
    remove(key){ driver.remove(NS + key); this._touch(); },
    list(key, sort){
      const raw = this.get(key, []);
      if (!Array.isArray(raw)) return [];
      const cut = now() - TOMB_TTL;
      const alive = [], keep = [];
      for (const it of raw) {
        if (it && it._d) { if ((it._u || 0) > cut) keep.push(it); continue; }
        if (it) { alive.push(it); keep.push(it); }
      }
      if (keep.length !== raw.length) driver.set(NS + key, keep);
      return sort ? alive.sort(sort) : alive;
    },
    upsert(key, item){
      const raw = this.get(key, []);
      const it = Object.assign({}, item);
      if (!it.id) it.id = Util.uid();
      it._u = now();
      delete it._d;
      const i = raw.findIndex(x => x && x.id === it.id);
      if (i >= 0) raw[i] = Object.assign({}, raw[i], it); else raw.push(it);
      this.set(key, raw);
      return it;
    },
    softDelete(key, id){
      const raw = this.get(key, []);
      const i = raw.findIndex(x => x && x.id === id);
      if (i >= 0) raw[i] = { id, _d: 1, _u: now() };
      else raw.push({ id, _d: 1, _u: now() });
      this.set(key, raw);
    },
    incr(key, n = 1){
      const raw = this.get(key, []);
      for (let i = 0; i < n; i++) raw.push({ id: Util.uid(), _u: now() });
      this.set(key, raw);
      return this.count(key);
    },
    count(key){ return this.list(key).length; },
    getDaily(key, fallback = null){ return this.get(key + ':' + Util.today(), fallback); },
    setDaily(key, val){ return this.set(key + ':' + Util.today(), val); },
    incrDaily(key, n = 1){ return this.incr(key + ':' + Util.today(), n); },
    getSecret(key){ return driver.get(SEC + key); },
    setSecret(key, val){ return driver.set(SEC + key, val); },
    migrate(){
      if (this.get('_migrated')) return 0;
      let n = 0;
      driver.keys().filter(k => k.startsWith(NS)).forEach(k => {
        const v = driver.get(k);
        if (!Array.isArray(v) || !v.length) return;
        let touched = false;
        const fixed = v.map((it, idx) => {
          if (!it || typeof it !== 'object') return it;
          const o = Object.assign({}, it);
          if (!o.id) { o.id = 'm' + idx + '_' + Date.now().toString(36); touched = true; }
          if (!o._u) { o._u = 1; touched = true; }
          return o;
        });
        if (touched) { driver.set(k, fixed); n++; }
      });
      this.set('_migrated', Date.now(), true);
      return n;
    },
    _touch(){
      driver.set(NS + '_lastWrite', now());
      if (typeof Sync !== 'undefined' && Sync.on && Sync.on()) Sync.schedule();
      if (typeof FeishuSync !== 'undefined') FeishuSync.schedule();
    },
    mergeList,
    dedupLocalPlans(){
      ['long_plans', 'short_plans'].forEach(key => {
        const raw = this.get(key, null);
        if (!Array.isArray(raw) || raw.length < 2) return;
        const deduped = mergeList(raw, [], key);
        if (deduped.length !== raw.length) driver.set(NS + key, deduped);
      });
    },
    mergeRemote(remote){
      if (!remote || typeof remote !== 'object') return 0;
      let changed = 0;
      for (const [key, rv] of Object.entries(remote)) {
        if (key.startsWith('_') || /cache|snapshot|zh_dict|^test_item$/i.test(key)) continue;
        const lv = this.get(key, null);
        if (Array.isArray(rv)) {
          const merged = mergeList(Array.isArray(lv) ? lv : [], rv, key);
          if (JSON.stringify(merged) !== JSON.stringify(lv)) { driver.set(NS + key, merged); changed++; }
        } else if (lv === null || lv === undefined) {
          driver.set(NS + key, rv); changed++;
        }
      }
      return changed;
    },
    dump(){
      const data = {};
      driver.keys().filter(k => k.startsWith(NS)).forEach(k => {
        const shortK = k.slice(NS.length);
        if (!shortK.startsWith('_') && !/cache|snapshot|zh_dict|^test_item$/i.test(shortK)) {
          data[shortK] = driver.get(k);
        }
      });
      return data;
    },
    exportAll(){
      return { app:'太初的工作台', version:9, exportedAt:new Date().toISOString(), data:this.dump() };
    },
    exportFile(){
      const blob = new Blob([JSON.stringify(this.exportAll(), null, 2)], {type:'application/json'});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '太初备份-' + Util.today() + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      this.set('_lastBackup', now(), true);
      UI.toast('📦 已导出全量 JSON 备份文件');
      Settings.refreshBackupInfo();
    },
    importFile(input){
      const f = input.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = e => {
        try {
          const parsed = JSON.parse(e.target.result);
          if (!parsed.data) throw new Error('bad');
          const n = this.mergeRemote(parsed.data);
          UI.toast('✅ 已智能合并 ' + n + ' 项记录');
          App.refresh();
        } catch(err){ UI.toast('❌ 备份文件格式无法识别'); }
      };
      r.readAsText(f);
      input.value = '';
    },
    wipe(){
      UI.modal(`
        <h3 style="margin-bottom:8px;color:var(--danger)">⚠️ 确定清空浏览器本地缓存数据？</h3>
        <p class="hint" style="margin-bottom:14px">此操作将清空当前浏览器存储的短期计划与随手记，不会删除 0.资料 中的 Excel、手环与 SQLite 账本原件。</p>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button class="btn ghost sm" onclick="UI.closeModal()">取消</button>
          <button class="btn danger sm" onclick="Object.keys(localStorage).filter(k=>k.startsWith('taichu_os:')).forEach(k=>localStorage.removeItem(k));location.reload()">确认清空并刷新</button>
        </div>
      `);
    }
  };
})();

const Util = {
  today(){
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  },
  dateOf(d){
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  },
  uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); },
  esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); },
  fmtMin(m){
    m = Math.max(0, Math.round(Number(m) || 0));
    return m >= 60 ? `${Math.floor(m/60)}h ${m%60}m` : `${m}m`;
  },
  fmtMinCn(m){
    m = Math.max(0, Math.round(Number(m) || 0));
    return m >= 60 ? `${Math.floor(m/60)}小时${m%60}分` : `${m}分钟`;
  }
};

/* ============================================================
   2. 动态网关寻址与心跳监测 (消除 127.0.0.1 硬编码与离线误报)
   ============================================================ */
const Api = {
  online: false,
  lanIp: '127.0.0.1',
  port: 3210,
  base(){
    return location.protocol === 'file:' ? 'http://127.0.0.1:3210' : '';
  },
  url(p){
    return this.base() + p;
  },
  async ping(){
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 1800);
      const r = await fetch(this.url('/api/ping?_=' + Date.now()), { signal: ctrl.signal });
      clearTimeout(tid);
      if (r.ok) {
        const j = await r.json();
        this.online = !!j.ok;
        this.lanIp = j.lanIp || '127.0.0.1';
        this.tailscaleIp = j.tailscaleIp || '';
        this.port = j.port || 3210;
        this.updateUI();
        return true;
      }
    } catch(e){}
    this.online = false;
    this.updateUI();
    return false;
  },
  updateUI(){
    const dot = document.getElementById('gwStatusDot');
    const title = document.getElementById('gwStatusTitle');
    const sub = document.getElementById('gwStatusSub');
    const st = document.getElementById('syncState');
    if (dot) dot.className = 'status-dot ' + (this.online ? 'online' : 'offline');
    if (title) title.textContent = this.online ? '本地网关在线 (:3210)' : '纯本地离线快照模式';
    if (sub) sub.textContent = this.online ? `局域网 http://${this.lanIp}:${this.port}` : '健康/账本/档案已全部离线可读';
    if (st) {
      st.textContent = this.online ? '🟢 网关已连接' : '🟡 离线快照就绪';
      st.className = 'tag ' + (this.online ? 'ok' : 'warn');
    }
  },
  showGatewayModal(){
    UI.modal(`
      <h3 style="margin-bottom:8px;display:flex;align-items:center;gap:8px">
        <span class="status-dot ${this.online ? 'online' : 'offline'}"></span>
        <span>${this.online ? '本地智能网关运行正常' : '当前处于纯本地离线快照模式'}</span>
      </h3>
      <div style="background:var(--card-sub);border:1px solid var(--line);border-radius:11px;padding:12px 14px;font-size:12.5px;line-height:1.65;margin-bottom:14px">
        ${this.online
          ? `✅ <b>电脑直通地址（免输口令）</b>：<a href="http://localhost:${this.port}" target="_blank">http://localhost:${this.port}</a><br>
             📱 <b>手机同 WiFi 物理局域网地址</b>：<code>http://${this.lanIp}:${this.port}</code><br>
             ${this.tailscaleIp ? `🌐 <b>Tailscale 异地组网直连</b>：<code>http://${this.tailscaleIp}:${this.port}</code><br>` : ''}
             🛡️ <b>隐私隔离已加固</b>：<code>0.资料</code> 下的原始 PDF/Excel/SQLite 已在网关层严格封锁，仅放行前端脱敏快照。`
          : `💡 <b>全离线双轨底座生效中</b>：即便后台服务未启动，您的<b>小米手环健康、消费账本、独自档案、实时股票与气象</b>依然 100% 正常可用！<br><br>
             如需使用「立即云端拉取手环」或「在线重算 Excel」，可随时双击项目目录下的：<br>
             <code>start_dashboard.bat</code>`}
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" onclick="Api.ping().then(ok=>UI.toast(ok?'🟢 网关已连通':'🟡 网关未启动'))">🔄 重新检测</button>
        <button class="btn sm" onclick="UI.closeModal()">好的</button>
      </div>
    `);
  }
};

/* ============================================================
   3. 敏感金额一键隐私防窥引擎 (Privacy Masking)
   ============================================================ */
const Privacy = {
  isMasked(){
    return document.documentElement.getAttribute('data-privacy') !== 'open';
  },
  set(masked){
    document.documentElement.setAttribute('data-privacy', masked ? 'masked' : 'open');
    Store.set('privacy_masked', masked, true);
    this.syncBtn();
    if (typeof App !== 'undefined' && App.currentPage === 'market' && typeof Market !== 'undefined') {
      Market.renderCachedIfNeeded();
    }
  },
  toggle(){
    const next = !this.isMasked();
    this.set(next);
    UI.toast(next ? '🙈 已开启敏感金额防窥遮罩（悬停单数字可临时查看）' : '👁️ 已切换为敏感金额明文显示');
  },
  syncBtn(){
    const btn = document.getElementById('privacyToggleBtn');
    if (!btn) return;
    const m = this.isMasked();
    btn.textContent = m ? '🙈 金额已隐藏' : '👁️ 金额已显示';
    btn.classList.toggle('active-priv', m);
  },
  money(formattedStr, maskStr = '¥ •••,•••'){
    return `<span class="priv-amt" title="防窥保护中：悬停临时查看，点击顶栏可全局显隐"><span class="priv-real">${formattedStr}</span><span class="priv-mask">${maskStr}</span></span>`;
  }
};

/* ============================================================
   4. 通用 UI 模态框与 Ctrl+K 全局快捷命令面板
   ============================================================ */
const UI = {
  toast(msg){
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(this._t);
    this._t = setTimeout(() => t.classList.remove('on'), 2400);
  },
  modal(html, maxWidth = 510){
    const mask = document.getElementById('globalModalMask');
    const box = document.getElementById('globalModalBox');
    if (!mask || !box) return;
    box.style.maxWidth = maxWidth + 'px';
    box.innerHTML = html;
    mask.classList.add('on');
  },
  closeModal(){
    const mask = document.getElementById('globalModalMask');
    if (mask) mask.classList.remove('on');
  }
};

const CmdPalette = {
  items: [
    { icon:'🖥️', title:'前往：桌面全景总览', hint:'Alt+1', run:()=>App.go('desk') },
    { icon:'🎯', title:'前往：计划灯塔（长短期目标）', hint:'Alt+2', run:()=>App.go('plan') },
    { icon:'🫀', title:'前往：身体健康与睡眠大屏', hint:'Alt+3', run:()=>App.go('health') },
    { icon:'💪', title:'打开：健身训练专属舱 (新窗口)', hint:'外链', run:()=>Fitness.openExternal() },
    { icon:'💎', title:'前往：理财投资与核心实盘持仓', hint:'Alt+4', run:()=>App.go('market') },
    { icon:'📈', title:'直达：个人总净值复利曲线 & 储蓄率 (Ghostfolio)', hint:'净值', run:()=>App.go('market') },
    { icon:'🟩', title:'直达：半年 26 周自律绿格子热力矩阵 (Heatmap)', hint:'热力图', run:()=>App.go('recap') },
    { icon:'💰', title:'前往：个人消费账本与商户避雷榜', hint:'Alt+5', run:()=>App.go('money') },
    { icon:'✨', title:'前往：太初流式 AI 智能参谋', hint:'Alt+6', run:()=>App.go('assistant') },
    { icon:'🤖', title:'前往：AI 与硬核工程科技前沿雷达', hint:'Alt+7', run:()=>App.go('ai') },
    { icon:'📜', title:'前往：独自全景档案 (2024~2026(演示))', hint:'Alt+8', run:()=>App.go('duzi') },
    { icon:'🗺️', title:'直达：中国 5 城示例出游点亮地图', hint:'地图', run:()=>{ App.go('duzi'); Duzi.switchTab('trips'); } },
    { icon:'📊', title:'前往：本周五维全景复盘看板', hint:'Alt+9', run:()=>App.go('recap') },
    { icon:'🙈', title:'切换：敏感金额隐私防窥打码 / 明文', hint:'防窥', run:()=>Privacy.toggle() },
    { icon:'🌌', title:'主题：切换至「曜石黑金」暗色模式', hint:'Dark', run:()=>Theme.set('theme-a') },
    { icon:'☁️', title:'主题：切换至「晴空冰晶」浅蓝白模式', hint:'Light', run:()=>Theme.set('theme-c') },
    { icon:'🌿', title:'主题：切换至「汝窑草木」东方森系模式', hint:'Green', run:()=>Theme.set('theme-b') },
    { icon:'📤', title:'安全：立即导出全站 JSON 备份文件', hint:'备份', run:()=>Store.exportFile() }
  ],
  open(){
    UI.modal(`
      <div style="margin-bottom:10px">
        <input type="text" id="cmdSearchIn" placeholder="🔍 输入关键字快速跳转或执行动作 (↑↓ 选择，Enter 执行，Esc 关闭)..." oninput="CmdPalette.filter(this.value)" onkeydown="CmdPalette.onKey(event)" style="font-size:14px;padding:10px 12px">
      </div>
      <div id="cmdListWrap" style="max-height:330px;overflow-y:auto;display:flex;flex-direction:column;gap:3px"></div>
    `, 540);
    this._idx = 0;
    this.filter('');
    setTimeout(() => document.getElementById('cmdSearchIn')?.focus(), 40);
  },
  filter(kw){
    kw = (kw || '').trim().toLowerCase();
    this._filtered = this.items.filter(x => !kw || x.title.toLowerCase().includes(kw) || x.hint.toLowerCase().includes(kw));
    this._idx = 0;
    this.paint();
  },
  paint(){
    const w = document.getElementById('cmdListWrap');
    if (!w) return;
    w.innerHTML = this._filtered.length ? this._filtered.map((it, i) => `
      <div class="cmd-item ${i === this._idx ? 'active' : ''}" onclick="CmdPalette.exec(${i})">
        <span>${it.icon} ${it.title}</span>
        <span class="kbd">${it.hint}</span>
      </div>
    `).join('') : '<div class="empty">无匹配命令</div>';
  },
  onKey(e){
    if (e.key === 'ArrowDown') { e.preventDefault(); this._idx = (this._idx + 1) % Math.max(1, this._filtered.length); this.paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this._idx = (this._idx - 1 + Math.max(1, this._filtered.length)) % Math.max(1, this._filtered.length); this.paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); this.exec(this._idx); }
  },
  exec(i){
    const it = this._filtered[i];
    UI.closeModal();
    if (it && it.run) it.run();
  }
};

const Theme = {
  colors: { 'theme-a':'#0A0E12', 'theme-b':'#ECEAE2', 'theme-c':'#EEF3FA', 'theme-d':'#F5EFE6' },
  set(cls){
    document.documentElement.setAttribute('data-theme', cls);
    Store.set('theme', cls, true);
    document.querySelectorAll('#themeBar button').forEach(b => b.classList.toggle('on', b.dataset.t === cls));
    const m = document.getElementById('metaThemeColor');
    if (m) m.setAttribute('content', this.colors[cls] || '#EEF3FA');
  },
  init(){
    this.set(Store.get('theme', 'theme-c'));
    Privacy.syncBtn();
  }
};

const Sync = {
  DEBOUNCE: 3500, _timer: null, _busy: false,
  cfg(){ return Store.get('_sync', { on:false, user:'' }); },
  on(){ return !!this.cfg().on; },
  pass(){ return Store.getSecret('syncPass') || ''; },
  async call(action, extra = {}){
    const c = this.cfg();
    const r = await fetch(Api.url('/api/sync'), {
      method:'POST', headers:{ 'content-type':'application/json' },
      body: JSON.stringify(Object.assign({ action, user:c.user, pass:this.pass() }, extra))
    });
    const j = await r.json().catch(() => ({ error:'返回格式错误' }));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  },
  async enable(user, pass){
    user = (user || '').trim().toLowerCase();
    if (user.length < 3) return UI.toast('同步标识至少 3 个字符');
    if ((pass || '').length < 8) return UI.toast('同步口令至少 8 位');
    Store.set('_sync', { on:true, user }, true);
    Store.setSecret('syncPass', pass);
    try {
      const j = await this.call('push', { data: Store.dump() });
      if (j.data) Store.mergeRemote(j.data);
      Store.set('_syncAt', Date.now(), true);
      UI.toast('🔐 多端同步已开启并完成合并');
      Settings.render(); App.refresh();
    } catch(e){
      UI.toast('已保存配置，待网关连通后自动同步');
      Settings.render();
    }
  },
  disable(){ Store.set('_sync', { on:false, user:'' }, true); Store.setSecret('syncPass', ''); UI.toast('已关闭口令同步'); Settings.render(); },
  async changePass(np){
    if ((np || '').length < 8) return UI.toast('新口令至少 8 位');
    try { await this.call('chpass', { newPass: np }); Store.setSecret('syncPass', np); UI.toast('口令已更新'); }
    catch(e){ UI.toast(e.message); }
  },
  async pull(loud){
    if (!this.on() || this._busy) return;
    this._busy = true;
    try {
      const j = await this.call('pull');
      const n = Store.mergeRemote(j.data || {});
      Store.set('_syncAt', Date.now(), true);
      if (n) App.refresh();
      if (loud) UI.toast(n ? `已合并 ${n} 项更新` : '当前已是最新数据');
    } catch(e){ if (loud) FeishuSync.syncNow(true); }
    finally { this._busy = false; }
  },
  schedule(){
    if (!this.on()) return;
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.push(), this.DEBOUNCE);
  },
  async push(){
    if (!this.on() || this._busy) return;
    this._busy = true;
    try {
      const j = await this.call('push', { data: Store.dump() });
      if (j.data) Store.mergeRemote(j.data);
      Store.set('_syncAt', Date.now(), true);
    } catch(e){} finally { this._busy = false; }
  },
  init(){ if (this.on()) this.pull(false); }
};

const FeishuSync = {
  _t: null,
  schedule(){
    clearTimeout(this._t);
    this._t = setTimeout(() => this.syncNow(false), 2500);
  },
  async pullInitial(){
    try {
      const r = await fetch(Api.url('/api/feishu/sync'));
      if (r.ok) {
        const j = await r.json();
        if (j && j.data) {
          const n = Store.mergeRemote(j.data);
          if (n) App.refresh();
        }
      }
    } catch(e){}
  },
  async syncNow(loud){
    try {
      const r = await fetch(Api.url('/api/feishu/sync'), {
        method:'POST', headers:{ 'content-type':'application/json' },
        body: JSON.stringify({ data: Store.dump() })
      });
      if (!r.ok) throw new Error('offline');
      const j = await r.json();
      if (j && j.data) {
        const n = Store.mergeRemote(j.data);
        if (n) App.refresh();
      }
      Store.set('_syncAt', Date.now(), true);
      if (loud) UI.toast('✅ 已与本地网关存储库完成双向合并');
    } catch(e){
      if (loud) Api.showGatewayModal();
    }
  }
};
