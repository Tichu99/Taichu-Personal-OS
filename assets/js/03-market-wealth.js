/* ============================================================
   8. 理财投资与核心实盘持仓 (Market: 腾讯财经毫秒级引擎 + 隐私遮罩)
   ============================================================ */
const Market = {
  rules: [
    { code:'m1', label:'🌅 09:15 盘前：核对隔夜纳指、金银铜期货与汇率水位，不开盲盒仓' },
    { code:'m2', label:'⚡ 09:30 早盘：观察持仓股（核心宽基与硬科技ETF持仓）与科技主线溢价' },
    { code:'m3', label:'🌇 14:40 尾盘：黄金20分钟核对持仓承接与支撑压力位，严格执行加减仓纪律' },
    { code:'m4', label:'🛡️ 资产平衡：保持「实盘持仓 + 可用机动资金」攻守兼备，留足安全垫' }
  ],
  defaultHoldings: [
    { code:'510300', secid:'1.510300', name:'沪深300ETF', market:'沪', shares:1500, cost:3.850 },
    { code:'512480', secid:'1.512480', name:'半导体ETF', market:'沪', shares:5000, cost:0.795 },
    { code:'518880', secid:'1.518880', name:'黄金ETF', market:'沪', shares:600, cost:7.120 },
    { code:'159915', secid:'0.159915', name:'创业板ETF', market:'深', shares:1000, cost:2.160 }
  ],
  defaultCash: 8000.00,
  defaultWatch: [
    { secid:'1.588000', name:'科创50ETF' },
    { secid:'1.562500', name:'机器人ETF' },
    { secid:'1.512880', name:'证券ETF' },
    { secid:'1.512800', name:'银行ETF' },
    { secid:'0.159819', name:'人工智能ETF' },
    { secid:'1.515080', name:'中证红利ETF' }
  ],
  techBenchmarks: [
    { qt:'sz159915', name:'创业板ETF', tag:'成长风向' },
    { qt:'sh588000', name:'科创50ETF', tag:'硬科技' },
    { qt:'sh512480', name:'半导体ETF', tag:'自主芯片' },
    { qt:'sh562500', name:'机器人ETF', tag:'具身智能' },
    { qt:'sz159819', name:'人工智能ETF', tag:'算力大模型' },
    { qt:'sh512880', name:'证券ETF', tag:'金融风向' }
  ],
  getInvestBridge(){
    return this._liveInvestBridge || window.TAICHU_INVEST_BRIDGE || null;
  },
  getHoldings(){
    const b = this.getInvestBridge();
    const bTs = b?.holdings_updated_at || '';
    const manualTs = Store.get('broker_manual_override_ts', '');
    if (b && Array.isArray(b.holdings) && (!manualTs || (bTs && bTs >= manualTs))) {
      return b.holdings;
    }
    return Store.get('broker_holdings_v1', this.defaultHoldings);
  },
  getCash(){
    const b = this.getInvestBridge();
    const bTs = b?.holdings_updated_at || '';
    const manualTs = Store.get('broker_manual_override_ts', '');
    if (b && typeof b.cash === 'number' && (!manualTs || (bTs && bTs >= manualTs))) {
      return Number(b.cash);
    }
    return Number(Store.get('broker_cash_v1', this.defaultCash));
  },

  // 将 6 位代码或东方财富 secid 转换为腾讯财经极速代码 (如 sh510300 / sz159915)
  toQtSymbol(raw){
    let s = String(raw || '').trim();
    if (!s) return '';
    if (/^(sh|sz|bj|hk|us|hf_)/i.test(s)) return s;
    if (s.includes('.')) {
      const [mkt, code] = s.split('.');
      if (mkt === '1') return 'sh' + code;
      if (mkt === '0') return /^(8|4)/.test(code) ? ('bj' + code) : ('sz' + code);
    }
    if (/^(5|6|9|11)/.test(s)) return 'sh' + s;
    if (/^(8|4)/.test(s)) return 'bj' + s;
    return 'sz' + s;
  },
  secidOf(code){
    code = String(code || '').trim();
    if (code.includes('.')) return code;
    if (/^(5|6|9|11)/.test(code)) return '1.' + code;
    return '0.' + code;
  },
  codeOf(raw){
    const s = String(raw || '').trim();
    if (s.includes('.')) return s.split('.')[1];
    return s.replace(/^(sh|sz|bj|hk|us)/i, '');
  },

  // 通过原生 <script> 加载 qt.gtimg.cn，绕过所有浏览器 CORS 限制，file:// 离线双击同样毫秒级拉取
  loadQtQuotes(qtList){
    const uniq = [...new Set(qtList.filter(Boolean))];
    if (!uniq.length) return Promise.resolve({});
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.charset = 'gbk';
      s.src = 'https://qt.gtimg.cn/q=' + uniq.join(',') + '&_=' + Date.now();
      const timer = setTimeout(() => { s.remove(); reject(new Error('timeout')); }, 5500);
      s.onload = () => {
        clearTimeout(timer);
        s.remove();
        const out = {};
        uniq.forEach(sym => {
          const raw = window['v_' + sym];
          if (!raw || typeof raw !== 'string') return;
          if (sym.startsWith('hf_')) {
            // 国际期货格式: "最新价,涨跌幅%,买价,卖价,最高,最低,时间,昨结,..."
            const p = raw.split(',');
            const price = parseFloat(p[0]);
            let pct = parseFloat(p[1]);
            const prev = parseFloat(p[7]) || price;
            if (isNaN(pct) && prev > 0) pct = (price - prev) / prev * 100;
            if (!isNaN(price)) out[sym] = { sym, code: sym, name: p[13] || sym, price, prev, pct: pct || 0 };
          } else {
            // A股/ETF/美股指数格式: "1~名称~代码~现价~昨收~今开~...~[31]涨跌额~[32]涨跌幅%~..."
            const p = raw.split('~');
            const price = parseFloat(p[3]);
            const prev = parseFloat(p[4]) || price;
            let pct = parseFloat(p[32]);
            if (isNaN(pct) && prev > 0) pct = (price - prev) / prev * 100;
            if (!isNaN(price) && price > 0) {
              const item = { sym, code: p[2] || this.codeOf(sym), name: p[1] || sym, price, prev, pct: pct || 0 };
              out[sym] = item;
              out[item.code] = item;
            }
          }
        });
        resolve(out);
      };
      s.onerror = () => { clearTimeout(timer); s.remove(); reject(new Error('network')); };
      document.head.appendChild(s);
    });
  },

  fmtBox(title, unit, price, pct, sub = ''){
    const p = Number(price);
    const v = Number(pct) || 0;
    const hasP = !isNaN(p) && p > 0;
    const cls = v >= 0 ? 'up' : 'down';
    const sign = v >= 0 ? '+' : '';
    const priceStr = !hasP ? '--' : (p >= 100 ? p.toFixed(2) : p.toFixed(3).replace(/0$/, ''));
    return `<div class="q-box">
      <div class="q-head"><span>${Util.esc(title)}</span><span class="q-unit">${Util.esc(unit)}</span></div>
      <div class="q-val"><span>${priceStr}</span><span class="q-pct ${cls}">${hasP ? (sign + v.toFixed(2) + '%') : '--'}</span></div>
      ${sub ? `<div style="font-size:10.5px;color:var(--text-dim);margin-top:3px">${Util.esc(sub)}</div>` : ''}
    </div>`;
  },

  paintSnapshot(quotes, fromCache = false){
    quotes = quotes || {};
    const setIdx = (valId, chgId, q, decimals = 2, prefix = '') => {
      const vEl = document.getElementById(valId);
      const cEl = document.getElementById(chgId);
      if (!vEl || !cEl || !q || !q.price) return;
      vEl.textContent = prefix + Number(q.price).toFixed(decimals);
      const sign = q.pct >= 0 ? '+' : '';
      cEl.textContent = `${sign}${Number(q.pct).toFixed(2)}%`;
      cEl.className = 'chg ' + (q.pct >= 0 ? 'up' : 'down');
    };

    // 1. 桌面首屏 6 格核心指数/商品条
    setIdx('tk_sh', 'chg_sh', quotes['sh000001'], 2);
    setIdx('tk_cyb', 'chg_cyb', quotes['sz399006'], 2);
    // 黄金：优先用黄金ETF华安 * 100 折算国内人民币金价(元/克)，若无则显示纽约金($)
    if (quotes['sh518880'] && quotes['sh518880'].price) {
      const auRmb = Object.assign({}, quotes['sh518880'], { price: quotes['sh518880'].price * 100 });
      setIdx('tk_au', 'chg_au', auRmb, 1, '¥');
    } else if (quotes['hf_GC']) {
      setIdx('tk_au', 'chg_au', quotes['hf_GC'], 1, '$');
    }
    setIdx('tk_ag', 'chg_ag', quotes['hf_SI'], 2, '$');
    setIdx('tk_cu', 'chg_cu', quotes['hf_HG'], 1, '');
    setIdx('tk_ndx', 'chg_ndx', quotes['usIXIC'], 0);

    // 2. 盘面温度一句话研判
    const shPct = quotes['sh000001']?.pct || 0;
    const cybPct = quotes['sz399006']?.pct || 0;
    const moodTxt = document.getElementById('deskMktMoodTxt');
    if (moodTxt && quotes['sh000001']) {
      const avg = (shPct + cybPct) / 2;
      moodTxt.textContent = avg >= 0.8 ? '🔴 多头进攻偏强 · 留意冲高兑现节奏'
        : avg >= 0 ? '🌤️ 震荡偏暖 · 紧盯主线承接不追高'
        : avg > -0.8 ? '🟡 分化整固 · 严控回撤守住底仓'
        : '🟢 情绪冰点分歧 · 多看少动留足安全垫';
    }

    // 3. 桌面科技风向标 3 格简版 + 理财页 6 格完整版
    const dTech = document.getElementById('deskTechGrid');
    if (dTech) {
      dTech.innerHTML = this.techBenchmarks.slice(0, 3).map(t => {
        const q = quotes[t.qt];
        return this.fmtBox(t.name, t.tag, q?.price, q?.pct);
      }).join('');
    }
    const fTech = document.getElementById('fullTechGrid');
    if (fTech) {
      fTech.innerHTML = this.techBenchmarks.map(t => {
        const q = quotes[t.qt];
        return this.fmtBox(t.name, t.tag, q?.price, q?.pct);
      }).join('');
    }

    // 4. 理财页全球大宗与宏观指标 6 格
    const commGrid = document.getElementById('fullCommoditiesGrid');
    if (commGrid) {
      const auPrice = quotes['sh518880'] ? quotes['sh518880'].price * 100 : undefined;
      commGrid.innerHTML = [
        this.fmtBox('国内金价参考', '元/克', auPrice, quotes['sh518880']?.pct, '锚定黄金ETF×100'),
        this.fmtBox('纽约黄金 GC', 'USD/oz', quotes['hf_GC']?.price, quotes['hf_GC']?.pct, '全球避险锚'),
        this.fmtBox('纽约白银 SI', 'USD/oz', quotes['hf_SI']?.price, quotes['hf_SI']?.pct, '金银弹性指标'),
        this.fmtBox('国际美铜 HG', '美分/磅', quotes['hf_HG']?.price, quotes['hf_HG']?.pct, '电力/制造业铜博士'),
        this.fmtBox('WTI 原油 CL', 'USD/桶', quotes['hf_CL']?.price, quotes['hf_CL']?.pct, '全球通胀中枢'),
        this.fmtBox('纳斯达克 IXIC', '美股科技', quotes['usIXIC']?.price, quotes['usIXIC']?.pct, '全球AI算力锚')
      ].join('');
    }
    const brief = document.getElementById('fullMarketBrief');
    if (brief && quotes['sh000001']) {
      brief.innerHTML = `💡 <b>跨市场速览</b>：上证 <b>${quotes['sh000001'].price.toFixed(2)}</b> (${shPct>=0?'+':''}${shPct.toFixed(2)}%) · 创业板 <b>${(quotes['sz399006']?.price||0).toFixed(2)}</b> (${cybPct>=0?'+':''}${cybPct.toFixed(2)}%) · 纽约金 <b>$${(quotes['hf_GC']?.price||0).toFixed(1)}</b> · 美铜 <b>${(quotes['hf_HG']?.price||0).toFixed(1)}</b>。${fromCache ? '（当前展示最近一次本地缓存快照）' : ''}`;
    }

    // 5. 自选关注池（含关键价位公差带监控）
    const watchList = Store.get('watch_pool', this.defaultWatch);
    const wGrid = document.getElementById('customWatchGrid');
    if (wGrid) {
      wGrid.innerHTML = watchList.map((w, idx) => {
        const sym = this.toQtSymbol(w.secid || w.code);
        const rawCode = this.codeOf(w.secid || w.code);
        const q = quotes[sym] || quotes[rawCode];
        const p = q?.price;
        const pct = q?.pct || 0;
        const sign = pct >= 0 ? '+' : '';
        const wName = q?.name || w.name;
        const ev = (typeof PriceAlert !== 'undefined') ? PriceAlert.evalQuote(rawCode, p) : { state: 'none' };
        const alertMini = ev.state === 'high'
          ? `<span class="amt-in" style="font-weight:800">🔔≥${ev.cfg.high}</span>`
          : ev.state === 'low'
            ? `<span class="amt-out" style="font-weight:800">🛡️≤${ev.cfg.low}</span>`
            : ev.cfg
              ? `<span>[${ev.cfg.low}~${ev.cfg.high}]</span>`
              : '';
        return `<div class="q-box" style="position:relative">
          <div class="q-head">
            <span>${Util.esc(wName)}</span>
            <span style="display:inline-flex;gap:5px">
              <span class="q-unit" style="cursor:pointer" title="设定价位预警" onclick="PriceAlert.openEditor('${rawCode}','${Util.esc(wName)}',${p||0})">🔔</span>
              <span class="q-unit" style="cursor:pointer" title="移除自选" onclick="Market.delWatch(${idx})">✕</span>
            </span>
          </div>
          <div class="q-val"><span>${p ? (p >= 100 ? p.toFixed(2) : p.toFixed(3).replace(/0$/,'')) : '--'}</span><span class="q-pct ${pct>=0?'up':'down'}">${p ? (sign + pct.toFixed(2) + '%') : '--'}</span></div>
          <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-dim);margin-top:2px;font-family:var(--mono)"><span>${Util.esc(rawCode)}</span>${alertMini}</div>
        </div>`;
      }).join('');
    }

    if (typeof PriceAlert !== 'undefined') PriceAlert.updateGlobalBadges(quotes);

    // 6. 渲染跨资产实盘(示例)持仓与个人总净值曲线
    this.renderPortfolio(quotes);
  },

  renderPortfolio(quotes = {}){
    const holdings = this.getHoldings();
    const cash = this.getCash();
    let totalMkt = 0, totalCost = 0, todayPnlSum = 0;

    const qb = this.getInvestBridge();
    const reviewByCode = {};
    ((qb && qb.holding_reviews) || []).forEach(rv => {
      if (rv && rv.symbol) reviewByCode[String(rv.symbol)] = rv;
    });

    const rows = holdings.map(h => {
      const d = quotes[h.code] || quotes[this.toQtSymbol(h.code)] || {};
      const price = (typeof d.price === 'number' && d.price > 0)
        ? d.price
        : ((typeof h.price === 'number' && h.price > 0) ? h.price : h.cost);
      const pct = (typeof d.pct === 'number')
        ? d.pct
        : ((typeof h.day_pct === 'number') ? h.day_pct : 0);
      const prev = (typeof d.prev === 'number' && d.prev > 0)
        ? d.prev
        : (pct !== 0 ? (price / (1 + pct / 100)) : price);
      const mktVal = price * h.shares;
      const costVal = h.cost * h.shares;
      const floatPnl = mktVal - costVal;
      const floatPct = costVal > 0 ? (floatPnl / costVal * 100) : 0;
      const todayPnl = (price - prev) * h.shares;
      const breakEvenPct = price > 0 ? ((h.cost - price) / price * 100) : 0;
      totalMkt += mktVal; totalCost += costVal; todayPnlSum += todayPnl;
      return { ...h, name: d.name || h.name, price, prev, pct, mktVal, floatPnl, floatPct, todayPnl, breakEvenPct, aiReview: reviewByCode[String(h.code)] || null };
    });

    const totalAssets = totalMkt + cash;
    this._lastBrokerAssets = totalAssets;
    if (typeof NetWorth !== 'undefined') {
      requestAnimationFrame(() => NetWorth.render(totalAssets));
    }

    const posRatio = totalAssets > 0 ? (totalMkt / totalAssets * 100) : 0;
    const totalFloatPnl = totalMkt - totalCost;
    const totalFloatPct = totalCost > 0 ? (totalFloatPnl / totalCost * 100) : 0;
    const todayPct = (totalAssets - todayPnlSum) > 0 ? (todayPnlSum / (totalAssets - todayPnlSum) * 100) : 0;
    const tSign = todayPnlSum >= 0 ? '+' : '';
    const tClr = todayPnlSum >= 0 ? 'var(--badge-up)' : 'var(--badge-down)';
    const fSign = totalFloatPnl >= 0 ? '+' : '';
    const fClr = totalFloatPnl >= 0 ? 'var(--badge-up)' : 'var(--badge-down)';

    // 首屏紧凑持仓卡（含公差触达微标）
    const deskEl = document.getElementById('deskPortfolioBox');
    if (deskEl) {
      deskEl.innerHTML = `
        <div class="pf-summary-bar">
          <div>
            <div style="font-size:11px;font-weight:800;color:var(--gold)">🏦 跨资产实盘(示例) · 仓位 ${posRatio.toFixed(1)}%</div>
            <div style="font-family:var(--mono);font-size:15.5px;font-weight:800;margin-top:2px">
              总资产 ${Privacy.money('¥' + totalAssets.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}))}
            </div>
          </div>
          <div style="text-align:right;font-family:var(--mono)">
            <div style="font-size:12.5px;font-weight:800;color:${tClr}">今日 ${Privacy.money(tSign + todayPnlSum.toFixed(1) + '元', tSign + '•••')} (${tSign}${todayPct.toFixed(2)}%)</div>
            <div style="font-size:11px;color:${fClr};font-weight:700">浮盈亏 ${Privacy.money(fSign + totalFloatPnl.toFixed(0) + '元', fSign + '••••')} (${fSign}${totalFloatPct.toFixed(1)}%)</div>
          </div>
        </div>
        <div class="pf-mini-list">
          ${rows.map(r => {
            const c = r.pct >= 0 ? 'var(--badge-up)' : 'var(--badge-down)';
            const fc = r.floatPnl >= 0 ? 'var(--badge-up)' : 'var(--badge-down)';
            const unifiedBadge = (typeof PriceAlert !== 'undefined')
              ? PriceAlert.renderUnifiedBadge(r.code, r.price, r.cost, r.aiReview)
              : '';
            return `<div class="pf-mini-row">
              <div><span class="pf-name">${Util.esc(r.name)}</span><span class="pf-code">${r.code}</span>${unifiedBadge}</div>
              <div class="mono" style="text-align:right;color:${c};font-weight:700">${r.price.toFixed(3).replace(/0$/,'')} <small>(${r.pct>=0?'+':''}${r.pct.toFixed(2)}%)</small></div>
              <div class="mono" style="text-align:right;color:var(--text-dim)">${Privacy.money('¥' + r.mktVal.toFixed(0), '¥••••')}</div>
              <div class="mono" style="text-align:right;color:${fc};font-weight:700">${r.floatPct>=0?'+':''}${r.floatPct.toFixed(1)}%</div>
            </div>`;
          }).join('')}
        </div>
        ${(() => {
          if (!qb) return '';
          const mp = qb.market_pulse || {};
          const pr = qb.portfolio_risk || {};
          const etfTop = (qb.etf_rotation_top || [])[0];
          const hotTop = (qb.hotspot_radar?.top_themes || [])[0];
          const critN = (qb.critical_alerts || []).length;
          const borderClr = critN > 0 ? 'rgba(220,38,38,.35)' : 'var(--hero-border)';
          const bgClr = critN > 0 ? 'rgba(220,38,38,.05)' : 'var(--accent-soft)';
          return `<div style="margin-top:9px;padding:9px 11px;background:${bgClr};border:1px solid ${borderClr};border-radius:10px;font-size:11.5px;line-height:1.55">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
              <span style="font-weight:800;color:var(--text)">🧭 个人投研中枢已联动 <small style="color:var(--text-dim);font-weight:600">(${Util.esc(qb.report_generated_at || qb.bridge_updated_at || '')})</small></span>
              <button class="btn sm" style="padding:3px 9px;font-size:11px" onclick="App.go('market')">查看投研驾驶舱 →</button>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--sub)">
              ${critN > 0 ? `<span class="tag danger">🚨 ${critN}只持仓触发止损预警</span>` : `<span class="tag ok">✅ 持仓风控正常</span>`}
              ${mp.sentiment_score != null ? `<span>🌡️ A股情绪 <b>${mp.sentiment_score}/100 (${Util.esc(mp.regime||'')})</b></span>` : ''}
              ${pr.available ? `<span>📐 日95%VaR <b>${Privacy.money('¥' + Number(pr.var_95_1d_cny||0).toFixed(0), '¥•••')}</b></span>` : ''}
              ${hotTop ? `<span>📡 主线 <b>${Util.esc(hotTop.theme)}</b></span>` : ''}
              ${etfTop ? `<span>🧭 轮动Top1 <b>${Util.esc(etfTop.name)}</b></span>` : ''}
            </div>
          </div>`;
        })()}`;
    }

    // 理财专页完整 KPI 与持仓明细表（含公差游标尺）
    const kpiEl = document.getElementById('fullPortfolioKpis');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="q-box"><div class="q-head"><span>账户总资产</span><span>仓位 ${posRatio.toFixed(1)}%</span></div><div class="q-val">${Privacy.money('¥' + totalAssets.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}))}</div></div>
        <div class="q-box"><div class="q-head"><span>持仓总市值</span><span>${rows.length} 只标的</span></div><div class="q-val">${Privacy.money('¥' + totalMkt.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}))}</div></div>
        <div class="q-box"><div class="q-head"><span>可用机动现金</span><span style="cursor:pointer;color:var(--accent)" onclick="Market.promptCash()">修改</span></div><div class="q-val">${Privacy.money('¥' + cash.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}))}</div></div>
        <div class="q-box"><div class="q-head"><span>今日预估盈亏</span><span>${tSign}${todayPct.toFixed(2)}%</span></div><div class="q-val" style="color:${tClr}">${Privacy.money(tSign + '¥' + todayPnlSum.toFixed(2), tSign + '¥•••')}</div></div>`;
    }

    const tbody = document.getElementById('fullPortfolioTbody');
    if (tbody) {
      tbody.innerHTML = rows.map(r => {
        const c = r.pct >= 0 ? 'var(--badge-up)' : 'var(--badge-down)';
        const fc = r.floatPnl >= 0 ? 'var(--badge-up)' : 'var(--badge-down)';
        const beTxt = r.breakEvenPct <= 0 ? '已水上盈利' : `回本 +${r.breakEvenPct.toFixed(1)}%`;
        const alertCell = (typeof PriceAlert !== 'undefined') ? PriceAlert.renderCell(r.code, r.name, r.price, beTxt, r.cost, r.aiReview) : beTxt;
        return `<tr style="border-bottom:1px solid var(--line-soft)">
          <td style="padding:9px 8px"><b>${Util.esc(r.name)}</b> <span class="hint mono">${r.code}</span></td>
          <td class="mono" style="padding:9px 8px;text-align:right;color:${c};font-weight:700">${r.price.toFixed(3).replace(/0$/,'')} (${r.pct>=0?'+':''}${r.pct.toFixed(2)}%)</td>
          <td class="mono" style="padding:9px 8px;text-align:right">${r.cost.toFixed(3)} / ${Privacy.money(r.shares + '股', '•••股')}</td>
          <td class="mono" style="padding:9px 8px;text-align:right;font-weight:700">${Privacy.money('¥' + r.mktVal.toFixed(2))}</td>
          <td class="mono" style="padding:9px 8px;text-align:right;color:${c}">${Privacy.money((r.todayPnl>=0?'+':'') + r.todayPnl.toFixed(1))}</td>
          <td class="mono" style="padding:9px 8px;text-align:right;color:${fc};font-weight:700">${Privacy.money((r.floatPnl>=0?'+':'') + r.floatPnl.toFixed(0))} (${r.floatPct>=0?'+':''}${r.floatPct.toFixed(1)}%)</td>
          <td style="padding:9px 8px;text-align:right">${alertCell}</td>
          <td style="padding:9px 6px;text-align:center;white-space:nowrap">
            <button class="btn ghost sm" style="padding:2px 6px" title="一键跳转看K线与五档盘口" onclick="Market.openPublicQuote('${r.code}','${Util.esc(r.name)}')">📊</button>
            <button class="btn ghost sm" style="padding:2px 6px" title="设定价位预警" onclick="PriceAlert.openEditor('${r.code}','${Util.esc(r.name)}',${r.price})">🔔</button>
            <button class="del" onclick="Market.delHolding('${r.code}')">✕</button>
          </td>
        </tr>`;
      }).join('');
    }
    this.renderResearchHub(qb);
  },

  renderResearchHub(qb){
    const syncTag = document.getElementById('investHubSyncTag');
    const srcTag = document.getElementById('investHubSrcTag');
    const subTxt = document.getElementById('investHubSubTxt');
    const kpiBox = document.getElementById('investHubKpis');
    const holdBox = document.getElementById('investHubHoldBox');
    const sigBox = document.getElementById('investHubSignalBox');
    if (!kpiBox || !holdBox || !sigBox) return;
    if (!qb) {
      if (syncTag) syncTag.textContent = '未检测到投研快照';
      holdBox.innerHTML = '<div class="empty">暂无 invest_sync.js / /api/invest 数据，可运行 python server/sync_invest.py sync 或独立投研工程 Taichu-Invest-Sys 生成快照</div>';
      sigBox.innerHTML = '';
      return;
    }

    const sh = qb.source_health || {};
    const deg = sh.degraded_providers || [];
    const ch = sh.capabilities_healthy;
    const ci = sh.capabilities_idle ?? 0;
    const ct = sh.capabilities_total || (sh.capabilities || []).length || 7;
    if (syncTag) {
      syncTag.textContent = `最新同步 ${qb.report_generated_at || qb.bridge_updated_at || '--'}`;
      syncTag.className = (qb.critical_alerts || []).length ? 'tag danger' : 'tag';
    }
    if (srcTag) {
      srcTag.textContent = deg.length
        ? `🛰️ 数据源降级: ${deg.join(',')}`
        : (ch != null ? `🛰️ 实测 ${ch}/${ct} 畅通 · ${ci} 待触发` : '🛰️ 数据源状态待采');
      srcTag.className = deg.length ? 'tag warn' : (ch === 0 ? 'tag' : 'tag ok');
    }
    if (subTxt) {
      subTxt.textContent = `持仓口径: ${qb.source || '基准'} (${qb.sync_status || 'synced'}) ｜ 多维量化风控指标与热点信号接入`;
    }

    const mp = qb.market_pulse || {};
    const pr = qb.portfolio_risk || {};
    const hr = qb.hotspot_radar || {};
    const themes = hr.top_themes || [];
    const rotTop = (qb.etf_rotation_top || [])[0];
    const ps = qb.paper_stats || {};

    kpiBox.innerHTML = `
      <div class="q-box">
        <div class="q-head"><span>🌡️ A股情绪温度</span><span class="tag ${mp.sentiment_score >= 80 ? 'warn' : 'ok'}" style="font-size:10px">${Util.esc(mp.regime || '--')}</span></div>
        <div class="q-val">${mp.sentiment_score != null ? mp.sentiment_score : '--'} <small style="font-size:12px;color:var(--text-dim)">/ 100</small></div>
        <div style="font-size:11px;color:var(--text-dim);margin-top:3px">涨停 ${mp.limit_up ?? '--'} / 跌停 ${mp.limit_down ?? '--'} · 成交 ${mp.total_amount_yi ? Number(mp.total_amount_yi).toLocaleString('zh-CN',{maximumFractionDigits:0}) + '亿' : '--'}</div>
      </div>
      <div class="q-box">
        <div class="q-head"><span>📐 EWMA 尾部风险</span><span>${pr.sample_days || '--'}日样本</span></div>
        <div class="q-val" style="color:var(--danger)">${pr.available ? Privacy.money('¥' + Number(pr.var_95_1d_cny||0).toFixed(0)) : '--'} <small style="font-size:11px;color:var(--text-dim)">(${pr.var_95_1d_pct ?? '--'}%)</small></div>
        <div style="font-size:11px;color:var(--text-dim);margin-top:3px">年化波动 ${pr.portfolio_ann_vol_pct ?? '--'}% · 有效持仓 <b>${pr.effective_holdings_n ?? '--'}</b> 只</div>
      </div>
      <div class="q-box">
        <div class="q-head"><span>📡 TrendRadar 主线</span><span>新增催化 ${hr.new_catalysts_count ?? 0}</span></div>
        <div class="q-val" style="font-size:15px">${themes[0] ? Util.esc(themes[0].theme) : '暂无聚类'}</div>
        <div style="font-size:11px;color:var(--text-dim);margin-top:3px">${themes.slice(0,3).map(t => `${Util.esc(t.theme)}(${t.hits})`).join(' · ') || '等待扫描'}</div>
      </div>
      <div class="q-box">
        <div class="q-head"><span>🧭 ETF轮动 &amp; T+1账本</span><span>Top1配置</span></div>
        <div class="q-val" style="font-size:15px">${rotTop ? `${Util.esc(rotTop.name)} <small>(${rotTop.symbol})</small>` : '空仓防御'}</div>
        <div style="font-size:11px;color:var(--text-dim);margin-top:3px">${rotTop ? `60日 ${(rotTop.ret60>=0?'+':'')}${rotTop.ret60}% · 权重${rotTop.target_weight_pct}%` : ''} ｜ 模拟 ${ps.total ?? 0}笔</div>
      </div>`;

    const reviews = qb.holding_reviews || [];
    const buildPriceRuler = (curPx, stopPx, resPx) => {
      const p = Number(curPx), lo = Number(stopPx), hi = Number(resPx);
      if (!Number.isFinite(p) || !Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return '';
      const pct = Math.max(0, Math.min(100, ((p - lo) / (hi - lo)) * 100));
      const barClr = pct < 25 ? '#dc2626' : (pct > 80 ? '#059669' : '#0284c7');
      return `<div style="margin:5px 0 4px">
        <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-dim);margin-bottom:2px">
          <span>🛑 止损 ${lo}</span><span>现价 <b style="color:${barClr}">${p}</b></span><span>🎯 压力 ${hi}</span>
        </div>
        <div style="position:relative;height:5px;border-radius:99px;background:linear-gradient(90deg,rgba(220,38,38,.25),rgba(2,132,199,.2),rgba(5,150,105,.25))">
          <div style="position:absolute;left:${pct.toFixed(1)}%;top:-2.5px;width:10px;height:10px;border-radius:50%;background:${barClr};border:2px solid var(--card);transform:translateX(-50%);box-shadow:0 1px 4px rgba(0,0,0,.25)"></div>
        </div>
      </div>`;
    };
    holdBox.innerHTML = `
      <div style="font-size:12.5px;font-weight:800;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
        <span>🚨 持仓逐只 AI 风控处方（${reviews.length} 只）</span>
        <span class="tag ${(qb.critical_alerts||[]).length ? 'danger' : 'ok'}">${(qb.critical_alerts||[]).length} 条告警</span>
      </div>
      ${reviews.length ? reviews.map(r => {
        const cls = (r.action === '止损' || r.action === '减仓') ? 'danger' : (r.action === '止盈' ? 'ok' : 'gold');
        const wickTag = (r.wick_toxicity || 0) >= 4 ? `<span class="tag danger" style="font-size:10px;margin-left:4px">⚠️长上影${r.wick_toxicity}次</span>` : '';
        const lhbTag = r.lhb_seat_summary ? `<span class="tag ${r.lhb_risk_flag === 'danger' ? 'danger' : 'ok'}" style="font-size:10px;margin-left:4px">🐉 ${Util.esc(r.lhb_seat_summary.slice(0, 22))}</span>` : '';
        const cbTag = r.linked_cb ? `<span class="tag ${r.linked_cb.clause_risk === 'high' ? 'danger' : 'gold'}" style="font-size:10px;margin-left:4px">💎${Util.esc(r.linked_cb.cb_name)}</span>` : '';
        const ruler = buildPriceRuler(r.price, r.atr_stop, r.resistance);
        return `<div style="padding:8px 10px;background:var(--card);border:1px solid var(--line-soft);border-radius:9px;margin-bottom:7px;font-size:11.5px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px">
            <span><b>${Util.esc(r.name)} <span class="mono hint">${Util.esc(r.symbol)}</span></b>${wickTag}${lhbTag}${cbTag}</span>
            <span style="display:flex;align-items:center;gap:4px">
              <span class="tag ${cls}">${Util.esc(r.action)}</span>
              <button class="btn ghost sm" style="padding:1px 6px;font-size:10.5px" title="一键打开该标的实时K线与五档盘口" onclick="Market.openPublicQuote('${Util.esc(r.symbol)}','${Util.esc(r.name)}')">📊 看盘</button>
            </span>
          </div>
          ${ruler}
          <div style="color:var(--sub);line-height:1.45">${Util.esc(r.advice || '')}</div>
        </div>`;
      }).join('') : '<div class="empty">暂无持仓研判明细</div>'}`;

    const buys = qb.buy_signals || [];
    sigBox.innerHTML = `
      <div style="font-size:12.5px;font-weight:800;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
        <span>🎯 全市场精选买点 &amp; 热点主题</span>
        <span class="tag ${buys.length ? 'ok' : 'gold'}">${buys.length} 只达标买点</span>
      </div>
      ${buys.length ? buys.map(b => {
        const isCn = String(b.market || 'CN').toUpperCase() === 'CN';
        const kBtn = isCn ? `<button class="btn ghost sm" style="padding:1px 6px;font-size:10.5px;margin-left:4px" onclick="Market.openPublicQuote('${Util.esc(b.symbol)}','${Util.esc(b.name)}')">📊</button>` : '';
        const wickTag = (b.wick_toxicity || 0) >= 4 ? `<span class="tag danger" style="font-size:10px;margin-left:4px">⚠️长上影${b.wick_toxicity}次</span>` : '';
        const ruler = buildPriceRuler(b.price, b.stop_loss, b.take_profit);
        return `<div style="padding:7px 9px;background:var(--card);border:1px solid var(--line-soft);border-radius:8px;margin-bottom:6px;font-size:11.5px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <span><b>${Util.esc(b.name)} (${Util.esc(b.market)}:${Util.esc(b.symbol)})</b>${wickTag}</span>
            <span><span class="tag ok">${Util.esc(b.action)} · ${b.score ?? '--'}分</span>${kBtn}</span>
          </div>
          ${ruler}
          <div style="color:var(--sub);margin-top:2px">现价 ${b.price ?? '--'} ｜ 止损 ${b.stop_loss ?? '--'} ｜ 建议 ${Privacy.money(`${b.suggested_shares ?? '--'}股 (${b.currency && b.currency !== 'CNY' ? `${b.currency === 'USD' ? '$' : 'HK$'}${Number(b.suggested_amount_native ?? b.suggested_amount ?? 0).toFixed(0)}≈` : ''}¥${Number(b.suggested_amount_cny ?? b.suggested_amount ?? 0).toFixed(0)})`, '••股 (¥••••)')}</div>
        </div>`;
      }).join('') : '<div style="padding:8px 10px;background:var(--card);border:1px dashed var(--line);border-radius:8px;font-size:12px;color:var(--text-dim);margin-bottom:8px">🔍 经历史回测胜率与情绪温度过滤后，今日全市场暂无严格达标买点，宁缺毋滥。</div>'}
      <div style="font-size:11.5px;font-weight:800;margin:8px 0 5px">🔥 TrendRadar 热点主线样本</div>
      ${themes.length ? themes.map(t => `
        <div style="font-size:11.5px;padding:4px 0;border-bottom:1px dashed var(--line-soft);display:flex;justify-content:space-between;gap:8px">
          <span><b>${Util.esc(t.theme)}</b> <small class="hint">(${(t.samples||[]).slice(0,2).map(s=>Util.esc(s)).join(' / ')})</small></span>
          <span class="mono" style="white-space:nowrap;color:var(--gold)">热度 ${t.heat_score}</span>
        </div>
      `).join('') : '<div class="hint">暂无显著热点主线聚类</div>'}`;

    const lhbCbBox = document.getElementById('investHubLhbCbBox');
    if (lhbCbBox) {
      const li = qb.lhb_intel || {};
      const cb = qb.cb_radar || {};
      if (li.ok || cb.ok) {
        const qa = li.quant_inst_actions || {};
        const topInst = (li.top_inst_buy || []).slice(0, 3).map(x => `<a href="javascript:void(0)" onclick="Market.openPublicQuote('${Util.esc(x.code)}','${Util.esc(x.name)}')" style="color:var(--accent);text-decoration:none;font-weight:700">${Util.esc(x.name)}</a><small class="hint">(${Util.esc(x.summary)})</small>`).join(' · ') || '暂无大额机构净买';
        const dlList = (cb.top_double_low || []).slice(0, 3).map(x => `<b>${Util.esc(x.cb_name)}</b><small class="hint">(价${x.cb_price}/双低${x.double_low})</small>`).join(' · ') || '暂无';
        const hrList = (cb.high_risk_alerts || []).slice(0, 3).map(x => `<span style="color:var(--danger)">${Util.esc(x.cb_name)}</span>`).join('、') || '无';
        lhbCbBox.innerHTML = `<div class="grid cols-2">
          <div style="background:var(--card-sub);border:1px solid var(--line-soft);border-radius:10px;padding:10px 12px;font-size:11.5px;line-height:1.55">
            <div style="font-weight:800;margin-bottom:3px;display:flex;justify-content:space-between">
              <span>🐉 龙虎榜量化/机构席位画像 (${Util.esc(li.trade_date || '--')})</span>
              <span class="mono hint">交割${qa['交割']??0} / 离割${qa['离割']??0} / 望割${qa['望割']??0}</span>
            </div>
            <div>机构聚焦：${topInst}</div>
          </div>
          <div style="background:var(--card-sub);border:1px solid var(--line-soft);border-radius:10px;padding:10px 12px;font-size:11.5px;line-height:1.55">
            <div style="font-weight:800;margin-bottom:3px;display:flex;justify-content:space-between">
              <span>💎 可转债强赎排雷 &amp; 双低雷达 (${cb.active_count ?? 0}只)</span>
              <span class="tag ${(cb.high_risk_count||0)?'danger':'ok'}" style="font-size:10px">红灯 ${cb.high_risk_count ?? 0} 只</span>
            </div>
            <div>双低参考：${dlList} ｜ 避雷：${hrList}</div>
          </div>
        </div>`;
      } else {
        lhbCbBox.innerHTML = '';
      }
    }
  },

  renderCachedIfNeeded(){
    const snap = Store.get('market_last_snapshot', null);
    if (snap && snap.quotes) this.paintSnapshot(snap.quotes, true);
    else this.renderPortfolio({});
  },

  async fetchLive(loud = false){
    const tag = document.getElementById('mktLiveTimeTag');
    if (tag) tag.textContent = '拉取中...';
    if (location.protocol.startsWith('http')) {
      try {
        const qr = await fetch('/api/invest', { cache: 'no-store' });
        if (qr.ok) this._liveInvestBridge = await qr.json();
      } catch(e){}
    }
    const baseSyms = ['sh000001', 'sz399006', 'usIXIC', 'sh518880', 'hf_GC', 'hf_SI', 'hf_HG', 'hf_CL'];
    const holdSyms = this.getHoldings().map(h => this.toQtSymbol(h.secid || h.code));
    const watchSyms = Store.get('watch_pool', this.defaultWatch).map(w => this.toQtSymbol(w.secid || w.code));
    const techSyms = this.techBenchmarks.map(t => t.qt);

    try {
      const quotes = await this.loadQtQuotes([...baseSyms, ...holdSyms, ...watchSyms, ...techSyms]);
      const ts = new Date().toTimeString().slice(0, 8);
      Store.set('market_last_snapshot', { time: ts, quotes }, true);
      this.paintSnapshot(quotes, false);
      if (tag) { tag.textContent = `🟢 实时 ${ts}`; tag.className = 'tag ok'; }
      if (loud) UI.toast('📈 已通过腾讯极速源刷新全市场股票、ETF与金银铜行情');
    } catch(e){
      const snap = Store.get('market_last_snapshot', null);
      if (snap && snap.quotes) {
        this.paintSnapshot(snap.quotes, true);
        if (tag) { tag.textContent = `缓存 ${snap.time || ''}`; tag.className = 'tag warn'; }
      } else {
        this.renderPortfolio({});
        if (tag) { tag.textContent = '离线模式'; tag.className = 'tag warn'; }
      }
      if (loud) UI.toast('⚠️ 当前网络受限，已为您展示最近一次行情快照');
    }
  },

  openPublicQuote(codeOrSecid, name){
    const raw = String(codeOrSecid || '').trim();
    const code = raw.includes('.') ? raw.split('.')[1] : raw.replace(/^(sh|sz|bj)/i, '');
    const prefix = (/^(5|6|9|11)/.test(code) || raw.startsWith('1.')) ? 'sh' : 'sz';
    window.open(`https://quote.eastmoney.com/${prefix}${code}.html`, '_blank', 'noopener');
  },

  promptCash(){
    const cur = this.getCash();
    UI.modal(`
      <h3 style="margin-bottom:8px">🏦 修改示例证券账户可用现金</h3>
      <p class="hint" style="margin-bottom:10px">用于精准计算实时仓位占比与账户总资产水位：</p>
      <input type="number" id="modalCashIn" step="0.01" value="${cur}" style="margin-bottom:14px;font-family:var(--mono);font-size:15px">
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" onclick="UI.closeModal()">取消</button>
        <button class="btn sm" onclick="const v=parseFloat(document.getElementById('modalCashIn').value);if(!isNaN(v)&&v>=0){Store.set('broker_cash_v1',v);Store.set('broker_manual_override_ts',new Date().toISOString().slice(0,19).replace('T',' '));UI.closeModal();Market.fetchLive(false);UI.toast('✅ 可用资金已更新');}">保存更新</button>
      </div>
    `, 420);
  },

  upsertHolding(){
    const code = (document.getElementById('pfCodeIn')?.value || '').trim();
    const name = (document.getElementById('pfNameIn')?.value || '').trim();
    const shares = parseInt(document.getElementById('pfSharesIn')?.value, 10);
    const cost = parseFloat(document.getElementById('pfCostIn')?.value);
    if (!/^\d{6}$/.test(code)) return UI.toast('请输入 6 位证券/ETF代码');
    if (isNaN(shares) || isNaN(cost) || cost <= 0) return UI.toast('请输入有效持仓股数与成本价');
    let list = [...this.getHoldings()];
    const idx = list.findIndex(x => x.code === code);
    if (shares <= 0) {
      list = list.filter(x => x.code !== code);
    } else {
      const item = { code, secid: this.secidOf(code), name: name || code, shares, cost };
      if (idx >= 0) list[idx] = Object.assign({}, list[idx], item);
      else list.push(item);
    }
    Store.set('broker_holdings_v1', list);
    Store.set('broker_manual_override_ts', new Date().toISOString().slice(0, 19).replace('T', ' '));
    ['pfCodeIn','pfNameIn','pfSharesIn','pfCostIn'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    this.fetchLive(true);
  },
  delHolding(code){
    Store.set('broker_holdings_v1', this.getHoldings().filter(x => x.code !== code));
    Store.set('broker_manual_override_ts', new Date().toISOString().slice(0, 19).replace('T', ' '));
    this.fetchLive(false);
  },
  resetHoldings(){
    const b = this.getInvestBridge();
    Store.set('broker_manual_override_ts', '');
    Store.set('broker_holdings_v1', (b && Array.isArray(b.holdings) && b.holdings.length) ? b.holdings : this.defaultHoldings);
    Store.set('broker_cash_v1', (b && typeof b.cash === 'number') ? b.cash : this.defaultCash);
    this.fetchLive(true);
    UI.toast('↺ 已对齐个人多市场投研系统最新持仓快照');
  },
  _ashareDict: null,
  _dictLoading: false,
  async ensureAshareDict(){
    if (this._ashareDict || this._dictLoading) return this._ashareDict;
    this._dictLoading = true;
    try {
      const rel = '0.资料/3.财务理财/ashare_dict.json';
      const u = location.protocol === 'file:' ? encodeURI(rel) : '/' + encodeURI(rel);
      const r = await fetch(u, { cache: 'force-cache' });
      if (r.ok) this._ashareDict = await r.json();
    } catch (e) { }
    this._dictLoading = false;
    return this._ashareDict;
  },
  async onWatchSearch(val){
    const drop = document.getElementById('watchSearchDrop');
    if (!drop) return;
    const kw = String(val || '').trim().toLowerCase();
    if (!kw) { drop.style.display = 'none'; return; }
    const dict = await this.ensureAshareDict();
    if (!Array.isArray(dict) || !dict.length) { drop.style.display = 'none'; return; }
    const hits = [];
    for (let i = 0; i < dict.length && hits.length < 10; i++) {
      const it = dict[i]; // [mkt, code, name, industry]
      const code = String(it[1] || ''), nm = String(it[2] || ''), ind = String(it[3] || '');
      if (code.includes(kw) || nm.toLowerCase().includes(kw) || ind.toLowerCase().includes(kw)) {
        hits.push({ mkt: it[0], code, name: nm, ind });
      }
    }
    if (!hits.length) {
      drop.innerHTML = '<div style="padding:8px 10px;font-size:12px;color:var(--text-dim)">未匹配到 A 股标的（可直接输入 6 位 ETF/股票代码回车添加）</div>';
      drop.style.display = 'block';
      return;
    }
    drop.innerHTML = hits.map(h => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-bottom:1px solid var(--line-soft);font-size:12px">
        <span style="cursor:pointer" onclick="Market.pickWatch('${h.code}','${Util.esc(h.name)}')">
          <b>${Util.esc(h.name)}</b> <span class="mono hint">${h.code}</span> <small class="hint">${Util.esc(h.ind)}</small>
        </span>
        <span style="display:flex;gap:4px">
          <button class="btn ghost sm" style="padding:1px 6px;font-size:11px" onclick="Market.pickWatch('${h.code}','${Util.esc(h.name)}')">+ 自选</button>
          <button class="btn ghost sm" style="padding:1px 6px;font-size:11px" onclick="Market.openPublicQuote('${h.mkt}.${h.code}','${Util.esc(h.name)}')">📊 看盘</button>
        </span>
      </div>`).join('');
    drop.style.display = 'block';
  },
  pickWatch(code, name){
    const drop = document.getElementById('watchSearchDrop');
    if (drop) drop.style.display = 'none';
    const inp = document.getElementById('watchCodeInput');
    if (inp) inp.value = '';
    const list = Store.get('watch_pool', this.defaultWatch);
    const secid = this.secidOf(code);
    if (!list.some(x => x.secid === secid)) {
      list.push({ secid, name: name || code });
      Store.set('watch_pool', list);
    }
    UI.toast(`⭐ 已加入自选：${name || code} (${code})`);
    this.fetchLive(true);
  },
  addWatch(){
    const drop = document.getElementById('watchSearchDrop');
    if (drop) drop.style.display = 'none';
    const inp = document.getElementById('watchCodeInput');
    const code = (inp?.value || '').trim();
    if (!/^\d{6}$/.test(code)) return UI.toast('请输入 6 位股票或 ETF 代码，或在下拉列表点击目标');
    const list = Store.get('watch_pool', this.defaultWatch);
    const secid = this.secidOf(code);
    if (!list.some(x => x.secid === secid)) {
      list.push({ secid, name: code });
      Store.set('watch_pool', list);
    }
    if (inp) inp.value = '';
    this.fetchLive(true);
  },
  delWatch(idx){
    const list = Store.get('watch_pool', this.defaultWatch);
    list.splice(idx, 1);
    Store.set('watch_pool', list);
    this.renderCachedIfNeeded();
  },
  render(){
    const doneMap = Store.getDaily('mkt_rules_done', {});
    const cBox = document.getElementById('marketCheckList');
    if (cBox) {
      cBox.innerHTML = this.rules.map(r => `
        <div class="item ${doneMap[r.code] ? 'done' : ''}" onclick="Market.toggleRule('${r.code}')" style="cursor:pointer">
          <span class="box">${doneMap[r.code] ? '✓' : ''}</span>
          <span class="grow">${Util.esc(r.label)}</span>
        </div>`).join('');
    }
    const logs = Store.list('market_logs', (a, b) => (b._u || 0) - (a._u || 0));
    const lBox = document.getElementById('marketLogList');
    if (lBox) {
      lBox.innerHTML = logs.length ? logs.slice(0, 12).map(x => `
        <div class="item">
          <span class="tag">${Util.esc(x.date)}</span>
          <span class="tag warn">${Util.esc(x.mood)}</span>
          <span class="grow"><b>${Util.esc(x.theme)}</b> · ${Util.esc(x.note)}</span>
          <button class="del" onclick="Store.softDelete('market_logs','${x.id}');Market.render()">✕</button>
        </div>`).join('') : '<div class="empty">暂无盘面复盘笔记，记录每一笔认知的进化</div>';
    }
    this.fetchLive(false);
  },
  toggleRule(code){
    const m = Store.getDaily('mkt_rules_done', {});
    m[code] = !m[code];
    Store.setDaily('mkt_rules_done', m);
    if (m[code]) Store.incrDaily('recap_done', 1);
    this.render();
  },
  saveLog(){
    const mood = document.getElementById('mktMood')?.value || '🌤️ 震荡轮动';
    const theme = (document.getElementById('mktTheme')?.value || '').trim();
    const note = (document.getElementById('mktNote')?.value || '').trim();
    if (!theme && !note) return UI.toast('请填写主线题材或复盘心得');
    Store.upsert('market_logs', { date: Util.today(), mood, theme: theme || '日常盯盘', note });
    Store.incrDaily('recap_done', 1);
    document.getElementById('mktTheme').value = '';
    document.getElementById('mktNote').value = '';
    this.render();
    UI.toast('📝 盘面复盘纪律已归档');
  }
};

/* ============================================================
   11B. 三大高阶扩展引擎：
        ① PriceAlert (区间游标尺关键价位预警灯)
        ② NetWorth   (Ghostfolio 个人总净值复利曲线 & 储蓄率)
        ③ Heatmap    (GitHub 风格 26周自律绿格子热力矩阵)
   ============================================================ */
const PriceAlert = {
  // 仅当用户手动点击「保存预警线」后才存入 v2 手工覆盖表；默认自动锚定投研中枢 ATR 止损与压力位，消除双传感器读数打架
  watchDefaults: {
    '588000': { low: 0.960, high: 1.150, note: '硬科技波段观察区间' },
    '518880': { low: 5.850, high: 6.450, note: '黄金避险配置区间' }
  },
  getManualAll(){
    return Store.get('price_alerts_manual_v2', {});
  },
  findBridgeReview(code){
    const c = String(code || '').replace(/^(sh|sz|bj|\d\.)/i, '');
    const qb = (typeof Market !== 'undefined' && Market.getInvestBridge) ? Market.getInvestBridge() : null;
    if (!qb || !Array.isArray(qb.holding_reviews)) return null;
    return qb.holding_reviews.find(r => String(r.symbol) === c) || null;
  },
  findHolding(code){
    const c = String(code || '').replace(/^(sh|sz|bj|\d\.)/i, '');
    const hs = (typeof Market !== 'undefined' && Market.getHoldings) ? Market.getHoldings() : [];
    return hs.find(h => String(h.code) === c) || null;
  },
  get(code, aiReview = null, holding = null){
    const c = String(code || '').replace(/^(sh|sz|bj|\d\.)/i, '');
    const manual = this.getManualAll()[c];
    if (manual && (manual.high > 0 || manual.low > 0)) {
      return Object.assign({ source: 'manual' }, manual);
    }
    const rv = aiReview || this.findBridgeReview(c);
    if (rv && (Number(rv.atr_stop) > 0 || Number(rv.resistance) > 0)) {
      return {
        low: Number(rv.atr_stop) || 0,
        high: Number(rv.resistance) || 0,
        note: rv.advice ? String(rv.advice).split('；')[0] : '投研ATR动态防线',
        action: rv.action || '持有',
        source: 'quant'
      };
    }
    const h = holding || this.findHolding(c);
    if (h && Number(h.cost) > 0) {
      return {
        low: +(Number(h.cost) * 0.90).toFixed(3),
        high: +(Number(h.cost) * 1.08).toFixed(3),
        note: '成本锚定默认公差带',
        source: 'cost'
      };
    }
    return this.watchDefaults[c] ? Object.assign({ source: 'watch' }, this.watchDefaults[c]) : null;
  },
  evalQuote(code, price, cost = 0, aiReview = null){
    const h = this.findHolding(code);
    const realCost = Number(cost) || Number(h?.cost) || 0;
    const cfg = this.get(code, aiReview, h);
    const p = Number(price);
    if (!cfg || isNaN(p) || p <= 0) return { cfg, state: 'none', pos: 50, underwater: false };
    const low = Number(cfg.low) || 0;
    const high = Number(cfg.high) || 0;
    const underwater = realCost > 0 && p < realCost * 0.995;
    if (high > 0 && p >= high) {
      // 第一性原理：水下深套触及反弹压力位绝不叫“止盈”，而叫“触压力位（做T/减压观察）”
      return { cfg, state: underwater ? 'res_underwater' : 'high', pos: 100, underwater };
    }
    if (low > 0 && p <= low) return { cfg, state: 'low', pos: 0, underwater };
    if (high > low && low > 0) {
      const pos = Math.max(4, Math.min(96, ((p - low) / (high - low)) * 100));
      return { cfg, state: 'mid', pos, underwater };
    }
    return { cfg, state: 'mid', pos: 50, underwater };
  },
  renderUnifiedBadge(code, price, cost = 0, aiReview = null){
    const ev = this.evalQuote(code, price, cost, aiReview);
    const rv = aiReview || this.findBridgeReview(code);
    if (ev.state === 'high') {
      return '<span class="tag in-tag" style="font-size:9.5px;padding:1px 5px;margin-left:4px" title="现价已水上突破目标止盈线">🔔触达止盈</span>';
    }
    if (ev.state === 'low') {
      return '<span class="tag danger" style="font-size:9.5px;padding:1px 5px;margin-left:4px" title="现价已触及下轨止损/防守线">🛡️触及防守</span>';
    }
    if (ev.state === 'res_underwater') {
      return `<span class="tag gold" style="font-size:9.5px;padding:1px 5px;margin-left:4px" title="现价逼近阶段压力位 ${ev.cfg.high}（尚未回本，留意冲高承接）">⚡近压力位</span>`;
    }
    if (rv && rv.action) {
      const cls = (rv.action === '止损' || rv.action === '减仓') ? 'danger' : (rv.action === '止盈' ? 'in-tag' : 'ok');
      return `<span class="tag ${cls}" style="font-size:9.5px;padding:1px 5px;margin-left:4px">${Util.esc(rv.action)}</span>`;
    }
    return '';
  },
  renderCell(code, name, price, breakEvenTxt = '', cost = 0, aiReview = null){
    const c = String(code || '').replace(/^(sh|sz|bj|\d\.)/i, '');
    const ev = this.evalQuote(c, price, cost, aiReview);
    const safeName = Util.esc(name || c);
    if (!ev.cfg) {
      return `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px">
        <span class="hint mono">${Util.esc(breakEvenTxt)}</span>
        <button class="btn ghost sm" style="padding:1px 7px;font-size:10.5px" onclick="PriceAlert.openEditor('${c}','${safeName}',${Number(price)||0})">🔔 设公差线</button>
      </div>`;
    }
    const srcLbl = ev.cfg.source === 'manual' ? '手动公差' : (ev.cfg.source === 'quant' ? '投研ATR' : '成本锚定');
    const tip = `[${srcLbl}] 防守下轨: ${ev.cfg.low || '--'} | 压力/目标上轨: ${ev.cfg.high || '--'}${ev.cfg.note ? ' · ' + ev.cfg.note : ''}`;
    if (ev.state === 'high') {
      return `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px" title="${Util.esc(tip)}">
        <span class="alert-pill-high" onclick="PriceAlert.openEditor('${c}','${safeName}',${Number(price)||0})">🔔 触达止盈 ≥${ev.cfg.high}</span>
        <span class="hint" style="font-size:10px">${Util.esc(breakEvenTxt)}</span>
      </div>`;
    }
    if (ev.state === 'res_underwater') {
      return `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px" title="${Util.esc(tip)}">
        <span class="tag gold" style="cursor:pointer" onclick="PriceAlert.openEditor('${c}','${safeName}',${Number(price)||0})">⚡ 触压力位 ≥${ev.cfg.high}</span>
        <span class="hint" style="font-size:10px">${Util.esc(breakEvenTxt)}</span>
      </div>`;
    }
    if (ev.state === 'low') {
      return `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px" title="${Util.esc(tip)}">
        <span class="alert-pill-low" onclick="PriceAlert.openEditor('${c}','${safeName}',${Number(price)||0})">🛡️ 触及防守 ≤${ev.cfg.low}</span>
        <span class="hint" style="font-size:10px">${Util.esc(breakEvenTxt)}</span>
      </div>`;
    }
    return `<div class="tol-box" onclick="PriceAlert.openEditor('${c}','${safeName}',${Number(price)||0})" title="${Util.esc(tip + '（点击可自定义覆盖）')}">
      <div style="display:flex;justify-content:space-between;font-size:10px;font-family:var(--mono);gap:6px">
        <span class="amt-out">🛡️${ev.cfg.low || '--'}</span>
        <span class="hint" style="font-size:9.5px">${Util.esc(breakEvenTxt)}</span>
        <span class="amt-in">🎯${ev.cfg.high || '--'}</span>
      </div>
      <div class="tol-track"><i class="tol-dot" style="left:${ev.pos.toFixed(0)}%"></i></div>
    </div>`;
  },
  updateGlobalBadges(quotes = {}){
    const holdings = (typeof Market !== 'undefined' && Market.getHoldings) ? Market.getHoldings() : [];
    const hits = [];
    holdings.forEach(h => {
      const code = String(h.code || '');
      const q = quotes[code] || quotes[Market.toQtSymbol(code)];
      const p = q?.price || h.price;
      if (!p) return;
      const ev = this.evalQuote(code, p, h.cost);
      if (ev.state === 'high' || ev.state === 'low') {
        hits.push({ code, name: q?.name || h.name || code, type: ev.state, price: p });
      }
    });

    const dBadge = document.getElementById('deskAlertBadge');
    const mBadge = document.getElementById('mktAlertSummaryTag');
    if (hits.length > 0) {
      const first = hits[0];
      const cls = first.type === 'high' ? 'alert-pill-high' : 'alert-pill-low';
      const verb = first.type === 'high' ? '触达止盈' : '触及防守';
      const txt = `🔔 ${hits.length}只${verb} (${first.name} ${first.price})`;
      if (dBadge) { dBadge.style.display = 'inline-flex'; dBadge.className = cls; dBadge.textContent = txt; }
      if (mBadge) { mBadge.className = cls; mBadge.textContent = txt; }
    } else {
      if (dBadge) { dBadge.style.display = 'none'; }
      if (mBadge) { mBadge.className = 'tag ok'; mBadge.textContent = `🎯 ${holdings.length} 只持仓 ATR/公差防线正常`; }
    }
  },
  openEditor(code, name, curPrice = 0){
    const c = String(code || '').replace(/^(sh|sz|bj|\d\.)/i, '');
    const cur = this.get(c) || { low: curPrice ? +(curPrice * 0.92).toFixed(3) : '', high: curPrice ? +(curPrice * 1.10).toFixed(3) : '', note: '', source: 'manual' };
    const srcHint = cur.source === 'manual' ? '当前使用：手动自定义公差线' : '当前默认联动：投研中枢 ATR 止损位与阻力位（保存后将切换为手动公差线）';
    UI.modal(`
      <h3 style="margin-bottom:6px">🔔 设定关键价位公差带：${Util.esc(name)} (${Util.esc(c)})</h3>
      <p class="hint" style="margin-bottom:12px">参考现价：<b class="mono">${curPrice || '--'}</b> · ${srcHint}</p>
      <div class="grid cols-2" style="gap:10px;margin-bottom:10px">
        <div>
          <div class="hint amt-in" style="margin-bottom:4px">🔴 上轨压力 / 目标止盈价 (≥)</div>
          <input type="number" step="0.001" id="paHighIn" value="${cur.high ?? ''}" placeholder="如 1.191" class="mono">
        </div>
        <div>
          <div class="hint amt-out" style="margin-bottom:4px">🟢 下轨防守 / ATR止损价 (≤)</div>
          <input type="number" step="0.001" id="paLowIn" value="${cur.low ?? ''}" placeholder="如 1.051" class="mono">
        </div>
      </div>
      <div style="margin-bottom:14px">
        <div class="hint" style="margin-bottom:4px">📝 触达执行剧本（尾盘 14:40 对照执行）：</div>
        <input type="text" id="paNoteIn" value="${Util.esc(cur.note || '')}" placeholder="如：放量突破上轨减半仓，跌破下轨无条件减仓...">
      </div>
      <div style="display:flex;justify-content:space-between;gap:8px">
        <button class="btn ghost sm" onclick="PriceAlert.remove('${Util.esc(c)}')">↺ 恢复投研ATR自动防线</button>
        <div style="display:flex;gap:8px">
          <button class="btn ghost sm" onclick="UI.closeModal()">取消</button>
          <button class="btn sm" onclick="PriceAlert.saveFromModal('${Util.esc(c)}')">💾 保存手动公差线</button>
        </div>
      </div>
    `, 480);
  },
  saveFromModal(code){
    const high = parseFloat(document.getElementById('paHighIn')?.value);
    const low = parseFloat(document.getElementById('paLowIn')?.value);
    const note = (document.getElementById('paNoteIn')?.value || '').trim();
    const map = Object.assign({}, this.getManualAll());
    map[code] = { high: isNaN(high) ? 0 : high, low: isNaN(low) ? 0 : low, note };
    Store.set('price_alerts_manual_v2', map);
    UI.closeModal();
    Market.renderCachedIfNeeded();
    UI.toast(`🔔 已保存 ${code} 自定义公差线`);
  },
  remove(code){
    const map = Object.assign({}, this.getManualAll());
    delete map[code];
    Store.set('price_alerts_manual_v2', map);
    UI.closeModal();
    Market.renderCachedIfNeeded();
    UI.toast('↺ 已恢复联动投研中枢 ATR 防线');
  }
};

const NetWorth = {
  getSafeCash(){
    return Number(Store.get('nw_safe_cash_v1', 30000));
  },
  openCalibrateModal(){
    const cur = this.getSafeCash();
    UI.modal(`
      <h3 style="margin-bottom:6px">🏛️ 校准安全垫现金底仓（银行定存 / 货币基金）</h3>
      <p class="hint" style="margin-bottom:12px">个人流动总净资产 = <b>安全垫现金底仓</b> + <b>证券实盘实时总资产（自动随行情跳动）</b>。校准此数值可让净值曲线 100% 贴合您真实的账户家底：</p>
      <input type="number" step="100" id="nwSafeCashIn" value="${cur}" class="mono" style="font-size:15px;margin-bottom:14px">
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" onclick="UI.closeModal()">取消</button>
        <button class="btn sm" onclick="const v=parseFloat(document.getElementById('nwSafeCashIn').value);if(!isNaN(v)&&v>=0){Store.set('nw_safe_cash_v1',v);UI.closeModal();Market.renderCachedIfNeeded();UI.toast('✅ 净值底仓已校准');}">保存校准</button>
      </div>
    `, 450);
  },
  render(brokerAssets = 25000){
    const kpiBox = document.getElementById('netWorthKpiGrid');
    const svgBox = document.getElementById('netWorthSvgBox');
    if (!kpiBox || !svgBox) return;

    const safeCash = this.getSafeCash();
    const liquidNw = safeCash + (Number(brokerAssets) || 0);
    const dz = Duzi.getData() || {};
    const salaries = dz.monthly_salaries || [];
    const debtsUnpaid = (dz.debts || []).reduce((s, x) => s + (Number(x.balance) || 0), 0);
    const peerUnpaid = Number(Money.getData()?.loan_peer?.net_unpaid || 0);
    const fullNw = liquidNw + debtsUnpaid + peerUnpaid;

    // 计算近 12 个月真实税后储蓄率（近12个月实发总收入 vs 年化日常开销 + 固定月租开销）
    const last12 = salaries.slice(-12);
    const inc12 = last12.reduce((s, r) => s + (Number(r.net_takehome) || 0), 0) || 74000;
    const annualLiving = Number(dz.daily_cost?.annual_total || 19800) + 12 * 1200; // 日常生活 + 固定月租支出
    const saveAmt12 = Math.max(0, inc12 - annualLiving);
    const saveRate = Math.min(88, Math.max(15, (saveAmt12 / inc12) * 100));

    // 安全跑道月数（按月均生活成本 ¥1,650 + 固定月租 ¥1,200 = ¥2,850/月 自由支撑月数）
    const monthlyBurn = Number(dz.daily_cost?.monthly_avg || 1650) + 1200;
    const runwayMonths = liquidNw / Math.max(1000, monthlyBurn);

    // 构造演示周期至今的逐月净值复利爬坡序列（锚定逐月实发结余，并收敛至当前实时 liquidNw）
    const rawCum = [];
    let acc = 2000;
    salaries.forEach(r => {
      const mSurplus = Math.max(400, (Number(r.net_takehome) || 5500) - 2850);
      acc += mSurplus;
      rawCum.push({ m: r.month_str, raw: acc, net: r.net_takehome });
    });
    if (!rawCum.length) {
      rawCum.push({ m: '2024-01', raw: 3000, net: 5400 }, { m: Util.today().slice(0,7), raw: liquidNw, net: 6200 });
    }
    // 检测《独自档案》薪资流水最新月份是否滞后，透明提示平推估算区间
    const curYm = Util.today().slice(0, 7);
    const lastSalYm = salaries.length ? String(salaries[salaries.length - 1].month_str || '') : '';
    const nwStaleEl = document.getElementById('nwStaleTag');
    if (nwStaleEl && lastSalYm && lastSalYm < curYm) {
      nwStaleEl.style.display = 'inline-flex';
      nwStaleEl.className = 'tag warn';
      nwStaleEl.title = 'personal_archive_demo.xlsx 薪资记录停留在 ' + lastSalYm + '，后续月份斜率按安全垫+实时证券总值平滑收敛';
      nwStaleEl.textContent = `⏳ 薪资表至 ${lastSalYm}`;
    } else if (nwStaleEl) {
      nwStaleEl.style.display = 'none';
    }
    if (rawCum[rawCum.length - 1].m !== curYm) {
      rawCum.push({ m: curYm + ' 实时', raw: acc + 2200, net: 0 });
    }
    const maxRaw = rawCum[rawCum.length - 1].raw || 1;
    const startVal = 3000;
    const series = rawCum.map((pt, i) => {
      const ratio = i === 0 ? 0 : (pt.raw - rawCum[0].raw) / Math.max(1, maxRaw - rawCum[0].raw);
      const val = startVal + ratio * Math.max(0, liquidNw - startVal);
      return { m: pt.m, val };
    });
    const netGain = liquidNw - startVal;

    kpiBox.innerHTML = `
      <div class="q-box">
        <div class="q-head"><span>🏛️ 实时流动总净资产</span><span>证券+安全垫</span></div>
        <div class="q-val amt-in" style="font-size:17px">${Privacy.money('¥' + liquidNw.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}))}</div>
        <div class="hint" style="font-size:10.5px;margin-top:3px">含待收债权全口径: ${Privacy.money('¥' + fullNw.toFixed(0))}</div>
      </div>
      <div class="q-box">
        <div class="q-head"><span>🔥 近12月净储蓄率</span><span class="tag in-tag">${saveRate >= 50 ? '极佳复利' : '稳健结余'}</span></div>
        <div class="q-val amt-in" style="font-size:17px"><span>+${saveRate.toFixed(1)}%</span></div>
        <div class="hint" style="font-size:10.5px;margin-top:3px">年化自由结余 <span class="amt-in">+${Privacy.money('¥' + saveAmt12.toFixed(0))}</span></div>
      </div>
      <div class="q-box">
        <div class="q-head"><span>📈 36个月(演示)净值累计增长</span><span>演示周期</span></div>
        <div class="q-val amt-in" style="font-size:17px">+${Privacy.money('¥' + netGain.toLocaleString('zh-CN',{maximumFractionDigits:0}))}</div>
        <div class="hint" style="font-size:10.5px;margin-top:3px">劳动结余 + 实盘投资双轮驱动</div>
      </div>
      <div class="q-box">
        <div class="q-head"><span>🛡️ 安全垫自由跑道 (FIRE)</span><span>按刚性支出计</span></div>
        <div class="q-val" style="font-size:17px"><span>${runwayMonths.toFixed(1)} 个月</span><span class="tag ok">${(runwayMonths/12).toFixed(1)}年</span></div>
        <div class="hint" style="font-size:10.5px;margin-top:3px">月刚性基线 <span class="amt-out">-${Privacy.money('¥' + monthlyBurn, '¥••••')}</span> (生活+月供)</div>
      </div>
    `;

    // 绘制 1:1 真实像素无畸变 Ghostfolio 红线渐变面积图
    const W = Math.max(580, svgBox.clientWidth || 1020), H = 230;
    const padL = 52, padR = 26, padT = 20, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxV = Math.ceil(liquidNw / 10000) * 10000 + 5000;
    const stepX = plotW / Math.max(1, series.length - 1);
    const pts = series.map((s, i) => ({
      x: padL + i * stepX,
      y: padT + plotH - (s.val / maxV) * plotH,
      m: s.m,
      val: s.val
    }));
    let dPath = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      dPath += ` C ${cx},${p0.y.toFixed(1)} ${cx},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
    }
    const areaPath = `${dPath} L ${pts[pts.length-1].x.toFixed(1)},${(padT+plotH).toFixed(1)} L ${pts[0].x.toFixed(1)},${(padT+plotH).toFixed(1)} Z`;
    const masked = Privacy.isMasked();

    let svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;display:block">
      <defs>
        <linearGradient id="nwRedGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#E11D48" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="#E11D48" stop-opacity="0.01"/>
        </linearGradient>
      </defs>`;

    [0.25, 0.5, 0.75, 1.0].forEach(r => {
      const v = maxV * r;
      const y = padT + plotH - r * plotH;
      const lbl = masked ? `${Math.round(r * 100)}%` : `¥${(v/10000).toFixed(1)}w`;
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W-padR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 3"/>`;
      svg += `<text x="${padL-7}" y="${(y+3.5).toFixed(1)}" font-size="10.5" fill="var(--text-dim)" text-anchor="end" font-family="var(--mono)">${lbl}</text>`;
    });

    svg += `<path d="${areaPath}" fill="url(#nwRedGrad)"/>`;
    svg += `<path d="${dPath}" fill="none" stroke="var(--badge-up)" stroke-width="2.6"/>`;

    pts.forEach((p, i) => {
      const isEnd = i === pts.length - 1;
      const isKey = i === 0 || (i % 8 === 0 && (pts.length - 1 - i) >= 4) || isEnd;
      const tipVal = masked ? '已开启防窥保护' : ('¥' + Math.round(p.val).toLocaleString('zh-CN'));
      if (isKey) {
        svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isEnd ? 4.8 : 3.2}" fill="var(--badge-up)" stroke="var(--card)" stroke-width="1.6"><title>${p.m} 净资产估算: ${tipVal}</title></circle>`;
        svg += `<text x="${p.x.toFixed(1)}" y="${H-8}" font-size="10" fill="var(--text-dim)" text-anchor="${isEnd?'end':'middle'}" font-family="var(--mono)">${p.m.slice(0,7)}</text>`;
      }
    });
    const lastPt = pts[pts.length - 1];
    svg += `<text x="${(lastPt.x - 8).toFixed(1)}" y="${Math.max(14, lastPt.y - 8).toFixed(1)}" font-size="11" font-weight="800" fill="var(--badge-up)" text-anchor="end" font-family="var(--mono)">📈 今日实时净值水位</text>`;
    svg += `</svg>`;
    svgBox.innerHTML = svg;
  }
};

/* ============================================================
   10. 个人消费账本与商户红黑避雷榜 (Money: 双轨离线秒开 + 直点星级)
   ============================================================ */
const Money = {
  bills: (typeof window !== 'undefined' && window.TAICHU_BILLS_DATA) ? window.TAICHU_BILLS_DATA : null,
  activeTab: 'parties',
  partyFilter: 'all',
  searchKw: '',

  getData(){
    if (!this.bills && typeof window !== 'undefined' && window.TAICHU_BILLS_DATA) {
      this.bills = window.TAICHU_BILLS_DATA;
    }
    const base = this.bills || Store.get('bills_cache_v9', null);
    if (!base) return null;
    // 合并离线期间在浏览器端打过的星级/避雷覆盖
    const ov = Store.get('party_local_overrides', {});
    if (base.parties && Object.keys(ov).length) {
      base.parties.forEach(p => {
        if (ov[p.id]) Object.assign(p, ov[p.id]);
      });
    }
    return base;
  },

  async flushPendingOverrides(){
    const ov = Store.get('party_local_overrides', {});
    const ids = Object.keys(ov || {});
    if (!ids.length) return;
    let synced = 0;
    for (const id of ids) {
      try {
        const r = await fetch(Api.url('/api/bills/party'), {
          method:'POST', headers:{ 'content-type':'application/json' },
          body: JSON.stringify(Object.assign({ id: Number(id) || id }, ov[id]))
        });
        if (r.ok) { delete ov[id]; synced++; }
      } catch(e){ break; }
    }
    if (synced > 0) Store.set('party_local_overrides', ov, true);
  },

  async fetchBills(loud = false){
    await this.flushPendingOverrides();
    try {
      const r = await fetch(Api.url('/api/bills?_=' + Date.now()));
      if (r.ok) {
        const j = await r.json();
        if (j && j.ok) {
          this.bills = j;
          Store.set('bills_cache_v9', j, true);
          this.paintAll();
          if (loud) UI.toast('✅ 已从 SQLite 账本数据库同步最新流水与商户评价');
          return;
        }
      }
    } catch(e){}
    this.paintAll();
    if (loud) UI.toast('💡 当前处于离线快照模式，消费商户与分类账本已本地就绪');
  },

  setTab(tab){
    this.activeTab = tab;
    const map = { parties:['btnTabParties','viewParties'], categories:['btnTabCats','viewCategories'], loans:['btnTabLoans','viewLoans'], quick:['btnTabQuick','viewQuick'] };
    Object.entries(map).forEach(([k, [btnId, viewId]]) => {
      const b = document.getElementById(btnId);
      const v = document.getElementById(viewId);
      if (b) b.className = (k === tab) ? 'btn sm' : 'btn ghost sm';
      if (v) v.style.display = (k === tab) ? '' : 'none';
    });
    this.paintAll();
  },

  setPartyFilter(f){
    this.partyFilter = f;
    const map = { all:'filterPartyAll', avoid:'filterPartyAvoid', rated:'filterPartyRated', unrated:'filterPartyUnrated' };
    Object.entries(map).forEach(([k, id]) => {
      const b = document.getElementById(id);
      if (b) b.className = (k === f) ? 'btn sm' : 'btn ghost sm';
    });
    this.renderParties();
  },

  onSearchChange(val){
    this.searchKw = (val || '').trim().toLowerCase();
    this.renderParties();
  },

  async quickRate(id, stars){
    const d = this.getData();
    const p = d?.parties?.find(x => x.id === id);
    if (!p) return;
    const nextRating = (p.rating === stars) ? null : stars;
    await this.savePartyMeta(id, { rating: nextRating, avoid: p.avoid || 0, tag: p.tag || '', comment: p.comment || '' }, true);
  },

  openPartyEditor(id){
    const d = this.getData();
    const p = d?.parties?.find(x => x.id === id);
    if (!p) return;
    const curR = p.rating || 0;
    UI.modal(`
      <h3 style="margin-bottom:6px">🏷️ 商户红黑评价：${Util.esc(p.name)}</h3>
      <p class="hint" style="margin-bottom:12px">累计消费 <b>${p.count}</b> 笔 · 合计 <b class="mono">¥${Number(p.amount).toFixed(2)}</b></p>
      <div style="margin-bottom:10px">
        <div class="hint" style="margin-bottom:4px">星级打分（1~5 星）：</div>
        <select id="peRatingSel">
          <option value="" ${!curR?'selected':''}>暂不打星</option>
          <option value="5" ${curR===5?'selected':''}>★★★★★ 5星 · 宝藏必回购</option>
          <option value="4" ${curR===4?'selected':''}>★★★★☆ 4星 · 体验稳健推荐</option>
          <option value="3" ${curR===3?'selected':''}>★★★☆☆ 3星 · 中规中矩</option>
          <option value="2" ${curR===2?'selected':''}>★★☆☆☆ 2星 · 性价比偏低</option>
          <option value="1" ${curR===1?'selected':''}>★☆☆☆☆ 1星 · 严重踩雷</option>
        </select>
      </div>
      <div style="margin-bottom:10px;display:flex;gap:8px;align-items:center">
        <input type="text" id="peTagIn" value="${Util.esc(p.tag || '')}" placeholder="短标签，如：味道正宗 / 乱收费 / 出餐快" style="flex:1">
        <label style="display:flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;color:var(--danger);cursor:pointer;white-space:nowrap;padding:7px 10px;border:1px solid var(--line);border-radius:9px;background:var(--card-sub)">
          <input type="checkbox" id="peAvoidChk" ${p.avoid ? 'checked' : ''} style="width:auto"> 💣 拉入避雷榜
        </label>
      </div>
      <div style="margin-bottom:14px">
        <input type="text" id="peCommentIn" value="${Util.esc(p.comment || '')}" placeholder="一句真实体验备忘（下次点单前一眼看到）...">
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" onclick="UI.closeModal()">取消</button>
        <button class="btn sm" onclick="Money.submitModalParty(${p.id})">💾 保存评价</button>
      </div>
    `, 480);
  },

  async submitModalParty(id){
    const rVal = document.getElementById('peRatingSel')?.value;
    const rating = rVal ? parseInt(rVal, 10) : null;
    const avoid = document.getElementById('peAvoidChk')?.checked ? 1 : 0;
    const tag = (document.getElementById('peTagIn')?.value || '').trim();
    const comment = (document.getElementById('peCommentIn')?.value || '').trim();
    UI.closeModal();
    await this.savePartyMeta(id, { rating, avoid, tag, comment }, false);
  },

  async savePartyMeta(id, payload, quiet){
    const d = this.getData();
    const p = d?.parties?.find(x => x.id === id);
    if (p) Object.assign(p, payload);
    // 先落本地覆盖，保证纯离线也能立即保存生效
    const ov = Store.get('party_local_overrides', {});
    ov[id] = payload;
    Store.set('party_local_overrides', ov, true);
    this.renderParties();

    try {
      const r = await fetch(Api.url('/api/bills/party'), {
        method:'POST', headers:{ 'content-type':'application/json' },
        body: JSON.stringify(Object.assign({ id }, payload))
      });
      if (r.ok) {
        const resJ = await r.json().catch(() => ({}));
        if (resJ && resJ.ok !== false) {
          const curOv = Store.get('party_local_overrides', {});
          delete curOv[id];
          Store.set('party_local_overrides', curOv, true);
          UI.toast(payload.avoid ? '💣 已标记为避雷黑名单并永久写入 SQLite 账本' : '⭐ 商户星级评价已永久写入 SQLite 账本');
          return;
        }
      }
    } catch(e){}
    if (!quiet) UI.toast('⭐ 评价已保存在本地（网关启动后可写回 SQLite）');
  },

  renderParties(){
    const box = document.getElementById('partyListContainer');
    const hint = document.getElementById('partyCountHint');
    const d = this.getData();
    if (!box) return;
    if (!d || !Array.isArray(d.parties)) {
      box.innerHTML = '<div class="empty">暂未检测到账本快照</div>';
      return;
    }
    let list = d.parties.filter(p => {
      if (this.partyFilter === 'avoid' && !p.avoid) return false;
      if (this.partyFilter === 'rated' && !p.rating) return false;
      if (this.partyFilter === 'unrated' && (p.rating || p.avoid)) return false;
      if (this.searchKw) {
        const hay = `${p.name} ${p.tag||''} ${p.comment||''}`.toLowerCase();
        if (!hay.includes(this.searchKw)) return false;
      }
      return true;
    });
    const ratedCnt = d.parties.filter(p => p.rating || p.avoid).length;
    const avoidCnt = d.parties.filter(p => p.avoid).length;
    if (hint) hint.textContent = `共 ${d.parties.length} 家商户 · 当前筛选 ${list.length} 家（已评 ${ratedCnt} 家 / 避雷 ${avoidCnt} 家）`;

    box.innerHTML = list.slice(0, 120).map(p => {
      const r = p.rating || 0;
      const starsHtml = [1,2,3,4,5].map(s => `<span class="star-btn ${s <= r ? 'lit' : ''}" title="点击评 ${s} 星" onclick="Money.quickRate(${p.id}, ${s})">★</span>`).join('');
      return `<div class="item" style="padding:10px 12px;gap:10px;${p.avoid ? 'border-color:rgba(239,68,68,.45);background:rgba(239,68,68,.04)' : ''}">
        <div class="grow" style="min-width:0">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <b style="font-size:13.5px">${Util.esc(p.name)}</b>
            ${p.avoid ? '<span class="tag danger">💣 避雷</span>' : ''}
            ${p.tag ? `<span class="tag ok">${Util.esc(p.tag)}</span>` : ''}
            <span class="hint" style="font-size:11px">${p.count} 笔</span>
          </div>
          ${p.comment ? `<div class="hint" style="font-size:11.5px;margin-top:3px">💬 ${Util.esc(p.comment)}</div>` : ''}
        </div>
        <div class="star-row" style="flex-shrink:0">${starsHtml}</div>
        <div class="mono amt-out" style="font-weight:800;font-size:13.5px;min-width:86px;text-align:right">-¥${Number(p.amount).toFixed(2)}</div>
        <button class="btn ghost sm" onclick="Money.openPartyEditor(${p.id})">评注</button>
      </div>`;
    }).join('') + (list.length > 120 ? `<div class="hint" style="text-align:center;padding:8px">仅展示前 120 家高频商户，上方搜索框可精准检索全部 ${list.length} 家</div>` : '');
  },

  isIncomeCat(cat){
    return /收入|报销|工资|奖金|兼职|红包|收回/.test(cat || '');
  },

  paintAll(){
    const d = this.getData();
    const moneyList = Store.list('money', (a, b) => (b._u || 0) - (a._u || 0));
    const ym = Util.today().slice(0, 7);
    const mMonth = moneyList.filter(x => (x.date || '').startsWith(ym));
    const quickOut = mMonth.filter(x => !this.isIncomeCat(x.cat)).reduce((s, x) => s + (Number(x.amt) || 0), 0);
    const quickIn  = mMonth.filter(x => this.isIncomeCat(x.cat)).reduce((s, x) => s + (Number(x.amt) || 0), 0);

    if (d && d.overview) {
      const rs = d.overview.real_spend || { count:0, amount:0 };
      const neu = d.overview.neutrals || { count:0, amount:0 };
      const lw = d.loan_peer || { borrowed:{count:0,amount:0}, returned:{count:0,amount:0}, net_unpaid:0, recent:[] };

      const elSpend = document.getElementById('billRealSpend');
      const elSpendSub = document.getElementById('billRealSpendSub');
      if (elSpend) {
        elSpend.className = 'hero mono amt-out';
        elSpend.innerHTML = Privacy.money('-¥' + Number(rs.amount).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}), '-¥ •••,•••');
      }
      if (elSpendSub) elSpendSub.textContent = `源自微信/支付宝对账单共 ${rs.count} 笔真实生活支出（已剥离转账与理财申赎）`;

      const elLoan = document.getElementById('billLoanNet');
      const elLoanSub = document.getElementById('billLoanSub');
      if (elLoan) {
        elLoan.className = 'hero mono amt-out';
        elLoan.innerHTML = Privacy.money('-¥' + Number(lw.net_unpaid).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}), '-¥ ••,•••');
      }
      if (elLoanSub) {
        elLoanSub.innerHTML = `累计借出 ${lw.borrowed.count} 笔 (<span class="amt-out">${Privacy.money('-¥'+lw.borrowed.amount.toFixed(0),'-¥••••')}</span>) · 已收回 ${lw.returned.count} 笔 (<span class="amt-in">${Privacy.money('+¥'+lw.returned.amount.toFixed(0),'+¥••••')}</span>)`;
      }

      const elQuick = document.getElementById('billQuickAndNeutral');
      const elNeuSub = document.getElementById('billNeutralSub');
      if (elQuick) {
        if (quickIn > 0 && quickIn >= quickOut) {
          elQuick.className = 'hero mono amt-in';
          elQuick.textContent = `+¥${(quickIn - quickOut).toFixed(2)}`;
        } else {
          elQuick.className = 'hero mono amt-out';
          elQuick.textContent = `-¥${(quickOut - quickIn).toFixed(2)}`;
        }
      }
      if (elNeuSub) elNeuSub.innerHTML = `本月随手记 <span class="amt-in">+¥${quickIn.toFixed(0)}</span> / <span class="amt-out">-¥${quickOut.toFixed(0)}</span> · 自动剔除中性互转 ${neu.count} 笔`;

      // 渲染 19 大类真实消费支出占比条 (支出一律绿色)
      const catBox = document.getElementById('catBarsContainer');
      if (catBox && Array.isArray(d.overview.categories)) {
        catBox.innerHTML = d.overview.categories.slice(0, 12).map(c => `
          <div style="margin-bottom:9px">
            <div style="display:flex;justify-content:space-between;font-size:12.5px">
              <span><b>${Util.esc(c.name)}</b> <span class="hint">(${c.count}笔)</span></span>
              <span class="mono"><b class="amt-out">-¥${Number(c.amount).toFixed(2)}</b> <span class="hint">${c.pct}%</span></span>
            </div>
            <div class="bar out-bar" style="height:6px;margin:4px 0 0"><i style="width:${Math.min(100, c.pct * 3.2)}%"></i></div>
          </div>`).join('');
      }

      // 渲染近期真实消费流水 (支出一律绿色)
      const txBox = document.getElementById('recentTxContainer');
      if (txBox && Array.isArray(d.recent_transactions)) {
        txBox.innerHTML = d.recent_transactions.map(t => `
          <div class="item" style="padding:8px 11px">
            <span class="tag">${Util.esc((t.time || '').slice(5, 16))}</span>
            <span class="tag out-tag">${Util.esc(t.category || '支出')}</span>
            <span class="grow"><b>${Util.esc(t.party)}</b> ${t.item && t.item !== '/' ? `<span class="hint">· ${Util.esc(t.item)}</span>` : ''}</span>
            <b class="mono amt-out">-¥${Number(t.amount).toFixed(2)}</b>
          </div>`).join('');
      }

      // 渲染借款对账明细 (严格遵循：收回/收入=红色 +，借出/支出=绿色 -)
      const lBox = document.getElementById('loanListContainer');
      if (lBox) {
        lBox.innerHTML = (lw.recent || []).map(x => {
          const isOut = x.direction === '支出';
          return `<div class="item">
            <span class="tag">${Util.esc((x.time||'').slice(0,16))}</span>
            <span class="tag ${isOut ? 'out-tag' : 'in-tag'}">${isOut ? '借出(支)' : '收回(收)'} · ${Util.esc(x.platform)}</span>
            <span class="grow">${x.matched ? `<span class="tag">${Util.esc(x.matched)}</span>` : '<span class="hint">待后续冲抵</span>'} ${x.note && x.note !== '/' ? Util.esc(x.note) : ''}</span>
            <b class="mono ${isOut ? 'amt-out' : 'amt-in'}">${isOut ? '-' : '+'}${Privacy.money('¥' + Number(x.amount).toFixed(2))}</b>
          </div>`;
        }).join('') || '<div class="empty">暂无往来记录</div>';
      }
    }

    this.renderParties();

    // 渲染随手记手工流水 (收入=红色 +，支出=绿色 -)
    const mBox = document.getElementById('moneyList');
    if (mBox) {
      mBox.innerHTML = moneyList.length ? moneyList.map(x => {
        const inc = this.isIncomeCat(x.cat);
        return `<div class="item">
          <span class="tag">${Util.esc(x.date)}</span>
          <span class="tag ${inc ? 'in-tag' : 'out-tag'}">${Util.esc(x.cat)}</span>
          <span class="grow">${Util.esc(x.note)}</span>
          <b class="mono ${inc ? 'amt-in' : 'amt-out'}">${inc ? '+' : '-'}¥${Number(x.amt).toFixed(2)}</b>
          <button class="del" onclick="Store.softDelete('money','${x.id}');Money.paintAll();Desk.render()">✕</button>
        </div>`;
      }).join('') : '<div class="empty">暂无手工随手记，可在上方或首页快速录入（收入红 / 支出绿）</div>';
    }
  },

  render(){
    this.paintAll();
    this.fetchBills(false);
  },

  add(){
    const cat = document.getElementById('moneyCat')?.value || '餐饮';
    const amtEl = document.getElementById('moneyAmt');
    const noteEl = document.getElementById('moneyNote');
    const amt = parseFloat(amtEl?.value);
    if (isNaN(amt) || amt <= 0) return UI.toast('请输入有效消费金额');
    Store.upsert('money', { date: Util.today(), cat, amt, note: (noteEl?.value || '').trim() || cat });
    amtEl.value = ''; if (noteEl) noteEl.value = '';
    Store.incrDaily('recap_done', 1);
    this.paintAll();
    UI.toast(`💰 已记入随手记：${cat} ¥${amt.toFixed(2)}`);
  },

  exportCsv(){
    const rows = [['日期','分类','金额','备注']];
    Store.list('money').forEach(x => rows.push([x.date, x.cat, x.amt, `"${String(x.note||'').replace(/"/g,'""')}"`]));
    const csv = '\uFEFF' + rows.map(r => r.join(',')).join('\r\n');
    const blob = new Blob([csv], { type:'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `太初随手记账-${Util.today()}.csv`;
    a.click();
    UI.toast('📥 已导出 CSV 表格');
  }
};
