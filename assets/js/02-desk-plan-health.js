/* ============================================================
   5. 桌面总览 (Desk: 晨间黄金 3 秒视线 + 多城精准气象 + 快录日签)
   ============================================================ */
const Desk = {
  cities: {
    shanghai:  { name: '上海', lat: 31.23, lon: 121.47 },
    beijing:   { name: '北京', lat: 39.90, lon: 116.40 },
    hangzhou:  { name: '杭州', lat: 30.27, lon: 120.15 },
    shenzhen:  { name: '深圳', lat: 22.54, lon: 114.06 },
    nanjing:   { name: '南京', lat: 32.06, lon: 118.80 },
    xian:      { name: '西安', lat: 34.34, lon: 108.94 }
  },
  quotes: [
    { q:'「万物资始，乃统天。把宏大的长期目标拆成今天能勾掉的三件小事，久久为功。」', m:'宋代汝窑天青釉 · 极简秩序' },
    { q:'「盘前看逻辑，盘中看情绪，尾盘看承接；交易如系统工程，先算边界再行动。」', m:'包豪斯几何 · 理性克制' },
    { q:'「日拱一卒无有尽，功不唐捐终入海。身体、账户与专业认知，都在复利增长。」', m:'京都枯山水庭院 · 留白之境' },
    { q:'「不急不躁，先做确定性最高的那件事。架构越简洁，系统可靠性越高。」', m:'第一性原理 · 工程美学' }
  ],
  tickClock(){
    const d = new Date();
    const el = document.getElementById('liveClock');
    if (el) el.textContent = d.toTimeString().slice(0, 8);
    const gEl = document.getElementById('topGreeting');
    if (gEl) {
      const h = d.getHours();
      const greet = h < 6 ? '🌙 夜深了，开发者 · 早点休息养精蓄锐'
        : h < 11 ? '🌅 早安，开发者 · 今日主线清晰'
        : h < 14 ? '☀️ 午安，开发者 · 劳逸结合'
        : h < 19 ? '🌤️ 下午好，开发者 · 专注推进'
        : '🌆 晚上好，开发者 · 复盘沉淀';
      gEl.textContent = greet;
    }
  },
  getCityKey(){
    const k = Store.get('weather_city', 'shanghai');
    return this.cities[k] ? k : 'shanghai';
  },
  onCityChange(cityKey){
    if (!this.cities[cityKey]) return;
    Store.set('weather_city', cityKey, true);
    this.fetchWeather(true);
  },
  openCityPicker(){
    const sel = document.getElementById('weatherCitySelect');
    if (sel) sel.focus();
  },
  render(){
    Store.dedupLocalPlans();
    this.tickClock();
    if (!this._clockTimer) this._clockTimer = setInterval(() => this.tickClock(), 1000);

    const cityKey = this.getCityKey();
    const sel = document.getElementById('weatherCitySelect');
    if (sel) sel.value = cityKey;

    const cachedW = Store.getDaily('weatherCache_' + cityKey, null);
    if (cachedW) this.paintWeather(cachedW);
    else this.fetchWeather(false);

    // 1. 渲染东方美学日签
    const idx = Store.get('quoteIdx', 0) % this.quotes.length;
    const item = this.quotes[idx];
    const qEl = document.getElementById('deskQuote');
    const mEl = document.getElementById('deskAestheticMeta');
    if (qEl) qEl.textContent = item.q;
    if (mEl) mEl.textContent = `${Util.today()} · ${item.m}`;

    // 2. 渲染今日焦点行动与长期灯塔
    const longs = Store.list('long_plans');
    const shorts = Store.list('short_plans');
    const doneCnt = shorts.filter(x => x.done).length;
    const pBadge = document.getElementById('deskPlanBadge');
    if (pBadge) pBadge.textContent = `${doneCnt}/${shorts.length}`;

    const dlBox = document.getElementById('deskLongPlans');
    if (dlBox) {
      dlBox.innerHTML = longs.slice(0, 2).map(x => `
        <div style="margin-bottom:5px">
          <div style="display:flex;justify-content:space-between;font-size:11.5px">
            <span style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:82%">🏔️ ${Util.esc(x.title)}</span>
            <b class="num" style="color:var(--accent)">${x.pct}%</b>
          </div>
          <div class="bar" style="height:4.5px;margin:3px 0 0"><i style="width:${Math.min(100, Math.max(0, x.pct))}%"></i></div>
        </div>`).join('') || '<div class="hint">暂无长期目标</div>';
    }
    const dsBox = document.getElementById('deskShortPlans');
    if (dsBox) {
      // 未完成的优先排在上面，方便一眼勾选
      const sortedShorts = [...shorts].sort((a, b) => Number(!!a.done) - Number(!!b.done));
      dsBox.innerHTML = sortedShorts.slice(0, 4).map(x => `
        <div class="item ${x.done ? 'done' : ''}" onclick="Plan.toggleShort('${x.id}');Desk.render()" style="cursor:pointer;padding:6.5px 9px;margin-bottom:5px">
          <span class="box">${x.done ? '✓' : ''}</span>
          <span class="tag" style="font-size:10px;padding:1.5px 6px">${Util.esc(x.tag || '今日')}</span>
          <span class="grow" style="font-size:12.5px">${Util.esc(x.text)}</span>
        </div>`).join('') || '<div class="empty" style="padding:12px 0">今日待办已全部清空 🎉</div>';
    }

    // 3. 渲染随手记账摘要（严格执行：收入红 / 支出绿）
    const isInc = c => /收入|报销|工资|奖金|兼职|红包|收回/.test(c || '');
    const moneyList = Store.list('money');
    const ym = Util.today().slice(0, 7);
    const mItems = moneyList.filter(x => (x.date || '').startsWith(ym));
    const mOut = mItems.filter(x => !isInc(x.cat)).reduce((s, x) => s + (Number(x.amt) || 0), 0);
    const mIn  = mItems.filter(x => isInc(x.cat)).reduce((s, x) => s + (Number(x.amt) || 0), 0);
    const mb = document.getElementById('deskMoneyBadge');
    if (mb) {
      mb.textContent = mIn > 0 ? `本月 +¥${mIn.toFixed(0)} / -¥${mOut.toFixed(0)}` : `本月支出 -¥${mOut.toFixed(0)}`;
      mb.className = 'tag ' + (mIn > mOut ? 'in-tag' : 'out-tag');
    }
    const mr = document.getElementById('deskMoneyRecent');
    if (mr) {
      mr.innerHTML = moneyList.length
        ? moneyList.slice(-3).reverse().map(x => {
            const inc = isInc(x.cat);
            const amtHtml = Privacy.money(`${inc?'+':'-'}¥${Number(x.amt).toFixed(2)}`, `${inc?'+':'-'}¥••`);
            return `<div class="fast-feed-row"><span class="txt">${Util.esc(x.cat)} · ${Util.esc(x.note)}</span><b class="num ${inc?'amt-in':'amt-out'}">${amtHtml}</b></div>`;
          }).join('')
        : '<div style="padding:14px 0;text-align:center;font-size:11px">输入金额按回车即可秒记<br>（收入红 / 支出绿）</div>';
    }
    const ir = document.getElementById('deskIdeaRecent');
    if (ir) {
      const ideas = Store.list('ideas', (a, b) => (b._u || 0) - (a._u || 0));
      ir.innerHTML = ideas.length
        ? ideas.slice(0, 3).map(x => `
            <div class="fast-feed-row">
              <span class="txt" title="${Util.esc(x.text)}">${Util.esc(x.text)}</span>
              <button class="mini-act-btn" onclick="Idea.promoteToPlan('${x.id}')" title="一键转化为今日短期行动">➔待办</button>
            </div>`).join('')
        : '<div style="padding:14px 0;text-align:center;font-size:11px">记录突发灵感、项目构思或阅读摘录<br>可一键转为待办行动</div>';
    }

    // 4. 联动渲染首屏睡眠卡、AI雷达、行情快照与近18周微缩自律热力图
    if (typeof Health !== 'undefined') Health.renderDeskCard();
    if (typeof AiRadar !== 'undefined') AiRadar.renderDesk();
    if (typeof Market !== 'undefined') Market.renderCachedIfNeeded();
    if (typeof Heatmap !== 'undefined') Heatmap.renderDeskMini();
  },
  quickAddPlan(){
    const inp = document.getElementById('deskQuickPlanInput');
    if (!inp || !inp.value.trim()) return;
    Store.upsert('short_plans', { tag:'今日必办', text: inp.value.trim(), done: false });
    inp.value = '';
    this.render();
    UI.toast('🎯 已加入今日焦点行动');
  },
  quickAddExpense(){
    const cat = document.getElementById('deskExpCat')?.value || '餐饮';
    const amtEl = document.getElementById('deskExpAmt');
    const noteEl = document.getElementById('deskExpNote');
    const amt = parseFloat(amtEl?.value);
    if (isNaN(amt) || amt <= 0) return UI.toast('请输入有效金额');
    Store.upsert('money', { date: Util.today(), cat, amt, note: noteEl?.value?.trim() || cat });
    amtEl.value = ''; if (noteEl) noteEl.value = '';
    Store.incrDaily('recap_done', 1);
    this.render();
    UI.toast(`💰 已记入随手记：${cat} ¥${amt.toFixed(2)}`);
  },
  quickAddIdea(){
    const inp = document.getElementById('deskIdeaInput');
    if (!inp || !inp.value.trim()) return;
    Store.upsert('ideas', { text: inp.value.trim(), date: Util.today() });
    inp.value = '';
    Store.incrDaily('recap_done', 1);
    this.render();
    UI.toast('💡 灵感已收录至闪念库');
  },
  nextQuote(){
    Store.set('quoteIdx', (Store.get('quoteIdx', 0) + 1) % this.quotes.length, true);
    this.render();
  },
  outfitAdvice(temp, maxT, minT, rainProb, code){
    const rain = rainProb >= 45 || [51,53,55,61,63,65,80,81,82,95].includes(code);
    const diff = (maxT || temp) - (minT || temp);
    let topWear = '薄卫衣 / 长袖衬衫', bottomWear = '休闲直筒长裤', sportWear = '速干T恤 + 运动薄外套';
    if (temp >= 27) {
      topWear = '透气纯棉/速干短袖'; bottomWear = '凉感九分裤 / 短裤'; sportWear = '无袖训练背心 · 多补电解质';
    } else if (temp >= 21) {
      topWear = '短袖T恤 + 薄开衫备用'; bottomWear = '透气工装裤 / 运动长裤'; sportWear = '短袖直接开练 · 体表舒适';
    } else if (temp < 13) {
      topWear = '保暖内搭 + 防风夹克/羽绒'; bottomWear = '加绒或厚实长裤'; sportWear = '务必穿长袖充分热身防拉伤';
    } else if (temp < 17) {
      topWear = '针织毛衣 + 冲锋衣/夹克'; bottomWear = '厚款直筒长裤'; sportWear = '长袖训练服 · 练完防吹风';
    }
    if (diff >= 9) topWear += ' (温差大·洋葱穿法)';
    if (rain) sportWear = '☔ 备好雨具 · 建议室内铁馆训练';
    return `
      <div class="outfit-cell"><b>👕 上装建议</b>${topWear}</div>
      <div class="outfit-cell"><b>👖 下装搭配</b>${bottomWear}</div>
      <div class="outfit-cell"><b>🏃 训练/通勤</b>${sportWear}</div>`;
  },
  paintWeather(w){
    const cityObj = this.cities[w.cityKey || this.getCityKey()] || this.cities.shanghai;
    const tEl = document.getElementById('weatherTemp');
    const dEl = document.getElementById('weatherDesc');
    const iEl = document.getElementById('weatherIcon');
    const rEl = document.getElementById('weatherRainTag');
    const oEl = document.getElementById('weatherOutfit');
    const nEl = document.getElementById('weatherNextDays');
    const topPill = document.getElementById('topWeatherPill');

    if (tEl) tEl.textContent = `${w.temp}°C`;
    if (rEl) {
      rEl.textContent = `降水 ${w.rainProb || 0}%`;
      rEl.className = 'tag ' + ((w.rainProb || 0) >= 50 ? 'warn' : 'ok');
    }
    if (dEl) dEl.textContent = `${cityObj.name} · ${w.desc} · 最高 ${w.max}° / 最低 ${w.min}°`;
    if (iEl) iEl.textContent = w.icon || '⛅';
    if (oEl) oEl.innerHTML = this.outfitAdvice(w.temp, w.max, w.min, w.rainProb || 0, w.code);
    if (topPill) topPill.textContent = `📍 ${cityObj.name} ${w.temp}°C ${w.icon || ''}`;
    if (nEl && Array.isArray(w.next3) && w.next3.length) {
      nEl.innerHTML = w.next3.map(d => `<span>${d.label}: <b>${d.min}°~${d.max}°</b> ${d.icon}</span>`).join('');
    }
  },
  async fetchWeather(loud){
    const cityKey = this.getCityKey();
    const c = this.cities[cityKey];
    const fallback = { cityKey, temp: 15, max: 18, min: 11, rainProb: 15, code: 2, icon: '⛅', desc: '多云温和', next3: [] };
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=4&timezone=auto`;
      const r = await fetch(url);
      const j = await r.json();
      const map = { 0:['☀️','晴朗'], 1:['🌤️','大部晴朗'], 2:['⛅','多云舒适'], 3:['☁️','阴天'], 45:['🌫️','有雾'], 51:['🌦️','毛毛雨'], 61:['🌧️','小雨'], 63:['🌧️','中雨'], 65:['⛈️','大雨'], 80:['🌦️','阵雨'], 95:['⛈️','雷阵雨'] };
      const code = j.current.weather_code;
      const [icon, desc] = map[code] || ['⛅','多云间阴'];
      const next3 = [];
      const labels = ['今日', '明日', '后日', '大后天'];
      for (let i = 1; i <= 3; i++) {
        if (j.daily.temperature_2m_max[i] !== undefined) {
          const dc = j.daily.weather_code[i];
          next3.push({
            label: labels[i],
            max: Math.round(j.daily.temperature_2m_max[i]),
            min: Math.round(j.daily.temperature_2m_min[i]),
            icon: (map[dc] || ['⛅'])[0]
          });
        }
      }
      const w = {
        cityKey,
        temp: Math.round(j.current.temperature_2m),
        max: Math.round(j.daily.temperature_2m_max[0]),
        min: Math.round(j.daily.temperature_2m_min[0]),
        rainProb: Math.round((j.daily.precipitation_probability_max && j.daily.precipitation_probability_max[0]) || 0),
        code, icon, desc, next3
      };
      Store.setDaily('weatherCache_' + cityKey, w);
      this.paintWeather(w);
      if (loud) UI.toast(`⛅ 已同步${c.name}最新气象与三维穿衣指南`);
    } catch(e){
      const old = Store.getDaily('weatherCache_' + cityKey, fallback);
      this.paintWeather(old);
    }
  }
};

/* ============================================================
   6. 计划灯塔 (Plan) & 健身外链舱 (Fitness)
   ============================================================ */
const Plan = {
  seed(){
    if (!Store.get('_planSeeded') && Store.list('long_plans').length === 0 && Store.list('short_plans').length === 0) {
      Store.upsert('long_plans', { id:'seed_lp_1', title:'1. 规律健身与核心体能进阶（联动健身工作台）', pct:68 });
      Store.upsert('long_plans', { id:'seed_lp_2', title:'2. 核心工程技术沉淀与 AI 自动化工具链', pct:50 });
      Store.upsert('short_plans', { id:'seed_sp_1', tag:'盘前纪律', text:'核对隔夜外盘、金银铜水位与实盘持仓承接', done:true });
      Store.upsert('short_plans', { id:'seed_sp_2', tag:'今日核心', text:'推进本周重点项目任务与今日待办闭环', done:false });
      Store.upsert('short_plans', { id:'seed_sp_3', tag:'作息目标', text:'今晚 23:30 前放下手机入睡，保障深睡 ≥ 1.5h', done:false });
      Store.set('_planSeeded', 1, true);
    }
  },
  render(){
    this.seed();
    const longs = Store.list('long_plans');
    const lBox = document.getElementById('longPlanList');
    if (lBox) {
      lBox.innerHTML = longs.map(x => `
        <div style="margin-bottom:10px;padding:9px 12px;border-radius:10px;background:var(--card-sub);border:1px solid var(--line-soft)">
          <div class="row" style="justify-content:space-between;font-size:13.5px">
            <b>${Util.esc(x.title)}</b>
            <span style="display:flex;align-items:center;gap:5px">
              <button class="btn ghost sm" onclick="Plan.stepLong('${x.id}', -5)">-5%</button>
              <b class="num" style="min-width:40px;text-align:center;color:var(--accent)">${x.pct}%</b>
              <button class="btn ghost sm" onclick="Plan.stepLong('${x.id}', 5)">+5%</button>
              <button class="del" onclick="Plan.delLong('${x.id}')">✕</button>
            </span>
          </div>
          <div class="bar"><i style="width:${Math.min(100, Math.max(0, x.pct))}%"></i></div>
        </div>`).join('') || '<div class="empty">暂无长期战略目标</div>';
    }
    const shorts = Store.list('short_plans');
    const doneCnt = shorts.filter(x => x.done).length;
    const st = document.getElementById('shortPlanStat');
    if (st) st.textContent = `已完成 ${doneCnt} / ${shorts.length}`;
    const sBox = document.getElementById('shortPlanList');
    if (sBox) {
      const sorted = [...shorts].sort((a, b) => Number(!!a.done) - Number(!!b.done));
      sBox.innerHTML = sorted.length ? sorted.map(x => `
        <div class="item ${x.done ? 'done' : ''}">
          <span class="box" onclick="Plan.toggleShort('${x.id}')">${x.done ? '✓' : ''}</span>
          <span class="tag">${Util.esc(x.tag || '短期')}</span>
          <span class="grow" onclick="Plan.toggleShort('${x.id}')" style="cursor:pointer">${Util.esc(x.text)}</span>
          <button class="del" onclick="Plan.delShort('${x.id}')">✕</button>
        </div>`).join('') : '<div class="empty">暂无短期行动，在上方添加一条吧</div>';
    }
  },
  addLong(){
    const t = document.getElementById('longPlanTitle');
    const p = document.getElementById('longPlanPct');
    if (!t || !t.value.trim()) return;
    Store.upsert('long_plans', { title: t.value.trim(), pct: Math.min(100, Math.max(0, Number(p.value) || 25)) });
    t.value = '';
    this.render();
  },
  stepLong(id, delta){
    const it = Store.list('long_plans').find(x => x.id === id);
    if (!it) return;
    Store.upsert('long_plans', { id, title: it.title, pct: Math.min(100, Math.max(0, (it.pct || 0) + delta)) });
    this.render();
  },
  delLong(id){ Store.softDelete('long_plans', id); this.render(); },
  addShort(){
    const tagEl = document.getElementById('shortPlanTag');
    const inp = document.getElementById('shortPlanInput');
    if (!inp || !inp.value.trim()) return;
    Store.upsert('short_plans', { tag: (tagEl?.value || '').trim() || '近期行动', text: inp.value.trim(), done: false });
    inp.value = '';
    this.render();
  },
  toggleShort(id){
    const it = Store.list('short_plans').find(x => x.id === id);
    if (!it) return;
    const nextDone = !it.done;
    Store.upsert('short_plans', Object.assign({}, it, { done: nextDone, doneDate: nextDone ? Util.today() : '' }));
    if (nextDone) Store.incrDaily('recap_done', 1);
    this.render();
  },
  clearDone(){
    const doneItems = Store.list('short_plans').filter(x => x.done);
    if (!doneItems.length) return UI.toast('当前没有已完成的行动项');
    doneItems.forEach(x => Store.softDelete('short_plans', x.id));
    this.render();
    UI.toast(`🧹 已归档清理 ${doneItems.length} 条已完成行动`);
  },
  delShort(id){ Store.softDelete('short_plans', id); this.render(); }
};

const Fitness = {
  DEFAULT_URL: 'https://musclewiki.com/',
  getUrl(){
    let u = Store.get('cfg_fitnessUrl', '');
    // 自动平滑升级旧版不含 sharecode 的默认链接
    if (!u || !u.trim() || u.trim() === 'https://musclewiki.com/' || u.trim() === 'https://musclewiki.com') {
      Store.set('cfg_fitnessUrl', this.DEFAULT_URL, true);
      return this.DEFAULT_URL;
    }
    return u.trim();
  },
  openExternal(){
    window.open(this.getUrl(), '_blank');
  }
};

/* ============================================================
   7. 身体健康大屏 (Health: 贝塞尔正圆曲线 + 智能回溯有效体征 + 7日节律)
   ============================================================ */
const Health = {
  data: (typeof window !== 'undefined' && window.TAICHU_HEALTH_DATA) ? window.TAICHU_HEALTH_DATA : null,
  activeSleepTab: 'today',

  getData(){
    if (!this.data && typeof window !== 'undefined' && window.TAICHU_HEALTH_DATA) {
      this.data = window.TAICHU_HEALTH_DATA;
    }
    return this.data || Store.get('health_data_cache', null);
  },

  findLatestValid(field){
    const d = this.getData();
    if (!d) return null;
    if (field === 'hr' && d.latest_valid_hr && d.latest_valid_hr.resting_bpm) return d.latest_valid_hr;
    if (field === 'spo2' && d.latest_valid_spo2 && d.latest_valid_spo2.avg_spo2) return d.latest_valid_spo2;
    if (field === 'stress' && d.latest_valid_stress && d.latest_valid_stress.avg_stress) return d.latest_valid_stress;
    const days = d.recent_30_days || [];
    for (let i = days.length - 1; i >= 0; i--) {
      const it = days[i];
      if (field === 'hr' && (it.resting_bpm || it.avg_bpm)) return it;
      if (field === 'spo2' && it.avg_spo2) return it;
      if (field === 'stress' && it.avg_stress) return it;
    }
    return null;
  },

  async fetch(forceSync = false){
    try {
      const url = Api.url(forceSync ? '/api/health/sync?_=' + Date.now() : '/api/health?_=' + Date.now());
      const res = await fetch(url, { method: forceSync ? 'POST' : 'GET' });
      if (res.ok) {
        this.data = await res.json();
        Store.set('health_data_cache', this.data, true);
        return this.data;
      }
      if (forceSync) throw new Error('HTTP ' + res.status);
    } catch(e){
      if (forceSync) throw e;
    }
    return this.getData();
  },

  async syncNow(){
    const btn = document.getElementById('healthSyncBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 云端拉取中...'; }
    try {
      await this.fetch(true);
      this.render();
      this.renderDeskCard();
      UI.toast('🎉 小米运动健康云端数据已同步更新！');
    } catch(e){
      Api.showGatewayModal();
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🔄 立即云端同步手环'; }
    }
  },

  renderDeskCard(){
    const d = this.getData();
    if (!d) return;
    const cur = d.latest || {};
    const slp = (d.latest_sleep && d.latest_sleep.sleep_score) ? d.latest_sleep : (d.yesterday_sleep || cur);
    const score = slp.sleep_score || 80;
    const rating = slp.sleep_rating || (score >= 85 ? '优秀' : '良好');
    const aMin = slp.asleep_minutes || slp.sleep_minutes || 0;
    const deepMin = slp.deep_minutes ?? slp.deep_sleep_min ?? 0;
    const lightMin = slp.light_minutes ?? slp.light_sleep_min ?? 0;
    const remMin = slp.rem_minutes ?? slp.rem_sleep_min ?? 0;
    const awakeMin = slp.awake_minutes ?? slp.awake_min ?? 0;

    // 渲染精致 SVG 得分圆环
    const ringEl = document.getElementById('deskSleepRingSvg');
    if (ringEl) {
      const r = 27, c = 2 * Math.PI * r;
      const offset = c * (1 - Math.min(100, score) / 100);
      const clr = score >= 80 ? '#10B981' : (score >= 70 ? '#2563EB' : '#F59E0B');
      ringEl.innerHTML = `
        <svg width="66" height="66" viewBox="0 0 66 66">
          <circle cx="33" cy="33" r="${r}" fill="none" stroke="var(--line)" stroke-width="5.5"/>
          <circle cx="33" cy="33" r="${r}" fill="none" stroke="${clr}" stroke-width="5.5" stroke-linecap="round"
            stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 33 33)"/>
        </svg>
        <div class="ring-num" style="color:${clr}">${score}<small>睡眠分</small></div>`;
    }

    const durTxt = document.getElementById('deskSleepDurTxt');
    if (durTxt) durTxt.textContent = Util.fmtMinCn(aMin);
    const rTag = document.getElementById('deskSleepRatingTag');
    if (rTag) {
      rTag.textContent = `${slp.date ? slp.date.slice(5) : ''} · ${rating}`;
      rTag.className = 'tag ' + (score >= 75 ? 'ok' : 'warn');
    }
    const clk = document.getElementById('deskSleepClockTxt');
    if (clk) clk.textContent = `🌙 ${slp.bedtime || '--:--'} 入睡 ➔ ☀️ ${slp.wakeup || slp.wakeup_time || '--:--'} 醒来`;

    const hrValid = this.findLatestValid('hr');
    const rhrTxt = hrValid ? `${hrValid.resting_bpm}bpm` : '--';
    const sub = document.getElementById('deskBodyQuickSub');
    if (sub) sub.textContent = `🚶 今日 ${(cur.steps || 0).toLocaleString()} 步 · ❤️ 静息基线 ${rhrTxt}`;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('deskSpDeep', Util.fmtMin(deepMin));
    setTxt('deskSpLight', Util.fmtMin(lightMin));
    setTxt('deskSpRem', Util.fmtMin(remMin));
    setTxt('deskSpAwake', Util.fmtMin(awakeMin));

    const vBox = document.getElementById('deskTrainingVerdict');
    if (vBox) {
      const okTrain = score >= 75 && deepMin >= 85;
      vBox.innerHTML = okTrain
        ? `<span>🟢 <b>恢复绿灯</b>：深睡达标(${Util.fmtMin(deepMin)})，今日适合推进力量训练</span>`
        : `<span>🟡 <b>温和恢复</b>：睡眠或深睡偏浅，今日建议中等负荷或早睡修复</span>`;
    }
  },

  switchSleepTab(tab){
    this.activeSleepTab = tab;
    this.renderSleepHero();
  },

  renderSleepHero(){
    const d = this.getData();
    if (!d) return;
    const isYest = this.activeSleepTab === 'yesterday';
    const t = isYest ? (d.yesterday_sleep || d.yesterday || {}) : (d.latest_sleep || d.latest || {});
    const btnY = document.getElementById('btnSleepYesterday');
    const btnT = document.getElementById('btnSleepToday');
    if (btnY && d.yesterday_sleep?.date) btnY.textContent = `前一晚 ${d.yesterday_sleep.date.slice(5)}`;
    if (btnT && d.latest_sleep?.date) btnT.textContent = `最新 ${d.latest_sleep.date.slice(5)}`;
    if (btnY && btnT) {
      btnY.className = isYest ? 'btn sm' : 'btn ghost sm';
      btnT.className = !isYest ? 'btn sm' : 'btn ghost sm';
    }

    const score = t.sleep_score || 80;
    const asleepMin = t.asleep_minutes || t.sleep_minutes || 0;
    const durMin = t.duration_minutes || asleepMin;
    const deepMin = t.deep_minutes ?? t.deep_sleep_min ?? 0;
    const lightMin = t.light_minutes ?? t.light_sleep_min ?? 0;
    const remMin = t.rem_minutes ?? t.rem_sleep_min ?? 0;
    const awakeMin = t.awake_minutes ?? t.awake_min ?? 0;
    const tot = Math.max(1, deepMin + lightMin + remMin + awakeMin);

    const setEl = (id, html) => { const e = document.getElementById(id); if (e) e.innerHTML = html; };
    setEl('sleepHeroDateTag', t.date || '--');
    setEl('sleepHeroRating', t.sleep_rating || '良好');
    setEl('sleepHeroScore', `${score}<span style="font-size:13px;font-weight:600;color:var(--text-dim)">分</span>`);
    setEl('sleepHeroClock', `🌙 入睡 ${t.bedtime || '--:--'} ➔ ☀️ 醒来 ${t.wakeup || t.wakeup_time || '--:--'} · 在床 ${Util.fmtMin(durMin)} · 实睡 <b>${Util.fmtMinCn(asleepMin)}</b>`);

    setEl('stageDeepVal', Util.fmtMinCn(deepMin));
    setEl('stageDeepSub', `占比 ${(deepMin/tot*100).toFixed(1)}% · ${deepMin >= 90 ? '✅ 达标(≥1.5h)' : '⚠️ 偏少(<1.5h)'}`);
    setEl('stageLightVal', Util.fmtMinCn(lightMin));
    setEl('stageLightSub', `占比 ${(lightMin/tot*100).toFixed(1)}% · 基础代谢恢复`);
    setEl('stageRemVal', Util.fmtMinCn(remMin));
    setEl('stageRemSub', `占比 ${(remMin/tot*100).toFixed(1)}% · ${remMin >= 90 ? '✅ 达标(≥1.5h)' : '⚠️ 偏少'}`);
    setEl('stageAwakeVal', Util.fmtMinCn(awakeMin));
    setEl('stageAwakeSub', `占比 ${(awakeMin/tot*100).toFixed(1)}% · 夜间微觉醒`);

    const setW = (id, p) => { const e = document.getElementById(id); if (e) e.style.width = p + '%'; };
    setW('heroSleepDeep', (deepMin/tot*100).toFixed(1));
    setW('heroSleepLight', (lightMin/tot*100).toFixed(1));
    setW('heroSleepRem', (remMin/tot*100).toFixed(1));
    setW('heroSleepAwake', (awakeMin/tot*100).toFixed(1));
    setEl('pctDeep', (deepMin/tot*100).toFixed(1) + '%');
    setEl('pctLight', (lightMin/tot*100).toFixed(1) + '%');
    setEl('pctRem', (remMin/tot*100).toFixed(1) + '%');
    setEl('pctAwake', (awakeMin/tot*100).toFixed(1) + '%');

    const bedHour = parseInt((t.bedtime || '00').slice(0, 2), 10);
    const lateTip = (bedHour >= 1 && bedHour <= 5) ? `入睡时刻（${t.bedtime}）偏晚，建议今晚提前至 00:15 前熄灯，进一步巩固前段慢波深睡。` : `入睡节律稳健，继续保持当前生物钟锚点。`;
    setEl('sleepHeroAdvice', `💡 <b>恢复研判</b>：实睡 <b>${Util.fmtMinCn(asleepMin)}</b>（深睡 ${Util.fmtMinCn(deepMin)} · REM ${Util.fmtMinCn(remMin)}），评分 <b>${score}分</b>。${lateTip}`);
  },

  render(){
    const d = this.getData();
    if (!d) return;
    const cur = d.latest || {};
    const syncEl = document.getElementById('healthLastSync');
    if (syncEl) syncEl.textContent = `🕒 数据生成：${d.generated_at || '--'}`;

    this.renderSleepHero();

    // KPI 1: 今日步数
    const steps = cur.steps || 0;
    const pct = Math.min(100, Math.round(steps / 8000 * 100));
    document.getElementById('kpiSteps').textContent = steps.toLocaleString() + ' 步';
    document.getElementById('kpiStepsSub').textContent = `达成 ${pct}% · ${((cur.distance_m||0)/1000).toFixed(2)}km · ${cur.active_kcal||0} kcal`;
    document.getElementById('kpiStepsBar').style.width = pct + '%';

    // KPI 2: 近 7 日作息节律
    const rhy = d.sleep_rhythm_7d || {};
    document.getElementById('kpiRhythmBed').textContent = rhy.avg_bedtime || '--:--';
    document.getElementById('kpiRhythmSub').textContent = `近7晚日均实睡 ${Util.fmtMin(rhy.avg_asleep_minutes || 0)} · 凌晨1点后入睡 ${rhy.late_nights_after_1am ?? '--'} 晚`;
    const rSt = document.getElementById('kpiRhythmStatus');
    if (rSt) {
      const ln = rhy.late_nights_after_1am || 0;
      rSt.textContent = ln >= 4 ? '⚠️ 近一周熬夜偏多，建议前移入睡锚点' : '✅ 作息周期总体受控';
      rSt.style.color = ln >= 4 ? 'var(--warn)' : 'var(--ok)';
    }

    // KPI 3: 心率（智能回溯最近有效读数，绝不拿 null 瞎报绿灯）
    const hrV = this.findLatestValid('hr');
    const hrBadge = document.getElementById('kpiHrDateBadge');
    const kHr = document.getElementById('kpiHr');
    const kHrSub = document.getElementById('kpiHrSub');
    const kHrSt = document.getElementById('kpiHrStatus');
    if (hrV) {
      const isToday = hrV.date === cur.date;
      if (hrBadge) hrBadge.textContent = isToday ? '今日实时' : `${hrV.date.slice(5)} 实测`;
      kHr.textContent = `${hrV.resting_bpm || hrV.avg_bpm} bpm`;
      kHrSub.textContent = `均值 ${hrV.avg_bpm || '--'} · 区间 ${hrV.min_bpm || '--'}~${hrV.max_bpm || '--'} bpm`;
      kHrSt.textContent = isToday
        ? ((hrV.resting_bpm || 60) <= 65 ? '❤️ 静息心率稳健 · 适合训练' : '⚡ 静息心率略偏高 · 注意热身')
        : '💡 手环近几日未上传高频心率，打开手机小米运动健康可补齐';
      kHrSt.style.color = isToday ? 'var(--ok)' : 'var(--text-dim)';
    }

    // KPI 4: 血氧与压力（智能回溯）
    const spV = this.findLatestValid('spo2');
    const stV = this.findLatestValid('stress');
    const spBadge = document.getElementById('kpiSpo2DateBadge');
    if (spV) {
      const isToday = spV.date === cur.date;
      if (spBadge) spBadge.textContent = isToday ? '今日实时' : `${spV.date.slice(5)} 实测`;
      document.getElementById('kpiSpo2').textContent = `${spV.avg_spo2}%`;
      document.getElementById('kpiSpo2Sub').textContent = `最低血氧 ${spV.min_spo2 || '--'}% · 平均压力 ${stV?.avg_stress ?? '--'}`;
      const recEl = document.getElementById('kpiRecoveryStatus');
      recEl.textContent = (stV?.avg_stress || 30) < 35 ? '🌿 自主神经压力舒缓' : '⚡ 压力中等 · 注意放松';
      recEl.style.color = 'var(--ok)';
    }

    requestAnimationFrame(() => {
      this.renderSleepHrChart(d.recent_30_days || []);
      this.renderStepsChart(d.recent_30_days || []);
    });
    this.renderWorkouts(d.workouts || []);
  },

  renderSleepHrChart(days){
    const box = document.getElementById('chartSleepHrSvgContainer');
    if (!box || !days.length) return;
    // 动态获取容器真实像素宽高，保持 1:1 几何坐标系，彻底消灭椭圆拉扁畸变！
    const W = Math.max(680, box.clientWidth || 1060);
    const H = 285, padL = 38, padR = 58, padT = 24, padB = 30;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxH = 12.5, minHr = 40, maxHr = 100;
    const stepX = plotW / Math.max(1, days.length - 1);
    const subW = Math.max(4, Math.min(7, stepX * 0.22));

    let pts = [], hrPts = [], bars = [];
    days.forEach((it, i) => {
      const x = padL + i * stepX;
      const sh = (it.sleep_minutes || 0) / 60;
      const deepH = (it.deep_sleep_min || 0) / 60;
      const remH = (it.rem_sleep_min || 0) / 60;
      const y = padT + plotH - (Math.min(maxH, sh) / maxH) * plotH;
      pts.push({ x, y, sh, deepH, remH, date: it.date, score: it.sleep_score, okS: sh >= 7, okD: deepH >= 1.5, okR: remH >= 1.5 });
      bars.push({
        xD: x - subW - 0.8, xR: x + 0.8, subW,
        hD: (Math.min(maxH, deepH) / maxH) * plotH,
        hR: (Math.min(maxH, remH) / maxH) * plotH,
        deepH, remH, date: it.date, okD: deepH >= 1.5, okR: remH >= 1.5
      });
      if (it.resting_bpm >= minHr) {
        const yHr = padT + plotH - ((Math.min(maxHr, it.resting_bpm) - minHr) / (maxHr - minHr)) * plotH;
        hrPts.push({ x, y: yHr, val: it.resting_bpm, date: it.date });
      }
    });

    const validSleepDays = pts.filter(p => p.sh > 0.5);
    const rS = validSleepDays.filter(p => p.okS).length;
    const rD = validSleepDays.filter(p => p.okD).length;
    const rR = validSleepDays.filter(p => p.okR).length;
    const totValid = Math.max(1, validSleepDays.length);
    document.getElementById('sleepTrendStatBadge').innerHTML = `🌙 总睡≥7h: <b>${rS}/${totValid}天</b> (${Math.round(rS/totValid*100)}%)`;
    document.getElementById('deepTrendStatBadge').innerHTML = `🌌 深睡≥1.5h: <b>${rD}/${totValid}天</b>`;
    document.getElementById('remTrendStatBadge').innerHTML = `💤 REM≥1.5h: <b>${rR}/${totValid}天</b>`;

    // 三次贝塞尔平滑路径生成器
    const smoothPath = (arr) => {
      if (arr.length < 2) return '';
      let d = `M ${arr[0].x.toFixed(1)},${arr[0].y.toFixed(1)}`;
      for (let i = 0; i < arr.length - 1; i++) {
        const p0 = arr[i], p1 = arr[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${cx},${p0.y.toFixed(1)} ${cx},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
      }
      return d;
    };

    const y7 = padT + plotH - (7.0 / maxH) * plotH;
    const y15 = padT + plotH - (1.5 / maxH) * plotH;
    let svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;display:block">
      <defs>
        <linearGradient id="slpGradV9" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0ea5e9" stop-opacity="0.24"/>
          <stop offset="100%" stop-color="#0ea5e9" stop-opacity="0.01"/>
        </linearGradient>
      </defs>`;

    [4, 7, 10].forEach(hv => {
      const y = padT + plotH - (hv / maxH) * plotH;
      const is7 = hv === 7;
      svg += `<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="${is7 ? '#0ea5e9' : 'var(--line)'}" stroke-width="${is7 ? 1.3 : 1}" stroke-dasharray="${is7 ? '5 3' : '2 3'}" opacity="${is7 ? 0.8 : 0.45}"/>`;
      svg += `<text x="${padL-6}" y="${y+3.5}" font-size="10.5" fill="var(--text-dim)" text-anchor="end" font-family="var(--mono)">${hv}h</text>`;
    });
    svg += `<text x="${W-padR+6}" y="${y7+3.5}" font-size="10" font-weight="800" fill="#0ea5e9" text-anchor="start" font-family="var(--mono)">≥7.0h基线</text>`;
    svg += `<line x1="${padL}" y1="${y15}" x2="${W-padR}" y2="${y15}" stroke="#8b5cf6" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.75"/>`;
    svg += `<text x="${padL-6}" y="${y15+3.5}" font-size="10" fill="#8b5cf6" text-anchor="end" font-family="var(--mono)">1.5h</text>`;
    svg += `<text x="${W-padR+6}" y="${y15+3.5}" font-size="9.5" font-weight="700" fill="#8b5cf6" text-anchor="start" font-family="var(--mono)">深睡/REM</text>`;

    bars.forEach(b => {
      if (b.hD > 1) svg += `<rect x="${b.xD.toFixed(1)}" y="${(padT+plotH-b.hD).toFixed(1)}" width="${b.subW.toFixed(1)}" height="${b.hD.toFixed(1)}" rx="2" fill="${b.okD ? '#6366f1' : '#f59e0b'}" opacity="0.72"><title>${b.date} 深睡: ${b.deepH.toFixed(1)}h</title></rect>`;
      if (b.hR > 1) svg += `<rect x="${b.xR.toFixed(1)}" y="${(padT+plotH-b.hR).toFixed(1)}" width="${b.subW.toFixed(1)}" height="${b.hR.toFixed(1)}" rx="2" fill="${b.okR ? '#a855f7' : '#f59e0b'}" opacity="0.72"><title>${b.date} REM做梦: ${b.remH.toFixed(1)}h</title></rect>`;
    });

    const sCurve = smoothPath(validSleepDays);
    const sArea = validSleepDays.length > 1
      ? `${sCurve} L ${validSleepDays[validSleepDays.length-1].x.toFixed(1)},${(padT+plotH).toFixed(1)} L ${validSleepDays[0].x.toFixed(1)},${(padT+plotH).toFixed(1)} Z`
      : '';
    if (sArea) svg += `<path d="${sArea}" fill="url(#slpGradV9)"/>`;
    if (sCurve) svg += `<path d="${sCurve}" fill="none" stroke="#0ea5e9" stroke-width="2.5"/>`;

    if (hrPts.length > 1) {
      svg += `<path d="${smoothPath(hrPts)}" fill="none" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="4 3"/>`;
      hrPts.forEach(p => {
        svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="#ef4444" stroke="var(--card)" stroke-width="1.2"><title>${p.date} 静息心率: ${p.val} bpm</title></circle>`;
      });
    }

    pts.forEach((p, i) => {
      if (p.sh > 0.5) {
        const c = p.okS ? '#0ea5e9' : '#f59e0b';
        svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.okS ? 3.6 : 4.3}" fill="${c}" stroke="var(--card)" stroke-width="1.6"><title>${p.date} 实睡 ${p.sh.toFixed(1)}h | 深睡 ${p.deepH.toFixed(1)}h | REM ${p.remH.toFixed(1)}h | 评分 ${p.score || '--'}分</title></circle>`;
      }
      if (i % 2 === 0 || i === pts.length - 1) {
        svg += `<text x="${p.x.toFixed(1)}" y="${H-8}" font-size="10" fill="var(--text-dim)" text-anchor="middle" font-family="var(--mono)">${p.date.slice(5)}</text>`;
      }
    });

    svg += `</svg>`;
    box.innerHTML = svg;
  },

  renderStepsChart(days){
    const box = document.getElementById('chartStepsSvgContainer');
    if (!box || !days.length) return;
    const W = Math.max(420, box.clientWidth || 540), H = 215, padL = 38, padR = 16, padT = 18, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    let maxS = 12000;
    days.forEach(d => { if (d.steps > maxS) maxS = d.steps; });
    maxS = Math.ceil(maxS / 2000) * 2000;
    const reach = days.filter(d => (d.steps || 0) >= 8000).length;
    const badge = document.getElementById('stepsTrendStatBadge');
    if (badge) badge.textContent = `✅ 达标 ${reach}/${days.length} 天 (≥8k步)`;

    const stepX = plotW / days.length;
    const barW = Math.max(6, Math.floor(stepX * 0.66));
    const y8k = padT + plotH - (8000 / maxS) * plotH;
    let svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;display:block">`;
    [0, 4000, 8000, maxS].forEach(v => {
      const y = padT + plotH - (v / maxS) * plotH;
      svg += `<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="var(--line)" stroke-dasharray="${v===8000?'4 3':'none'}"/>`;
      svg += `<text x="${padL-6}" y="${y+3.5}" font-size="10" fill="var(--text-dim)" text-anchor="end" font-family="var(--mono)">${v>=1000?(v/1000)+'k':v}</text>`;
    });
    days.forEach((it, i) => {
      const x = padL + i * stepX + (stepX - barW) / 2;
      const bh = Math.max(2, (it.steps / maxS) * plotH);
      const ok = it.steps >= 8000;
      svg += `<rect x="${x.toFixed(1)}" y="${(padT+plotH-bh).toFixed(1)}" width="${barW}" height="${bh.toFixed(1)}" rx="3" fill="${ok ? 'var(--ok)' : 'var(--accent)'}" opacity="${ok ? 0.9 : 0.62}"><title>${it.date}: ${it.steps} 步 (${it.active_kcal} kcal)</title></rect>`;
      if (i % 5 === 0 || i === days.length - 1) {
        svg += `<text x="${(x+barW/2).toFixed(1)}" y="${H-8}" font-size="9.5" fill="var(--text-dim)" text-anchor="middle" font-family="var(--mono)">${it.date.slice(5)}</text>`;
      }
    });
    svg += `</svg>`;
    box.innerHTML = svg;
  },

  renderWorkouts(workouts){
    const box = document.getElementById('healthWorkoutsList');
    if (!box) return;
    if (!workouts.length) { box.innerHTML = '<div class="empty">暂无运动记录</div>'; return; }
    const map = { running: ['🏃','户外跑步'], free_training: ['🏋️','力量/自由训练'], walking: ['🚶','健步走'] };
    box.innerHTML = workouts.slice(0, 6).map(w => {
      const [ico, name] = map[w.activity_type] || ['⚡', w.activity_type || '运动'];
      return `<div class="health-workout-item">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:22px">${ico}</span>
          <div>
            <div style="font-weight:750;font-size:13px">${name} <span class="tag">${w.duration_minutes} 分钟</span></div>
            <div class="hint" style="font-size:11.5px">${(w.start_at||'').replace('T',' ').slice(0,16)} ${w.avg_bpm ? `· 均心率 ${w.avg_bpm} bpm` : ''}</div>
          </div>
        </div>
        <div class="mono" style="font-weight:800;font-size:14px">${w.calories_kcal} <small class="hint">kcal</small></div>
      </div>`;
    }).join('');
  }
};
