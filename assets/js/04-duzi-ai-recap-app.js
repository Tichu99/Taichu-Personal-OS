/* ============================================================
   9. 硬核 AI 与工程科技雷达 (AiRadar) + 灵感闪念库 (Idea)
   ============================================================ */
const AiRadar = {
  cat: 'all',
  curatedFallback: [
    { title:'DeepSeek / Qwen 与 Claude 新一代工程推理与 Agent 编程范式演进', cat:'llm', source:'硬核精选', time:'前沿追踪', summary:'长上下文代码库理解、工具链自主编排与本地知识库 RAG 正在将日常工程研发效率提升数倍。', url:'https://news.ycombinator.com/' },
    { title:'AI 算力集群高速互联、云原生推理框架与端侧低延迟部署趋势', cat:'eng', source:'架构前沿', time:'行业纵深', summary:'量化压缩、边缘算力推理优化与异构硬件协同调度正加速推动本地智能工作流落地。', url:'https://www.ithome.com/' },
    { title:'具身智能机器人运动控制、开源仿真环境与多模态感知进展', cat:'eng', source:'科技前瞻', time:'技术前沿', summary:'轻量化端到端策略模型、开源硬件生态与多模态视觉感知正加速走向实用场景。', url:'https://www.36kr.com/' },
    { title:'MCP (Model Context Protocol) 桌面本地数据安全连接器生态全面普及', cat:'dev', source:'开源生态', time:'工具进化', summary:'本地 SQLite、Excel 台账与个人知识库无需上传云端即可直接接入大模型参谋。', url:'https://github.com/modelcontextprotocol' }
  ],
  classifyItem(title, summary = ''){
    const s = (title + ' ' + summary).toLowerCase();
    if (/机器人|算力|芯片|半导体|卫星|航天|智驾|传感|硬件|云计算|gpu|nvidia/.test(s)) return 'eng';
    if (/mcp|agent|cursor|github|vscode|cli|python|开源|sdk|workflow|api/.test(s)) return 'dev';
    return 'llm';
  },
  catBadge(c){
    const map = { llm:['🧠 大模型','ok'], eng:['⚙️ 硬核工程/具身','warn'], dev:['🛠️ Agent与开发',''] };
    return map[c] || ['📡 科技动态',''];
  },
  getItems(){
    return Store.get('ai_radar_cache_v9', this.curatedFallback);
  },
  setCat(c){
    this.cat = c;
    ['All','Llm','Eng','Dev'].forEach(k => {
      const btn = document.getElementById('aiFilter' + k);
      if (btn) btn.className = (k.toLowerCase() === c) ? 'btn sm' : 'btn ghost sm';
    });
    this.paintList();
  },
  renderDesk(){
    const box = document.getElementById('deskAiPreview');
    if (!box) return;
    const list = this.getItems().slice(0, 3);
    box.innerHTML = list.map(it => {
      const [label, cls] = this.catBadge(it.cat || this.classifyItem(it.title, it.summary));
      return `<a href="${Util.esc(it.url || '#')}" target="_blank" rel="noopener" style="display:flex;flex-direction:column;justify-content:space-between;padding:11px 13px;border-radius:11px;background:var(--card-sub);border:1px solid var(--line-soft);color:var(--text);text-decoration:none;transition:all .16s" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--line-soft)'">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span class="tag ${cls}" style="font-size:10px">${label}</span>
            <span class="hint" style="font-size:10.5px">${Util.esc(it.source || '前沿')}</span>
          </div>
          <div style="font-weight:750;font-size:12.5px;line-height:1.45;margin-bottom:5px">${Util.esc(it.title)}</div>
        </div>
        <div class="hint" style="font-size:11px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${Util.esc(it.summary || '')}</div>
      </a>`;
    }).join('');
  },
  quickCollect(idx){
    const all = this.getItems();
    const filtered = this.cat === 'all' ? all : all.filter(x => (x.cat || this.classifyItem(x.title, x.summary)) === this.cat);
    const it = filtered[idx];
    if (!it) return;
    Store.upsert('ai_notes', { date: Util.today(), title: it.title, note: (it.summary || '') + (it.url ? ` (${it.url})` : '') });
    this.render();
    UI.toast('⭐ 已一键收入下方「我的 AI 提效工具收藏夹」');
  },
  paintList(){
    const box = document.getElementById('aiRadarList');
    if (!box) return;
    const all = this.getItems();
    const filtered = this.cat === 'all' ? all : all.filter(x => (x.cat || this.classifyItem(x.title, x.summary)) === this.cat);
    box.innerHTML = filtered.map((it, idx) => {
      const [label, cls] = this.catBadge(it.cat || this.classifyItem(it.title, it.summary));
      const isGuide = (it.summary || '').startsWith('💡');
      return `<div class="item" style="flex-direction:column;align-items:stretch;gap:5px;padding:12px 14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span class="tag ${cls}">${label}</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="hint" style="font-size:11px">${Util.esc(it.source || '科技快讯')} · ${Util.esc(it.time || '')}</span>
            <button class="btn ghost sm" style="padding:2px 7px;font-size:10.5px" onclick="AiRadar.quickCollect(${idx})" title="一键加入下方工具收藏夹">⭐ 收藏</button>
          </div>
        </div>
        <a href="${Util.esc(it.url || '#')}" target="_blank" rel="noopener" style="font-weight:800;font-size:14px;color:var(--text);line-height:1.45">${Util.esc(it.title)} ↗</a>
        ${it.origTitle ? `<div style="font-size:11px;color:var(--text-dim);font-family:var(--mono);opacity:.82;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🌐 原题: ${Util.esc(it.origTitle)}</div>` : ''}
        ${it.summary ? `<div style="${isGuide ? 'background:var(--card-sub);border-left:3px solid var(--accent);padding:6px 10px;border-radius:0 7px 7px 0;color:var(--text);font-weight:500;' : 'color:var(--text-dim);'}font-size:12.5px;line-height:1.55;margin-top:2px">${Util.esc(it.summary)}</div>` : ''}
      </div>`;
    }).join('') || '<div class="empty">该分类下暂无资讯</div>';
  },
  async enrichDirectItems(rawList){
    const dict = Store.get('ai_zh_dict_v9', {});
    let dirty = false;
    const hasCjk = s => ((String(s || '')).match(/[\u4e00-\u9fa5]/g) || []).length >= 8;
    const todo = [];
    for (const it of rawList) {
      if (hasCjk(it._enTitle + ' ' + it._enDesc)) {
        if (it._kind === 'gh') {
          it.title = `[开源新秀] ${it._repoName}：${it._enDesc.slice(0, 70)}`;
          it.summary = `💡 核心内容：${it._enDesc} · 语言: ${it._lang} · ⭐ ${it._stars}`;
        }
        continue;
      }
      if (dict[it.id]?.t && dict[it.id]?.g) {
        it.origTitle = it._kind === 'gh' ? `${it._repoName}: ${it._enDesc}` : it._enTitle;
        it.title = it._kind === 'gh' ? `[开源新秀] ${dict[it.id].t} (${it._repoName})` : dict[it.id].t;
        it.summary = it._kind === 'gh'
          ? `💡 看点：${dict[it.id].g} · 语言: ${it._lang} · ⭐ ${it._stars}`
          : `💡 看点：${dict[it.id].g} · 极客热度 ${it._points}🔥 / 评论 ${it._comments}`;
        continue;
      }
      todo.push(it);
    }
    if (todo.length > 0) {
      const cfg = (typeof Assistant !== 'undefined') ? Assistant.getCfg() : {};
      if (cfg.apiKey) {
        try {
          const payload = todo.map((x, i) => ({ i, type: x._kind, name: x._repoName || '', title: x._enTitle, desc: (x._enDesc || '').slice(0, 180) }));
          const r = await fetch(cfg.baseUrl + '/chat/completions', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + cfg.apiKey },
            body: JSON.stringify({
              model: 'glm-4-flash-250414',
              messages: [{ role: 'user', content: '请将以下英文开源/科技条目转化为面向中国工程师的大白话中文导读。严格只输出纯JSON数组：[{"i":序号,"t":"简明中文标题(12~26字)","g":"一句话讲清它具体解决什么问题、怎么用(25~50字)"}]\n' + JSON.stringify(payload) }],
              temperature: 0.2,
              max_tokens: 1400
            })
          });
          if (r.ok) {
            const j = await r.json();
            let txt = String(j.choices?.[0]?.message?.content || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
            let arr = [];
            try {
              arr = JSON.parse(txt.startsWith('[') && !txt.endsWith(']') ? (txt + ']') : txt);
            } catch (pe) {
              (txt.match(/\{[^{}]+\}/g) || []).forEach(ms => { try { arr.push(JSON.parse(ms)); } catch(e2){} });
            }
            if (Array.isArray(arr)) {
              arr.forEach(row => {
                const it = todo[row.i];
                if (it && row.t && row.g) {
                  dict[it.id] = { t: row.t, g: row.g };
                  it.origTitle = it._kind === 'gh' ? `${it._repoName}: ${it._enDesc}` : it._enTitle;
                  it.title = it._kind === 'gh' ? `[开源新秀] ${row.t} (${it._repoName})` : row.t;
                  it.summary = it._kind === 'gh'
                    ? `💡 看点：${row.g} · 语言: ${it._lang} · ⭐ ${it._stars}`
                    : `💡 看点：${row.g} · 极客热度 ${it._points}🔥 / 评论 ${it._comments}`;
                  it._done = true;
                  dirty = true;
                }
              });
            }
          }
        } catch(e){}
      }
      // Google GTX 免密钥自动兜底
      for (const it of todo) {
        if (it._done) continue;
        try {
          const src = it._kind === 'gh' ? (it._enDesc || it._enTitle) : `${it._enTitle}${it._enDesc ? ' — ' + it._enDesc.slice(0, 100) : ''}`;
          const gr = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' + encodeURIComponent(src));
          if (gr.ok) {
            const gj = await gr.json();
            const zh = (gj[0] || []).map(s => s?.[0] || '').join('').trim();
            if (zh) {
              const t = zh.split(/[—。；]/)[0].slice(0, 36);
              dict[it.id] = { t, g: zh };
              it.origTitle = it._kind === 'gh' ? `${it._repoName}: ${it._enDesc}` : it._enTitle;
              it.title = it._kind === 'gh' ? `[开源新秀] ${t} (${it._repoName})` : t;
              it.summary = it._kind === 'gh'
                ? `💡 看点：${zh} · 语言: ${it._lang} · ⭐ ${it._stars}`
                : `💡 看点：${zh} · 极客热度 ${it._points}🔥 / 评论 ${it._comments}`;
              dirty = true;
            }
          }
        } catch(e){}
      }
    }
    if (dirty) Store.set('ai_zh_dict_v9', dict, true);
    return rawList;
  },
  async fetchLiveAi(loud = false){
    const dTag = document.getElementById('deskAiStatusTag');
    const pTag = document.getElementById('aiPageRefreshTag');
    if (dTag) dTag.textContent = '实时汉化抓取中...';
    const applyItems = (rawItems, modeLabel) => {
      const cleaned = rawItems.map(x => ({
        title: x.title,
        origTitle: x.origTitle || '',
        summary: x.summary || x.digest || '',
        source: x.source || '实时雷达',
        time: (x.time || x.showtime || '').slice(5, 16),
        url: x.url || 'https://news.ycombinator.com/',
        cat: this.classifyItem(x.title, (x.summary || '') + ' ' + (x.origTitle || ''))
      }));
      Store.set('ai_radar_cache_v9', cleaned, true);
      const ts = new Date().toTimeString().slice(0, 5);
      if (dTag) { dTag.textContent = `🟢 ${modeLabel} ${ts}`; dTag.className = 'tag ok'; }
      if (pTag) { pTag.textContent = `中文导读已同步 ${ts} (${cleaned.length}条)`; pTag.className = 'tag ok'; }
      this.renderDesk();
      this.paintList();
      if (loud) UI.toast(`🤖 已实时同步并汉化 ${cleaned.length} 条最新 AI 与工程动态`);
    };

    // 第一通道：优先走本地智能网关四源并发聚合 + 服务端双保险中文导读缓存
    try {
      const r = await fetch(Api.url('/api/news?force=' + (loud ? '1' : '0') + '&_=' + Date.now()));
      if (r.ok) {
        const j = await r.json();
        const arr = (j && (Array.isArray(j.items) ? j.items : j.list)) || [];
        if (arr.length > 0) {
          applyItems(arr, '四源中文实时');
          return;
        }
      }
    } catch(e){}

    // 第二通道：若网关未开（双击 file:// 纯本地打开），浏览器直连 GitHub + HN 并执行前端双保险自动汉化
    try {
      const since = new Date(Date.now() - 25 * 86400000).toISOString().slice(0, 10);
      const [ghRes, hnRes] = await Promise.allSettled([
        fetch(`https://api.github.com/search/repositories?q=topic:ai+created:>${since}&sort=stars&order=desc&per_page=6`).then(r => r.json()),
        fetch('https://hn.algolia.com/api/v1/search_by_date?query=LLM%20OR%20Claude%20OR%20DeepSeek%20OR%20MCP&tags=story&numericFilters=points>15&hitsPerPage=6').then(r => r.json())
      ]);
      const directList = [];
      if (ghRes.status === 'fulfilled' && Array.isArray(ghRes.value?.items)) {
        ghRes.value.items.forEach(repo => directList.push({
          id: 'gh_' + repo.id,
          title: `[GitHub 热门开源] ${repo.full_name}：${(repo.description || '近期高星 AI 项目').slice(0, 70)}`,
          summary: `语言: ${repo.language || 'Multi'} · ⭐ ${repo.stargazers_count} Stars`,
          source: `GitHub ⭐${repo.stargazers_count}`,
          time: (repo.pushed_at || '').replace('T', ' ').slice(0, 16),
          url: repo.html_url,
          _kind: 'gh', _repoName: repo.full_name, _enTitle: repo.name, _enDesc: repo.description || '',
          _lang: repo.language || 'Multi', _stars: repo.stargazers_count || 0
        }));
      }
      if (hnRes.status === 'fulfilled' && Array.isArray(hnRes.value?.hits)) {
        hnRes.value.hits.filter(h => h.title).forEach(h => directList.push({
          id: 'hn_' + h.objectID,
          title: h.title,
          summary: `Hacker News 极客实时热议（热度 ${h.points || 20}🔥 · 评论 ${h.num_comments || 0}）`,
          source: `HN ${h.points || 20}🔥`,
          time: (h.created_at || '').replace('T', ' ').slice(0, 16),
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          _kind: 'hn', _enTitle: h.title, _enDesc: String(h.story_text || '').replace(/<[^>]+>/g, ' ').slice(0, 180),
          _points: h.points || 20, _comments: h.num_comments || 0
        }));
      }
      if (directList.length > 0) {
        await this.enrichDirectItems(directList);
        applyItems(directList, '直连中文实时');
        return;
      }
    } catch(e){}

    // 第三通道：物理断网兜底缓存
    if (dTag) { dTag.textContent = '离线缓存'; dTag.className = 'tag warn'; }
    this.renderDesk();
    this.paintList();
    if (loud) UI.toast('⚠️ 当前处于无外网环境，已展示最近一次缓存资讯');
  },
  render(){
    this.paintList();
    const notes = Store.list('ai_notes', (a, b) => (b._u || 0) - (a._u || 0));
    const nBox = document.getElementById('aiCustomList');
    if (nBox) {
      nBox.innerHTML = notes.length ? notes.map(x => `
        <div class="item">
          <span class="tag ok">${Util.esc(x.date)}</span>
          <span class="grow"><b>${Util.esc(x.title)}</b>${x.note ? ' — ' + Util.esc(x.note) : ''}</span>
          <button class="del" onclick="Store.softDelete('ai_notes','${x.id}');AiRadar.render()">✕</button>
        </div>`).join('') : '<div class="empty">遇到好用的 AI 工具、Prompt 或工程自动化灵感，随时收藏在这里</div>';
    }
    this.fetchLiveAi(false);
  },
  add(){
    const t = document.getElementById('aiTitleInput');
    const n = document.getElementById('aiNoteInput');
    if (!t || !t.value.trim()) return UI.toast('请输入工具或资讯标题');
    Store.upsert('ai_notes', { date: Util.today(), title: t.value.trim(), note: (n?.value || '').trim() });
    t.value = ''; if (n) n.value = '';
    this.render();
    UI.toast('⭐ 已加入私享工具库');
  }
};

const Idea = {
  render(){
    const list = Store.list('ideas', (a, b) => (b._u || 0) - (a._u || 0));
    const box = document.getElementById('ideaList');
    if (!box) return;
    box.innerHTML = list.length ? list.map(x => `
      <div class="item">
        <span class="tag">${Util.esc(x.date || '')}</span>
        <span class="grow">${Util.esc(x.text)}</span>
        <button class="btn ghost sm" style="padding:3px 8px;font-size:11px" onclick="Idea.promoteToPlan('${x.id}')" title="将该灵感一键转化为短期行动待办">🎯 转为待办</button>
        <button class="del" onclick="Store.softDelete('ideas','${x.id}');Idea.render();Desk.render()">✕</button>
      </div>`).join('') : '<div class="empty">灵光一闪的项目构思、阅读摘录或生活备忘，随时记录并可一键转为待办行动</div>';
  },
  promoteToPlan(id){
    const it = Store.list('ideas').find(x => x.id === id);
    if (!it) return;
    Store.upsert('short_plans', { tag: '灵感转化', text: it.text, done: false });
    Store.softDelete('ideas', id);
    this.render();
    if (typeof Desk !== 'undefined') Desk.render();
    if (typeof Plan !== 'undefined') Plan.render();
    UI.toast('🎯 已将该条灵感转化为【短期行动待办】！');
  },
  add(){
    const inp = document.getElementById('ideaInput');
    if (!inp || !inp.value.trim()) return;
    Store.upsert('ideas', { text: inp.value.trim(), date: Util.today() });
    inp.value = '';
    Store.incrDaily('recap_done', 1);
    this.render();
    if (typeof Desk !== 'undefined') Desk.render();
    UI.toast('💡 灵感已保存');
  }
};

/* ============================================================
   11. 独自全景档案 (Duzi: 动态 Excel 解析 + 智能隐私遮罩 + 5城示例交互地图)
   ============================================================ */
const Duzi = {
  data: (typeof window !== 'undefined' && window.TAICHU_DUZI_DATA) ? window.TAICHU_DUZI_DATA : null,
  activeTab: 'salary',

  cityPlaceMeta: {
    '上海': { title:'上海市 · 示例出发地 (Demo)', tag:'示例基地', badgeColor:'#2563eb', cost:'示例基地', date:'2024~至今', desc:'示例足迹 · 演示旅行路线出发城市（可在源码或 duzi_static.local.json 中自定义）', spots:['🌃 外滩万国建筑群','🌳 滨江骑行步道','🏛️ 上海博物馆','☕ 梧桐区城市漫步'] },
    '杭州': { title:'杭州市 · 江南山水周末行', tag:'示例足迹', badgeColor:'#10b981', cost:'¥420 (示例)', date:'2025.04 (2天)', desc:'淡妆浓抹总相宜，环湖骑行与茶山竹径短途放松体验', spots:['🌊 西湖苏堤漫步','🌲 龙井茶园徒步','🏯 灵隐飞来峰','🍵 河坊街夜景'] },
    '南京': { title:'南京市 · 六朝古都人文行', tag:'示例足迹', badgeColor:'#10b981', cost:'¥560 (示例)', date:'2025.09 (2天)', desc:'明城墙、梧桐大道与钟山秋色，历史感浓厚的周末城际短途', spots:['🧱 明城墙台城段','🌳 紫金山梧桐大道','🏛️ 南京博物院','🏮 夫子庙秦淮河'] },
    '青岛': { title:'青岛市 · 碧海蓝天滨海漫游', tag:'示例足迹', badgeColor:'#10b981', cost:'¥1,180 (示例)', date:'2026.05 (3天)', desc:'红瓦绿树、碧海蓝天，沿着海岸木栈道吹海风的初夏旅程', spots:['🌊 栈桥与八大关','⛰️ 崂山环海公路','🌅 小麦岛日落','🍺 台东步行街'] },
    '西安': { title:'西安市 · 十三朝古都文化行', tag:'示例足迹', badgeColor:'#10b981', cost:'¥1,640 (示例)', date:'2026.10 (3天)', desc:'登古城墙骑行、逛博物馆、品关中风味的金秋长假行程', spots:['🧱 西安明城墙骑行','🏛️ 陕西历史博物馆','🏯 大雁塔北广场','🍜 城南老巷美食'] }
  },

  mapState: { scale: 1.0, translateX: 0, translateY: 0, isDragging: false, startX: 0, startY: 0 },

  getData(){
    if (!this.data && typeof window !== 'undefined' && window.TAICHU_DUZI_DATA) {
      this.data = window.TAICHU_DUZI_DATA;
    }
    return this.data;
  },

  async syncFromExcel(btn){
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 解析 Excel 中...'; }
    try {
      const r = await fetch(Api.url('/api/duzi/sync'), { method:'POST' });
      if (!r.ok) throw new Error('offline');
      const j = await r.json();
      if (j && j.macro_summary) {
        this.data = j;
        this.render();
        UI.toast('🎉 已重新解析《personal_archive_demo.xlsx》并更新全量档案与离线快照！');
      }
    } catch(e){
      Api.showGatewayModal();
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🔄 重算 Excel 台账'; }
    }
  },

  switchTab(tab, btnEl){
    this.activeTab = tab;
    ['salary','assets','plans','trips','memo'].forEach(t => {
      const pane = document.getElementById('duziTab-' + t);
      if (pane) pane.style.display = (t === tab) ? '' : 'none';
    });
    const nav = document.getElementById('duziTopNavBar');
    if (nav) {
      nav.querySelectorAll('.duzi-nav-item, .duzi-tab-btn').forEach(b => {
        const oc = b.getAttribute('onclick') || '';
        b.classList.toggle('active', oc.includes(`'${tab}'`));
      });
    }
    // 智能显隐：仅在薪酬成长与资产负债页展示顶部4张宏观金额卡，浏览计划/地图/备忘时清爽不抢戏
    const macroEl = document.getElementById('duziMacroKpi');
    if (macroEl) macroEl.style.display = (tab === 'salary' || tab === 'assets') ? '' : 'none';

    if (tab === 'trips') {
      requestAnimationFrame(() => this.initMapPanZoom());
    }
  },

  fmtMoney(n, priv = true){
    const s = '¥' + Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits:2, maximumFractionDigits:2 });
    return priv ? Privacy.money(s) : s;
  },

  render(){
    const d = this.getData();
    if (!d) return;
    const ms = d.macro_summary || {};
    const ao = d.asset_overview || {};

    const pTag = document.getElementById('duziPeriodTag');
    if (pTag) pTag.textContent = `${ms.period || '2024.01 ~ 2026.12'} (${ms.months_count || 36}个月 · 生成于 ${(d.generated_at||'').slice(0,10)})`;

    const sals = d.monthly_salaries || [];
    const lastYm = sals.length ? String(sals[sals.length - 1].month_str || '') : '';
    const nowYm = Util.today().slice(0, 7);
    const staleBox = document.getElementById('duziStaleBanner');
    if (staleBox) {
      if (lastYm && lastYm < nowYm && (this.activeTab === 'salary' || this.activeTab === 'assets')) {
        const [ly, lm] = lastYm.split('-').map(Number);
        const [ny, nm] = nowYm.split('-').map(Number);
        const diffM = (ny - ly) * 12 + (nm - lm);
        if (diffM >= 2) {
          staleBox.style.display = 'flex';
          staleBox.className = 'stale-banner';
          staleBox.innerHTML = `<span>⏳ <b>台账滞后提醒</b>：底层《personal_archive_demo.xlsx》最新薪资月份停留在 <b class="mono">${Util.esc(lastYm)}</b>（距今相差 ${diffM} 个月）。补录 Excel 后点击右上角「🔄 从 Excel 原件重新同步」即可一键刷新全站净值与年度汇总。</span>`;
        } else {
          staleBox.style.display = 'none';
        }
      } else {
        staleBox.style.display = 'none';
      }
    }

    // 1. 顶部宏观 4 张 KPI 卡片（严格执行：薪资收入一律红 amt-in / 大额购置支出一律绿 amt-out）
    const macroEl = document.getElementById('duziMacroKpi');
    if (macroEl) {
      const netAvg = (ms.total_net_takehome || 0) / Math.max(1, ms.months_count || 49);
      macroEl.innerHTML = `
        <div class="duzi-kpi-card"><div class="duzi-kpi-lbl">📈 36个月(演示)累计税前应发 (收入)</div><div class="duzi-kpi-val amt-in">+${this.fmtMoney(ms.total_pre_tax)}</div><div class="duzi-kpi-sub">含年终奖与专项激励 <span class="amt-in">+${this.fmtMoney(ms.total_bonus)}</span></div></div>
        <div class="duzi-kpi-card"><div class="duzi-kpi-lbl">💵 累计税后实发到手 (收入)</div><div class="duzi-kpi-val amt-in">+${this.fmtMoney(ms.total_net_takehome)}</div><div class="duzi-kpi-sub">36个月(演示)月均实发 <span class="amt-in">+${this.fmtMoney(netAvg)}</span></div></div>
        <div class="duzi-kpi-card"><div class="duzi-kpi-lbl">🏦 现金与投资储备池 (存量)</div><div class="duzi-kpi-val">${this.fmtMoney(ao.current_savings || 55000)}</div><div class="duzi-kpi-sub">含证券实盘与稳健安全垫储备</div></div>
        <div class="duzi-kpi-card"><div class="duzi-kpi-lbl">🛍️ 历年大额购置台账 (支出)</div><div class="duzi-kpi-val amt-out">-${this.fmtMoney(ao.large_expense_total)}</div><div class="duzi-kpi-sub">共 ${ao.large_expense_count || 5} 笔大宗品质生活与装备投入</div></div>
      `;
      macroEl.style.display = (this.activeTab === 'salary' || this.activeTab === 'assets') ? '' : 'none';
    }

    // 2. 年度薪酬汇总卡片（薪酬收入一律用红色 amt-in）
    const ysBox = document.getElementById('duziYearSummaryCards');
    if (ysBox && Array.isArray(d.year_summary)) {
      ysBox.innerHTML = d.year_summary.map(y => `
        <div style="padding:12px 14px;border-radius:12px;background:var(--card-sub);border:1px solid var(--line-soft)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <b style="font-size:14px">${Util.esc(y.year)} 年度</b>
            <span class="duzi-badge in-tag">${y.months_count} 个月收入</span>
          </div>
          <div class="mono amt-in" style="font-size:17px;font-weight:800">+${this.fmtMoney(y.net_takehome)}</div>
          <div class="hint" style="font-size:11px;margin-top:4px">税前 <span class="amt-in">+${this.fmtMoney(y.pre_tax)}</span></div>
          <div class="hint" style="font-size:11px">月均到手 <span class="amt-in">+${this.fmtMoney(y.avg_monthly_net)}</span></div>
        </div>`).join('');
    }

    // 初始化年份筛选下拉框
    const ySel = document.getElementById('duziSalaryYearFilter');
    if (ySel && ySel.options.length <= 1 && Array.isArray(d.year_summary)) {
      d.year_summary.forEach(y => {
        const opt = document.createElement('option');
        opt.value = String(y.year);
        opt.textContent = `${y.year} 年 (${y.months_count}个月)`;
        ySel.appendChild(opt);
      });
    }
    this.renderSalaryTable();

    // 3. 职级跃迁对标
    const clBox = document.getElementById('duziCareerLevelContent');
    if (clBox && d.career_level) {
      const cl = d.career_level;
      clBox.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:10px;padding:10px 14px;border-radius:10px;background:var(--card-sub);border:1px solid var(--line-soft)">
          <div><span class="hint">当前职级：</span><b>${Util.esc(cl.current_level)}</b></div>
          <span style="color:var(--accent)">➔</span>
          <div><span class="hint">跃迁目标：</span><b style="color:var(--accent)">${Util.esc(cl.target_level)}</b></div>
          <span class="duzi-badge in-tag">月薪增幅 ${Util.esc(cl.monthly_base_diff)} (${Util.esc(cl.annual_impact)})</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px">
          ${(cl.core_criteria || []).map(c => `<div style="padding:8px 11px;border-radius:9px;background:var(--card-sub);font-size:12.5px">🎯 ${Util.esc(c)}</div>`).join('')}
        </div>`;
    }

    // 4. 借出债权与固定扣款、大额支出 (借出流出/固定扣款/大额消费均为绿色 amt-out，已收回为红色 amt-in)
    const dbBox = document.getElementById('duziDebtsList');
    if (dbBox && Array.isArray(d.debts)) {
      dbBox.innerHTML = d.debts.map(x => `
        <div style="padding:11px 13px;border-radius:10px;border:1px solid var(--line);margin-bottom:8px;background:var(--card-sub);display:flex;justify-content:space-between;align-items:center">
          <div>
            <b>🤝 ${Util.esc(x.who)}</b> <span class="duzi-badge ${x.balance > 0 ? 'out-tag' : 'in-tag'}">${Util.esc(x.status)}</span>
            <div class="hint" style="font-size:11.5px;margin-top:3px">事由：${Util.esc(x.purpose || '个人周转')}</div>
          </div>
          <div class="mono" style="text-align:right">
            <div class="${x.balance > 0 ? 'amt-out' : 'amt-in'}" style="font-weight:800;font-size:14px">${x.balance > 0 ? ('-' + this.fmtMoney(x.balance)) : ('已收回 +' + this.fmtMoney(x.recovered || x.amount))}</div>
            <div class="hint" style="font-size:11px">原借出 <span class="amt-out">-${this.fmtMoney(x.amount)}</span></div>
          </div>
        </div>`).join('');
    }
    const pmBox = document.getElementById('duziPaymentsList');
    if (pmBox && Array.isArray(d.payments)) {
      pmBox.innerHTML = d.payments.map(p => `
        <div style="padding:11px 13px;border-radius:10px;border:1px solid var(--line);margin-bottom:8px;background:var(--card-sub)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <b>${Util.esc(p.name)}</b>
            <span class="duzi-badge out-tag">-${this.fmtMoney(p.amount)} (${Util.esc(p.cycle)})</span>
          </div>
          <div class="hint" style="font-size:12px">扣款账户：${Util.esc(p.bank)}</div>
          <div class="hint" style="font-size:11.5px;margin-top:3px">${Util.esc(p.note)}</div>
        </div>`).join('');
    }
    const leBody = document.getElementById('duziLargeExpensesBody');
    if (leBody && Array.isArray(d.large_expenses)) {
      leBody.innerHTML = d.large_expenses.map((e, i) => `
        <tr>
          <td class="mono hint">${i + 1}</td>
          <td><b>${Util.esc(e.item)}</b></td>
          <td><span class="duzi-badge out-tag">${Util.esc(e.category || '大宗购置')}</span></td>
          <td class="hint">${Util.esc(e.date || '历年台账')}</td>
          <td class="num amt-out">-${this.fmtMoney(e.amount)}</td>
        </tr>`).join('');
    }

    // 5. 重点计划与人生里程碑
    const plGrid = document.getElementById('duziPlansGrid');
    if (plGrid && Array.isArray(d.plans)) {
      plGrid.innerHTML = d.plans.map(p => {
        const pct = Math.round((Number(p.progress) || 0) * (p.progress <= 1 && p.progress > 0 ? 100 : 1));
        return `<div style="padding:13px 15px;border-radius:12px;border:1px solid var(--line);background:var(--card-sub)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span class="duzi-badge info">${Util.esc(p.category || '重点规划')}</span>
            <span class="hint mono">权重 ${Util.esc(p.weight_pct || '')} · ${Util.esc(p.status || '推进中')}</span>
          </div>
          <div style="font-weight:800;font-size:14px;margin-bottom:6px">${Util.esc(p.title)}</div>
          <div class="hint" style="font-size:11.5px;margin-bottom:6px">📅 周期：${Util.esc(p.start || '--')} ➔ ${Util.esc(p.end || '--')} (${Util.esc(p.span_months || '--')}个月)</div>
          <div class="bar" style="height:6px;margin:4px 0 0"><i style="width:${Math.max(8, pct)}%"></i></div>
        </div>`;
      }).join('');
    }

    // 6. 出游账单卡片 (出游花费一律绿色 out-tag / amt-out)
    const trBox = document.getElementById('duziTripsList');
    if (trBox && Array.isArray(d.trips)) {
      trBox.innerHTML = d.trips.map(t => `
        <div class="duzi-trip-card" style="padding:14px 16px;border-radius:13px;border:1px solid var(--line);background:var(--card-sub)">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px">
            <div>
              <b style="font-size:14px">✈️ ${Util.esc(t.name)}</b>
              <div class="hint" style="font-size:11.5px;margin-top:2px">📅 ${Util.esc(t.date)} · ${Util.esc(t.days)} · 📍 ${Util.esc(t.destination)}</div>
            </div>
            <span class="duzi-badge out-tag mono">-¥${Number(t.total_cost || 0).toFixed(2)}</span>
          </div>
          <div style="font-size:12px;line-height:1.5;margin-bottom:8px">${Util.esc(t.highlights || '')}</div>
          <div style="display:flex;flex-wrap:wrap;gap:5px">
            ${(t.breakdown || []).map(b => `<span class="tag out-tag" style="font-size:10.5px">${Util.esc(b.item)}: -¥${Number(b.amount).toFixed(0)}</span>`).join('')}
          </div>
        </div>`).join('');
    }

    // 7. 生活备忘（日常成本支出绿、宽带支出绿、存款利率日收红）
    const dcBox = document.getElementById('duziDailyCostContent');
    if (dcBox && d.daily_cost) {
      const dc = d.daily_cost;
      dcBox.innerHTML = `
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <span class="duzi-badge out-tag">年均生活总支出 -¥${dc.annual_total}</span>
          <span class="duzi-badge out-tag">月均支出 -¥${dc.monthly_avg}</span>
          <span class="tag out-tag">工作日 -¥${dc.workday_daily}/天 · 周末 -¥${dc.weekend_daily}/天</span>
        </div>
        ${(dc.breakdown || []).map(b => `<div style="padding:8px 10px;border-radius:9px;background:var(--card-sub);margin-bottom:6px;font-size:12px">
          <div style="display:flex;justify-content:space-between"><b>${Util.esc(b.item)}</b><span class="mono amt-out">-¥${b.annual}/年</span></div>
          <div class="hint" style="font-size:11px;margin-top:2px">${Util.esc(b.note)}</div>
        </div>`).join('')}`;
    }
    const tgBox = document.getElementById('duziTravelGuideList');
    const tg = d.travel_guide;
    if (tgBox && tg) {
      tgBox.innerHTML = (tg.checklist || []).map(c => `
        <div style="padding:8px 10px;border-radius:9px;background:var(--card-sub);margin-bottom:6px;font-size:12px">
          <div style="display:flex;justify-content:space-between"><b>${Util.esc(c.item)}</b><span class="duzi-badge info">${Util.esc(c.status)}</span></div>
          <div class="hint" style="font-size:11px;margin-top:2px">${Util.esc(c.desc)}</div>
        </div>`).join('') + `<div class="hint" style="margin-top:6px">💡 ${Util.esc(tg.tips || '')}</div>`;
    }
    const bbBox = document.getElementById('duziBroadbandList');
    if (bbBox && Array.isArray(d.broadband)) {
      bbBox.innerHTML = d.broadband.map(b => `
        <div style="padding:9px 11px;border-radius:9px;background:var(--card-sub);margin-bottom:6px;font-size:12px">
          <div style="display:flex;justify-content:space-between"><b>${Util.esc(b.carrier)} · ${Util.esc(b.package)}</b><span class="mono amt-out">-¥${b.monthly_fee}/月</span></div>
          <div class="hint" style="font-size:11px;margin-top:2px">${Util.esc(b.features)} · <b>${Util.esc(b.score)}</b></div>
        </div>`).join('');
    }
    const jfBox = document.getElementById('duziJointFundContent');
    if (jfBox && d.joint_fund) {
      jfBox.innerHTML = (d.joint_fund.accounts || []).map(a => `
        <div style="padding:9px 11px;border-radius:9px;background:var(--card-sub);margin-bottom:6px;font-size:12px">
          <div style="display:flex;justify-content:space-between"><b>${Util.esc(a.name)}</b><span class="mono">${this.fmtMoney(a.balance)} (${a.ratio})</span></div>
          <div class="hint" style="font-size:11px;margin-top:2px">${Util.esc(a.purpose)}</div>
        </div>`).join('') + `<div class="hint" style="margin-top:6px">⚖️ ${Util.esc(d.joint_fund.rule || '')}</div>`;
    }
    const rtBox = document.getElementById('duziRatesList');
    if (rtBox && Array.isArray(d.rates)) {
      rtBox.innerHTML = d.rates.map(r => `
        <div style="padding:8px 10px;border-radius:9px;background:var(--card-sub);margin-bottom:6px;font-size:12px;display:flex;justify-content:space-between;align-items:center">
          <div><b>${Util.esc(r.name)}</b><div class="hint" style="font-size:11px">${Util.esc(r.features)}</div></div>
          <div style="text-align:right"><span class="duzi-badge in-tag mono">+${Util.esc(r.rate)}</span><div class="amt-in" style="font-size:10.5px;margin-top:2px">万份日收 +${Util.esc(r.daily_10k)}</div></div>
        </div>`).join('');
    }
  },

  renderSalaryTable(){
    const d = this.getData();
    if (!d || !Array.isArray(d.monthly_salaries)) return;
    const yf = (document.getElementById('duziSalaryYearFilter')?.value || 'ALL').toUpperCase();
    const kw = (document.getElementById('duziSalarySearch')?.value || '').trim().toLowerCase();
    const rows = d.monthly_salaries.filter(r => {
      if (yf !== 'ALL' && String(r.year) !== yf) return false;
      if (kw && !String(r.month_str).toLowerCase().includes(kw)) return false;
      return true;
    }).slice().reverse();

    const tbody = document.getElementById('duziSalaryTableBody');
    const tfoot = document.getElementById('duziSalaryTableFoot');
    if (!tbody) return;

    let sumPre = 0, sumNet = 0, sumBonus = 0, sumIns = 0, sumTax = 0;
    tbody.innerHTML = rows.map(r => {
      sumPre += (r.total_pre_tax || 0);
      sumNet += (r.net_takehome || 0);
      sumBonus += (r.bonus || 0);
      sumIns += (r.insurance || 0);
      sumTax += (r.tax || 0);
      return `<tr>
        <td class="mono"><b>${Util.esc(r.month_str)}</b></td>
        <td class="num amt-in">+${this.fmtMoney(r.total_pre_tax)}</td>
        <td class="num amt-in" style="opacity:.85">+${this.fmtMoney(r.base_salary)}</td>
        <td class="num ${r.perf_salary>0?'amt-in':'hint'}">${r.perf_salary>0 ? ('+'+this.fmtMoney(r.perf_salary)) : '--'}</td>
        <td class="num ${r.allowance>0?'amt-in':'hint'}">${r.allowance>0 ? ('+'+this.fmtMoney(r.allowance)) : '--'}</td>
        <td class="num ${r.bonus>0?'amt-in':'hint'}">${r.bonus > 0 ? ('+'+this.fmtMoney(r.bonus)) : '--'}</td>
        <td class="num amt-out">${this.fmtMoney(r.insurance)}</td>
        <td class="num ${r.tax ? 'amt-out' : 'hint'}">${r.tax ? ('-' + this.fmtMoney(Math.abs(r.tax))) : '--'}</td>
        <td class="num amt-in" style="font-weight:800">+${this.fmtMoney(r.net_takehome)}</td>
      </tr>`;
    }).join('');

    if (tfoot) {
      tfoot.innerHTML = `<tr style="background:var(--card-sub);font-weight:800">
        <td>合计 (${rows.length}个月)</td>
        <td class="num amt-in">+${this.fmtMoney(sumPre)}</td>
        <td colspan="3" class="hint" style="text-align:right">月均实发 <span class="amt-in">+${this.fmtMoney(sumNet / Math.max(1, rows.length))}</span></td>
        <td class="num amt-in">+${this.fmtMoney(sumBonus)}</td>
        <td class="num amt-out">${this.fmtMoney(sumIns)}</td>
        <td class="num amt-out">-${this.fmtMoney(Math.abs(sumTax))}</td>
        <td class="num amt-in">+${this.fmtMoney(sumNet)}</td>
      </tr>`;
    }
  },

  syncAllPlansToWorkspace(){
    const d = this.getData();
    if (!d || !Array.isArray(d.plans)) return;
    const existing = Store.list('long_plans');
    let added = 0;
    d.plans.forEach(p => {
      if (!existing.some(x => x.title.includes(p.title.slice(0, 6)))) {
        Store.upsert('long_plans', { title: `[档案] ${p.title}`, pct: Math.max(15, Math.round((p.progress || 0) * 100)) });
        added++;
      }
    });
    Plan.render();
    UI.toast(added ? `🎯 已将 ${added} 项独自档案规划导入【计划灯塔】` : '✅ 重点规划已全部在【计划灯塔】中');
  },

  syncLargeExpensesToMoney(){
    App.go('money');
    UI.toast('💡 已跳转至消费账本，历年大额购置已在独自档案独立核算避免重复计入月度日常开销');
  },

  // --- 中国地图无级光标缩放、拖拽平移与毛玻璃打卡卡片 ---
  updateMapTransform(animate = true){
    const stage = document.getElementById('duziMapStage');
    const lbl = document.getElementById('duziZoomLevelText');
    const s = this.mapState.scale;
    if (stage) {
      stage.style.transition = animate ? 'transform 0.22s cubic-bezier(0.2, 0, 0, 1)' : 'none';
      stage.style.transform = `translate(${this.mapState.translateX}px, ${this.mapState.translateY}px) scale(${s})`;
    }
    if (lbl) lbl.textContent = Math.round(s * 100) + '%';
    const inv = 1 / s;
    document.querySelectorAll('.duzi-city-group').forEach(g => {
      const cx = parseFloat(g.getAttribute('data-cx'));
      const cy = parseFloat(g.getAttribute('data-cy'));
      if (!isNaN(cx) && !isNaN(cy)) {
        g.setAttribute('transform', `translate(${cx}, ${cy}) scale(${inv}) translate(${-cx}, ${-cy})`);
      }
    });
  },
  zoomMap(factor, clientX, clientY){
    let newScale = Math.min(16.0, Math.max(0.6, this.mapState.scale * factor));
    if (clientX !== undefined && clientY !== undefined) {
      const wrap = document.getElementById('duziMapWrapper');
      if (wrap) {
        const rect = wrap.getBoundingClientRect();
        const cursorX = clientX - (rect.left + rect.width / 2);
        const cursorY = clientY - (rect.top + rect.height / 2);
        const ratio = newScale / this.mapState.scale;
        this.mapState.translateX = cursorX - (cursorX - this.mapState.translateX) * ratio;
        this.mapState.translateY = cursorY - (cursorY - this.mapState.translateY) * ratio;
      }
    }
    this.mapState.scale = Math.round(newScale * 100) / 100;
    this.updateMapTransform(true);
  },
  resetMapZoom(){
    this.mapState.scale = 1.0; this.mapState.translateX = 0; this.mapState.translateY = 0;
    this.updateMapTransform(true);
    UI.toast('🗺️ 地图已复位至全国全景 (100%)');
  },
  focusMapFootprint(){
    this.mapState.scale = 2.1; this.mapState.translateX = 45; this.mapState.translateY = 85;
    this.updateMapTransform(true);
    UI.toast('🎯 已聚焦至华东·环海·关中示例出游足迹带');
  },
  flyToCity(cityName){
    const wp = {
      '上海':{cx:492.5,cy:306.4,scale:4.6}, '杭州':{cx:482.5,cy:322.0,scale:5.0},
      '南京':{cx:465.0,cy:300.0,scale:5.0}, '青岛':{cx:476.0,cy:255.0,scale:5.0},
      '西安':{cx:360.0,cy:273.0,scale:4.8}
    }[cityName] || {cx:492.5,cy:306.4,scale:4.6};
    this.mapState.scale = wp.scale;
    this.mapState.translateX = (480 - wp.cx) * wp.scale;
    this.mapState.translateY = (340 - wp.cy) * wp.scale;
    this.updateMapTransform(true);
    setTimeout(() => this.locateTrip(cityName), 260);
  },
  toggleMapExpand(){
    const wrap = document.getElementById('duziMapWrapper');
    const btn = document.getElementById('duziMapExpandBtn');
    if (!wrap) return;
    const exp = wrap.classList.toggle('expanded');
    if (btn) btn.textContent = exp ? '🗗' : '⛶';
    UI.toast(exp ? '📺 已展开 820px 巨幕地图视口' : '📱 已恢复标准地图视口');
  },
  showMapPlaceTip(e, cityKey){
    const info = this.cityPlaceMeta[cityKey];
    const tip = document.getElementById('duziMapTooltip');
    const wrap = document.getElementById('duziMapWrapper');
    if (!info || !tip || !wrap) return;
    tip.innerHTML = `
      <div style="font-weight:800;font-size:13.5px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);padding-bottom:6px;margin-bottom:6px">
        <span>📍 ${info.title}</span>
        <span style="color:${info.badgeColor};font-family:var(--mono);font-size:11.5px;font-weight:700">${info.cost}</span>
      </div>
      <div class="hint" style="font-size:11px;margin-bottom:5px">📅 ${info.date} · <b style="color:var(--accent)">${info.tag}</b></div>
      <div style="font-size:11.5px;line-height:1.45;margin-bottom:7px">${info.desc}</div>
      <div style="display:flex;flex-wrap:wrap;gap:4px">${info.spots.map(s => `<span class="tag" style="font-size:10.5px">${s}</span>`).join('')}</div>
    `;
    const rect = wrap.getBoundingClientRect();
    tip.style.left = Math.min(Math.max(e.clientX - rect.left, 140), rect.width - 150) + 'px';
    tip.style.top = Math.max(e.clientY - rect.top - 10, 30) + 'px';
    tip.style.display = 'block';
  },
  hideMapTip(){
    const tip = document.getElementById('duziMapTooltip');
    if (tip) tip.style.display = 'none';
  },
  locateTrip(keyword){
    const mapAlias = { '西湖':'杭州', '钟山':'南京', '崂山':'青岛', '长安':'西安' };
    const kw = mapAlias[keyword] || keyword;
    let target = null;
    document.querySelectorAll('.duzi-trip-card').forEach(c => {
      if (c.textContent.includes(kw) || c.textContent.includes(keyword)) target = c;
    });
    if (target) {
      target.scrollIntoView({ behavior:'smooth', block:'center' });
      target.style.borderColor = 'var(--accent)';
      target.style.boxShadow = '0 0 18px var(--accent-soft)';
      setTimeout(() => { target.style.borderColor = ''; target.style.boxShadow = ''; }, 2000);
      UI.toast(`📍 已定位至【${keyword}】出游账单`);
    } else {
      UI.toast(`📍 已选中【${keyword}】常驻/足迹点`);
    }
  },
  initMapPanZoom(){
    const wrap = document.getElementById('duziMapWrapper');
    if (!wrap || wrap._panZoomInited) return;
    wrap._panZoomInited = true;
    this.updateMapTransform(false);
    wrap.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoomMap(e.deltaY < 0 ? 1.2 : 0.82, e.clientX, e.clientY);
    }, { passive: false });
    wrap.addEventListener('mousedown', e => {
      if (e.target.closest('.duzi-map-zoom-bar') || e.target.closest('button')) return;
      this.mapState.isDragging = true;
      this.mapState.startX = e.clientX - this.mapState.translateX;
      this.mapState.startY = e.clientY - this.mapState.translateY;
      wrap.classList.add('grabbing');
    });
    window.addEventListener('mousemove', e => {
      if (!this.mapState.isDragging) return;
      this.mapState.translateX = e.clientX - this.mapState.startX;
      this.mapState.translateY = e.clientY - this.mapState.startY;
      this.updateMapTransform(false);
    });
    window.addEventListener('mouseup', () => {
      if (this.mapState.isDragging) {
        this.mapState.isDragging = false;
        wrap.classList.remove('grabbing');
      }
    });
    wrap.addEventListener('dblclick', e => {
      if (e.target.closest('.duzi-city-group') || e.target.closest('button') || e.target.closest('.duzi-map-zoom-bar')) return;
      this.zoomMap(1.6, e.clientX, e.clientY);
    });
  }
};

const Heatmap = {
  mode: 'all',
  setMode(m){
    this.mode = m;
    document.querySelectorAll('#hmFilterBar button').forEach(b => {
      b.className = (b.dataset.hm === m) ? 'btn sm' : 'btn ghost sm';
    });
    this.renderFull();
  },
  buildDailyMap(){
    const map = {};
    const ensure = d => {
      if (!map[d]) map[d] = { steps:0, slp:0, deep:0, score:0, workout:0, actions:0 };
      return map[d];
    };
    const hd = Health.getData() || {};
    const hist = hd.heatmap_history || (hd.recent_30_days || []).map(x => ({ d:x.date, st:x.steps, slp:x.sleep_minutes, dp:x.deep_sleep_min, sc:x.sleep_score }));
    hist.forEach(h => {
      if (!h.d) return;
      const o = ensure(h.d);
      o.steps = h.st || 0;
      o.slp = h.slp || 0;
      o.deep = h.dp || 0;
      o.score = h.sc || 0;
    });
    (hd.workouts || []).forEach(w => {
      const dt = (w.start_at || '').slice(0, 10);
      if (dt) ensure(dt).workout += (w.duration_minutes || 20);
    });
    Store.list('short_plans').forEach(x => { if (x.done && x.doneDate) ensure(x.doneDate).actions += 1; });
    Store.list('market_logs').forEach(x => { if (x.date) ensure(x.date).actions += 1; });
    Store.list('ideas').forEach(x => { if (x.date) ensure(x.date).actions += 1; });
    Store.list('money').forEach(x => { if (x.date) ensure(x.date).actions += 1; });
    return map;
  },
  levelOf(info, mode){
    if (!info) return 0;
    if (mode === 'sleep') {
      if (!info.slp) return 0;
      let lv = 1;
      if (info.slp >= 420) lv++;
      if (info.deep >= 90) lv++;
      if (info.score >= 82) lv++;
      return Math.min(4, lv);
    }
    if (mode === 'sport') {
      if (info.workout > 0) return 4;
      if (info.steps >= 11000) return 4;
      if (info.steps >= 8000) return 3;
      if (info.steps >= 4500) return 2;
      if (info.steps >= 1000) return 1;
      return 0;
    }
    if (mode === 'action') {
      return Math.min(4, info.actions ? info.actions + 1 : 0);
    }
    // 综合自律 (0~4 级)
    let pts = 0;
    if (info.slp >= 420) pts += 1;
    if (info.deep >= 90) pts += 1;
    if (info.steps >= 8000 || info.workout > 0) pts += 1;
    if (info.actions > 0 || info.workout > 0 || info.steps >= 10000) pts += 1;
    if (pts === 0 && (info.slp > 180 || info.steps >= 2000)) pts = 1;
    return Math.min(4, pts);
  },
  calcStreaks(dayMap){
    let curStreak = 0, bestStreak = 0, run = 0, activeTotal = 0;
    const today = new Date();
    for (let i = 363; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const ds = Util.dateOf(d);
      const lv = this.levelOf(dayMap[ds], 'all');
      if (lv >= 1) {
        run++;
        activeTotal++;
        if (run > bestStreak) bestStreak = run;
      } else if (i > 0) {
        // 若今天刚起床还没同步完，不打断昨天已连成的 streak
        run = 0;
      }
    }
    curStreak = run;
    return { curStreak, bestStreak, activeTotal };
  },
  showDetail(ds, lv){
    const el = document.getElementById('hmHoverDetailTxt');
    if (!el) return;
    const info = (this._cacheMap || {})[ds] || { steps:0, slp:0, deep:0, workout:0, actions:0 };
    const wkNames = ['周日','周一','周二','周三','周四','周五','周六'];
    const wk = wkNames[new Date(ds + 'T00:00:00').getDay()] || '';
    el.innerHTML = `📅 <b>${ds} (${wk})</b> · 热力等级 <b>Lv.${lv}/4</b> · 🌙 实睡 <b>${info.slp ? Util.fmtMinCn(info.slp) : '未记录'}</b>${info.deep ? ` (深睡 ${Util.fmtMin(info.deep)})` : ''} · 🚶 <b>${(info.steps||0).toLocaleString()} 步</b>${info.workout ? ` · 🏋️ 运动 ${info.workout}m` : ''} · 🎯 行动记录 <b>${info.actions || 0}</b> 项`;
  },
  buildGridHtml(weeksCount, mini = false){
    const dayMap = this.buildDailyMap();
    this._cacheMap = dayMap;
    const today = new Date();
    // 对齐本周周日作为最后一列的最后一行（周一=第1行 ... 周日=第7行）
    const dow = (today.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const endSunday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (6 - dow));
    const totalDays = weeksCount * 7;
    const startMonday = new Date(endSunday.getFullYear(), endSunday.getMonth(), endSunday.getDate() - (totalDays - 1));

    const cells = [];
    const monthLabels = [];
    let lastMonth = -1;
    for (let w = 0; w < weeksCount; w++) {
      const colFirst = new Date(startMonday.getFullYear(), startMonday.getMonth(), startMonday.getDate() + w * 7);
      const m = colFirst.getMonth() + 1;
      monthLabels.push(m !== lastMonth ? `${m}月` : '');
      lastMonth = m;

      for (let r = 0; r < 7; r++) {
        const cur = new Date(startMonday.getFullYear(), startMonday.getMonth(), startMonday.getDate() + w * 7 + r);
        const ds = Util.dateOf(cur);
        const isFuture = cur > today;
        const lv = isFuture ? 0 : this.levelOf(dayMap[ds], mini ? 'all' : this.mode);
        const info = dayMap[ds];
        const tip = isFuture ? `${ds} (未来待解锁)` : `${ds} | Lv.${lv} | 睡眠:${info?.slp ? Util.fmtMin(info.slp) : '--'} | 步数:${info?.steps || 0}步`;
        cells.push(`<div class="hm-cell hm-lv${lv}" style="${isFuture ? 'opacity:.25;pointer-events:none' : ''}" title="${tip}" onmouseenter="Heatmap.showDetail('${ds}', ${lv})"></div>`);
      }
    }
    if (mini) {
      return `<div class="hm-grid mini">${cells.join('')}</div>`;
    }
    return `
      <div class="hm-months" style="grid-template-columns:repeat(${weeksCount}, 18px)">${monthLabels.map(m => `<span>${m}</span>`).join('')}</div>
      <div class="hm-body">
        <div class="hm-weekdays"><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div>
        <div class="hm-grid">${cells.join('')}</div>
      </div>
    `;
  },
  renderDeskMini(){
    const box = document.getElementById('deskMiniHeatmap');
    const badge = document.getElementById('deskStreakBadge');
    const dayMap = this.buildDailyMap();
    const st = this.calcStreaks(dayMap);
    if (badge) badge.textContent = `🔥 连续 ${st.curStreak} 天 · 累计 ${st.activeTotal} 天`;
    if (box) box.innerHTML = this.buildGridHtml(22, true);
  },
  renderFull(){
    const box = document.getElementById('recapHeatmapBox');
    const badge = document.getElementById('hmStreakStatsBadge');
    const dayMap = this.buildDailyMap();
    const st = this.calcStreaks(dayMap);
    if (badge) badge.textContent = `🔥 当前连续 ${st.curStreak} 天 · 🏆 最长连续 ${st.bestStreak} 天 · 🌟 年度点亮 ${st.activeTotal} 天`;
    if (box) box.innerHTML = this.buildGridHtml(52, false);
  }
};

/* ============================================================
   12. 太初流式 AI 智能参谋 (Assistant: 零明文密钥 + 真 SSE 流式 + 富文本)
   ============================================================ */
const Assistant = {
  _busy: false,
  cleanBaseUrl(u){
    return String(u || 'https://open.bigmodel.cn/api/paas/v4').trim().replace(/\/chat\/completions\/?$/i, '').replace(/\/+$/, '');
  },
  getDefaultCfg(){
    const loc = (typeof window !== 'undefined' && window.TAICHU_LOCAL_AI_DEFAULT) ? window.TAICHU_LOCAL_AI_DEFAULT : {};
    const m = (!loc.model || loc.model === 'glm-5.3-flash') ? 'glm-4-flash-250414' : loc.model;
    return {
      baseUrl: this.cleanBaseUrl(loc.baseUrl),
      model: m,
      apiKey: loc.apiKey || ''
    };
  },
  getCfg(){
    const def = this.getDefaultCfg();
    let storedModel = Store.get('cfg_aiModel', '');
    if (storedModel === 'glm-5.3-flash') {
      storedModel = 'glm-4-flash-250414';
      Store.set('cfg_aiModel', storedModel, true);
    }
    return {
      baseUrl: this.cleanBaseUrl(Store.get('cfg_aiBaseUrl', '') || def.baseUrl),
      model: storedModel || def.model,
      apiKey: Store.getSecret('aiApiKey') || def.apiKey
    };
  },
  updateBadge(){
    const b = document.getElementById('aiKeyBadge');
    if (!b) return;
    const c = this.getCfg();
    const ready = !!(c.apiKey || Api.online);
    b.textContent = ready ? `🟢 流式就绪 (${c.model})` : '⚠️ 未配置本地密钥';
    b.className = 'tag ' + (ready ? 'ok' : 'warn');
  },
  toggleConfigPanel(){
    const d = document.getElementById('aiConfigDrawer');
    if (!d) return;
    const open = d.style.display === 'none';
    d.style.display = open ? '' : 'none';
    if (open) {
      const c = this.getCfg();
      document.getElementById('cfgAiBaseUrl').value = c.baseUrl;
      document.getElementById('cfgAiModel').value = c.model;
      document.getElementById('cfgAiApiKey').value = Store.getSecret('aiApiKey') || '';
    }
  },
  saveConfigFromUI(){
    const u = (document.getElementById('cfgAiBaseUrl')?.value || '').trim();
    const m = (document.getElementById('cfgAiModel')?.value || '').trim();
    const k = (document.getElementById('cfgAiApiKey')?.value || '').trim();
    if (u) Store.set('cfg_aiBaseUrl', u, true);
    if (m) Store.set('cfg_aiModel', m, true);
    if (k) Store.setSecret('aiApiKey', k);
    this.updateBadge();
    UI.toast('✅ AI 接口配置已保存至浏览器加密槽');
  },
  resetDefaultConfig(){
    Store.remove('cfg_aiBaseUrl');
    Store.remove('cfg_aiModel');
    Store.setSecret('aiApiKey', '');
    this.updateBadge();
    UI.toast('↺ 已恢复本地默认 AI 模型配置');
  },
  async testConnection(){
    this.saveConfigFromUI();
    UI.toast('🔌 正在测试大模型连通性...');
    try {
      const c = this.getCfg();
      const r = await fetch(c.baseUrl + '/chat/completions', {
        method:'POST',
        headers:{ 'content-type':'application/json', 'authorization':'Bearer ' + c.apiKey },
        body: JSON.stringify({ model: c.model, messages:[{role:'user', content:'请只回复：连接正常'}], max_tokens: 16 })
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      UI.toast('🎉 大模型直连响应正常！');
    } catch(e){
      UI.toast('⚠️ 直连受阻，若已开启本地网关将自动通过网关代理流式请求');
    }
  },
  buildContext(src){
    src = src || document.getElementById('aiDataSourceSelect')?.value || 'all';
    const parts = [`【当前日期】${Util.today()} · 用户：Taichu OS 个人用户`];
    if (src === 'all' || src === 'plan') {
      const lp = Store.list('long_plans').map(x => `${x.title}(${x.pct}%)`).join('；');
      const sp = Store.list('short_plans').map(x => `[${x.done?'已完':'待办'}]${x.text}`).join('；');
      parts.push(`【计划灯塔】长期目标：${lp || '无'} | 短期行动：${sp || '无'}`);
    }
    if (src === 'all' || src === 'health') {
      const h = Health.getData();
      if (h) {
        const s = h.latest_sleep || {};
        const rhy = h.sleep_rhythm_7d || {};
        const hr = Health.findLatestValid('hr') || {};
        parts.push(`【手环健康】最新睡眠(${s.date})：评分${s.sleep_score}分，实睡${Util.fmtMinCn(s.asleep_minutes)}，深睡${Util.fmtMinCn(s.deep_minutes)}，REM${Util.fmtMinCn(s.rem_minutes)}，入睡${s.bedtime}->醒来${s.wakeup}；近7日均入睡${rhy.avg_bedtime}，凌晨1点后熬夜${rhy.late_nights_after_1am}晚；今日步数${h.latest?.steps||0}步，最近静息心率${hr.resting_bpm||'--'}bpm。`);
      }
    }
    if (src === 'all' || src === 'market') {
      const holds = Market.getHoldings().map(h => `${h.name}(${h.code}) ${h.shares}股 成本${h.cost}`).join('，');
      const cash = Market.getCash();
      const logs = Store.list('market_logs').slice(-3).map(l => `${l.date}[${l.mood}]${l.theme}:${l.note}`).join('；');
      const qb = Market.getInvestBridge();
      const qbExtra = qb ? `｜投研中枢(${qb.report_generated_at||''})：市场情绪${qb.market_pulse?.sentiment_score??'--'}/100(${qb.market_pulse?.regime||'--'})，EWMA日VaR¥${qb.portfolio_risk?.var_95_1d_cny??'--'}，预警${(qb.critical_alerts||[]).length}条，ETF轮动Top1=${(qb.etf_rotation_top||[])[0]?.name||'--'}` : '';
      parts.push(`【核心实盘】持仓：${holds}；可用机动现金：¥${cash.toFixed(2)}；近期盘面笔记：${logs || '无'}${qbExtra}`);
    }
    if (src === 'all' || src === 'money') {
      const b = Money.getData();
      if (b && b.overview) {
        const cats = (b.overview.categories || []).slice(0, 6).map(c => `${c.name}¥${c.amount}(${c.pct}%)`).join('、');
        parts.push(`【消费账本】真实消费累计 ${b.overview.real_spend?.count} 笔共 ¥${b.overview.real_spend?.amount}，前六大分类：${cats}；待收回个人借款净额 ¥${b.loan_peer?.net_unpaid || 0}。`);
      }
    }
    if (src === 'all' || src === 'duzi') {
      const dz = Duzi.getData();
      if (dz && dz.macro_summary) {
        parts.push(`【独自档案】${dz.macro_summary.period}共${dz.macro_summary.months_count}个月累计税前¥${dz.macro_summary.total_pre_tax}，实发¥${dz.macro_summary.total_net_takehome}；历年大额购置${dz.asset_overview?.large_expense_count}笔共¥${dz.asset_overview?.large_expense_total}。`);
      }
    }
    return parts.join('\n');
  },
  onDataSourceChange(){
    const box = document.getElementById('aiContextPreviewBox');
    if (box && box.style.display !== 'none') box.textContent = this.buildContext();
  },
  toggleContextPreview(){
    const box = document.getElementById('aiContextPreviewBox');
    const txt = document.getElementById('btnContextPreviewText');
    if (!box) return;
    const show = box.style.display === 'none';
    box.style.display = show ? '' : 'none';
    if (show) box.textContent = this.buildContext();
    if (txt) txt.textContent = show ? '🙈 收起上下文摘要' : '👁️ 预览注入的数据摘要';
  },
  copyContext(){
    navigator.clipboard?.writeText(this.buildContext());
    UI.toast('📋 已复制结构化个人数据摘要');
  },
  mdToHtml(md){
    let s = Util.esc(md || '');
    s = s.replace(/```([\s\S]*?)```/g, '<pre style="background:var(--card-sub);padding:10px 12px;border-radius:9px;border:1px solid var(--line);overflow-x:auto;font-family:var(--mono);font-size:12px;margin:8px 0">$1</pre>');
    s = s.replace(/^###\s+(.+)$/gm, '<h3 style="margin:11px 0 5px;font-size:14.5px;color:var(--accent)">$1</h3>');
    s = s.replace(/^##\s+(.+)$/gm, '<h3 style="margin:13px 0 6px;font-size:15.5px;border-bottom:1px solid var(--line-soft);padding-bottom:4px">$1</h3>');
    s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/^\s*[-*]\s+(.+)$/gm, '<li style="margin:3px 0">$1</li>');
    s = s.replace(/(<li[\s\S]*?<\/li>)/g, '<ul style="padding-left:18px;margin:5px 0">$1</ul>');
    s = s.replace(/<\/ul>\s*<ul[^>]*>/g, '');
    return s.replace(/\n\n+/g, '<br><br>').replace(/\n/g, '<br>');
  },
  renderHistoryPills(){
    const box = document.getElementById('aiHistoryPills');
    if (!box) return;
    const hist = Store.get('ai_chat_history_v9', []);
    box.innerHTML = hist.map((h, i) => `
      <button class="btn ghost sm" onclick="Assistant.showHistory(${i})" title="${Util.esc(h.q)}">💬 ${Util.esc(h.q.slice(0, 14))}...</button>
    `).join('');
  },
  showHistory(i){
    const hist = Store.get('ai_chat_history_v9', []);
    const it = hist[i];
    if (!it) return;
    document.getElementById('aiPromptInput').value = it.q;
    document.getElementById('aiReplyBox').innerHTML = this.mdToHtml(it.a);
  },
  clearHistory(){
    Store.remove('ai_chat_history_v9');
    this.renderHistoryPills();
    document.getElementById('aiReplyBox').innerHTML = '<div class="hint">对话记录已清空，随时输入新问题。</div>';
  },
  askFromPage(src){
    App.go('assistant');
    const sel = document.getElementById('aiDataSourceSelect');
    if (sel) sel.value = src || 'all';
    this.onDataSourceChange();
    setTimeout(() => document.getElementById('aiPromptInput')?.focus(), 80);
  },
  quickAsk(src, promptText){
    App.go('assistant');
    const sel = document.getElementById('aiDataSourceSelect');
    if (sel) sel.value = src || 'all';
    const inp = document.getElementById('aiPromptInput');
    if (inp) inp.value = promptText;
    this.ask();
  },
  async ask(){
    if (this._busy) return;
    const inp = document.getElementById('aiPromptInput');
    const out = document.getElementById('aiReplyBox');
    const btn = document.getElementById('btnAiSend');
    const q = (inp?.value || '').trim();
    if (!q) return UI.toast('请输入您想探讨的问题');

    const cfg = this.getCfg();
    const ctx = this.buildContext();
    const messages = [
      { role:'system', content:'你是「太初的工作台」首席私人参谋，服务于「太初的工作台」个人用户。请基于下方真实本地数据，用简体中文给出犀利、结构化、接地气且可直接执行的分析与建议，拒绝空话套话。\n\n' + ctx },
      { role:'user', content: q }
    ];

    this._busy = true;
    if (btn) { btn.disabled = true; btn.textContent = '⏳ 流式思考中...'; }
    if (out) out.innerHTML = '<span class="hint">✨ 正在汇总本地数据并建立流式推理通道...</span>';

    let fullText = '';
    try {
      // 优先走本地网关 /api/ai/stream（免跨域且支持服务端安全密钥托管），若网关未开则直连兼容接口
      let res = null;
      if (Api.online) {
        res = await fetch(Api.url('/api/ai/stream'), {
          method:'POST', headers:{ 'content-type':'application/json' },
          body: JSON.stringify({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey: cfg.apiKey, messages })
        }).catch(() => null);
      }
      if (!res || !res.ok) {
        if (!cfg.apiKey) throw new Error('尚未配置 API Key，请点击右上角「接口配置」填入或启动本地网关');
        res = await fetch(cfg.baseUrl + '/chat/completions', {
          method:'POST',
          headers:{ 'content-type':'application/json', 'authorization':'Bearer ' + cfg.apiKey },
          body: JSON.stringify({ model: cfg.model, messages, stream: true, temperature: 0.55 })
        });
      }
      if (!res.ok) throw new Error('模型接口返回 HTTP ' + res.status);

      const reader = res.body.getReader();
      const dec = new TextDecoder('utf-8');
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const ln of lines) {
          const t = ln.trim();
          if (!t.startsWith('data:')) continue;
          const payload = t.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const j = JSON.parse(payload);
            const delta = j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content ?? '';
            if (delta) {
              fullText += delta;
              if (out) out.innerHTML = this.mdToHtml(fullText) + '<span style="display:inline-block;width:7px;height:14px;background:var(--accent);margin-left:3px;vertical-align:middle"></span>';
            }
          } catch(e){}
        }
      }
      if (!fullText) throw new Error('未收到有效流式内容');
      if (out) out.innerHTML = this.mdToHtml(fullText);

      const hist = Store.get('ai_chat_history_v9', []);
      hist.unshift({ q, a: fullText, t: Util.today() });
      Store.set('ai_chat_history_v9', hist.slice(0, 6), true);
      this.renderHistoryPills();
    } catch(err){
      if (out) out.innerHTML = `<div style="color:var(--danger);font-weight:700">⚠️ 请求受阻：${Util.esc(err.message)}</div><div class="hint" style="margin-top:6px">提示：您也可以点击上方「复制上下文摘要」直接粘贴至外部对话窗口。</div>`;
    } finally {
      this._busy = false;
      if (btn) { btn.disabled = false; btn.textContent = '🚀 流式发送'; }
    }
  },
  render(){
    this.updateBadge();
    this.renderHistoryPills();
    this.onDataSourceChange();
  }
};

/* ============================================================
   13. 本周五维全景自动复盘 (Recap: 计划/睡眠/运动/财务/盘面 + 高清海报)
   ============================================================ */
const Recap = {
  weekRange(){
    const end = new Date();
    const start = new Date(Date.now() - 6 * 864e5);
    return { start: Util.dateOf(start), end: Util.dateOf(end) };
  },
  collectMetrics(){
    const { start, end } = this.weekRange();
    // 1. 计划行动
    const shorts = Store.list('short_plans');
    const doneShorts = shorts.filter(x => x.done);
    const planRate = shorts.length ? Math.round(doneShorts.length / shorts.length * 100) : 0;

    // 2. 睡眠与步数（近7日真实手环数据）
    const hd = Health.getData();
    const last7 = (hd?.recent_30_days || []).slice(-7);
    const validSlp = last7.filter(d => (d.sleep_minutes || 0) > 60);
    const avgSlpMin = validSlp.length ? Math.round(validSlp.reduce((s, x) => s + x.sleep_minutes, 0) / validSlp.length) : 0;
    const avgSlpScore = validSlp.length ? Math.round(validSlp.reduce((s, x) => s + (x.sleep_score || 80), 0) / validSlp.length) : 0;
    const deepOkDays = validSlp.filter(d => (d.deep_sleep_min || 0) >= 90).length;

    // 3. 运动步数
    const avgSteps = last7.length ? Math.round(last7.reduce((s, x) => s + (x.steps || 0), 0) / last7.length) : 0;
    const stepOkDays = last7.filter(d => (d.steps || 0) >= 8000).length;

    // 4. 财务记录（区分收入红 / 支出绿）
    const ym = end.slice(0, 7);
    const mList = Store.list('money').filter(x => (x.date || '').startsWith(ym));
    const mOut = mList.filter(x => !Money.isIncomeCat(x.cat)).reduce((s, x) => s + (Number(x.amt) || 0), 0);
    const mIn  = mList.filter(x => Money.isIncomeCat(x.cat)).reduce((s, x) => s + (Number(x.amt) || 0), 0);

    // 5. 盘面纪律
    const mLogs = Store.list('market_logs').filter(x => (x.date || '') >= start);
    const rulesToday = Object.values(Store.getDaily('mkt_rules_done', {})).filter(Boolean).length;

    return { start, end, shorts, doneShorts, planRate, avgSlpMin, avgSlpScore, deepOkDays, validSlpCnt: validSlp.length, avgSteps, stepOkDays, mCnt: mList.length, mSum: mOut, mIn, logCnt: mLogs.length, rulesToday };
  },
  updateDeskBadge(){
    const el = document.getElementById('deskRecapQuickBadge');
    if (!el) return;
    const m = this.collectMetrics();
    el.textContent = `计划 ${m.planRate}% · 均睡 ${Util.fmtMin(m.avgSlpMin)} · 日均 ${m.avgSteps}步`;
  },
  saveNote(val){
    const { end } = this.weekRange();
    Store.set('recap_note:' + end.slice(0, 7), val, false);
  },
  askAiWeekly(){
    const m = this.collectMetrics();
    const prompt = `请为我生成一份【本周五维个人成长与健康财务复盘周报】（${m.start} ~ ${m.end}）：\n1. 目标推进：短期行动完成率 ${m.planRate}%（已完成 ${m.doneShorts.length}/${m.shorts.length} 项）；\n2. 睡眠恢复：近7日平均实睡 ${Util.fmtMinCn(m.avgSlpMin)}，均分 ${m.avgSlpScore} 分，深睡达标 ${m.deepOkDays}/${m.validSlpCnt} 晚；\n3. 运动活力：日均 ${m.avgSteps} 步（≥8k步达标 ${m.stepOkDays} 天）；\n4. 投资与财务：本月随手记 ${m.mCnt} 笔共 ¥${m.mSum.toFixed(0)}，本周盘面笔记 ${m.logCnt} 篇。\n请给出本周亮点肯定、核心短板诊断，以及下周最值得聚焦的 3 条微习惯改进建议。`;
    Assistant.quickAsk('all', prompt);
  },
  render(){
    const m = this.collectMetrics();
    const sub = document.getElementById('recapPeriodSub');
    if (sub) sub.textContent = `统计周期：${m.start} ~ ${m.end} · 自动联动计划、小米手环、账本与盘面纪律`;

    const grid = document.getElementById('recapKpiGrid');
    if (grid) {
      grid.innerHTML = `
        <div class="q-box"><div class="q-head"><span>🎯 行动达成率</span><span>${m.doneShorts.length}/${m.shorts.length}项</span></div><div class="q-val"><span>${m.planRate}%</span><span class="tag ${m.planRate>=60?'ok':'warn'}">${m.planRate>=60?'稳健推进':'待提速'}</span></div></div>
        <div class="q-box"><div class="q-head"><span>🌙 近7日均睡</span><span>均分 ${m.avgSlpScore}</span></div><div class="q-val"><span>${Util.fmtMin(m.avgSlpMin)}</span><span class="tag ${m.deepOkDays>=4?'ok':'warn'}">深睡达标${m.deepOkDays}晚</span></div></div>
        <div class="q-box"><div class="q-head"><span>🚶 日均步数</span><span>达标 ${m.stepOkDays}天</span></div><div class="q-val"><span>${m.avgSteps.toLocaleString()}</span><span class="tag ok">活力指标</span></div></div>
        <div class="q-box"><div class="q-head"><span>💰 本月随手记</span><span>${m.mCnt} 笔</span></div><div class="q-val"><span class="amt-out">-¥${m.mSum.toFixed(0)}</span><span class="tag out-tag">日常支出</span></div></div>
        <div class="q-box"><div class="q-head"><span>📈 盘面复盘</span><span>今日纪律 ${m.rulesToday}/4</span></div><div class="q-val"><span>${m.logCnt} 篇</span><span class="tag ok">知行合一</span></div></div>
      `;
    }

    const dBox = document.getElementById('recapDoneList');
    if (dBox) {
      const items = [
        ...m.doneShorts.map(x => ({ tag:'✅ 行动闭环', txt: x.text })),
        ...Store.list('market_logs').slice(-3).map(x => ({ tag:'📈 盘面复盘', txt: `${x.date} · ${x.theme} (${x.mood})` })),
        ...Store.list('ideas').slice(-3).map(x => ({ tag:'💡 灵感沉淀', txt: x.text }))
      ];
      dBox.innerHTML = items.length ? items.map(it => `
        <div class="item"><span class="tag ok">${it.tag}</span><span class="grow">${Util.esc(it.txt)}</span></div>
      `).join('') : '<div class="empty">勾选一条今日待办或写下一条盘面复盘，这里会自动点亮高光轨迹</div>';
    }

    const noteEl = document.getElementById('recapWeeklyNote');
    if (noteEl) noteEl.value = Store.get('recap_note:' + m.end.slice(0, 7), '');

    if (typeof Heatmap !== 'undefined') {
      Heatmap.renderFull();
    }
  },
  makeCard(){
    const m = this.collectMetrics();
    const note = (document.getElementById('recapWeeklyNote')?.value || '').trim() || '日拱一卒无有尽，功不唐捐终入海。保持睡眠节律与仓位纪律，稳步向前。';
    const cv = document.createElement('canvas');
    cv.width = 1080; cv.height = 680;
    const ctx = cv.getContext('2d');

    const g = ctx.createLinearGradient(0, 0, 1080, 680);
    g.addColorStop(0, '#0F172A'); g.addColorStop(1, '#1E293B');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 680);

    ctx.strokeStyle = 'rgba(212,175,55,0.35)'; ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 1008, 608);

    ctx.fillStyle = '#E5C158'; ctx.font = 'bold 34px "Microsoft YaHei", sans-serif';
    ctx.fillText('🌿 太初的工作台 · 五维全景周报', 76, 105);
    ctx.fillStyle = '#94A3B8'; ctx.font = '20px "JetBrains Mono", monospace';
    ctx.fillText(`${m.start}  ➔  ${m.end}   |   本地私有部署 · Taichu OS`, 76, 145);

    const cards = [
      ['行动达成率', `${m.planRate}%`, `已完成 ${m.doneShorts.length}/${m.shorts.length} 项`],
      ['7日平均睡眠', Util.fmtMin(m.avgSlpMin), `均分 ${m.avgSlpScore} · 深睡达标 ${m.deepOkDays}晚`],
      ['7日日均步数', `${m.avgSteps} 步`, `≥8k步达标 ${m.stepOkDays} 天`],
      ['盘面与记账', `${m.logCnt} 篇复盘`, `本月随手记 ${m.mCnt} 笔`]
    ];
    cards.forEach((c, i) => {
      const x = 76 + i * 238, y = 185, w = 220, h = 155;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
      ctx.fillStyle = '#94A3B8'; ctx.font = '18px "Microsoft YaHei", sans-serif';
      ctx.fillText(c[0], x + 20, y + 40);
      ctx.fillStyle = '#F8FAFC'; ctx.font = 'bold 34px "JetBrains Mono", "Microsoft YaHei", sans-serif';
      ctx.fillText(c[1], x + 20, y + 92);
      ctx.fillStyle = '#38BDF8'; ctx.font = '15px "Microsoft YaHei", sans-serif';
      ctx.fillText(c[2], x + 20, y + 128);
    });

    ctx.fillStyle = '#E2E8F0'; ctx.font = 'bold 22px "Microsoft YaHei", sans-serif';
    ctx.fillText('✍️ 本周复盘沉淀与寄语：', 76, 405);
    ctx.fillStyle = '#CBD5E1'; ctx.font = '20px "Microsoft YaHei", sans-serif';
    const lines = note.match(/.{1,42}/g) || [note];
    lines.slice(0, 4).forEach((ln, idx) => ctx.fillText(ln, 76, 448 + idx * 34));

    ctx.fillStyle = '#64748B'; ctx.font = '16px "Microsoft YaHei", sans-serif';
    ctx.fillText('Generated Locally by Taichu Workspace v9.0 · 100% Privacy-First Architecture', 76, 610);

    const a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = `太初五维复盘卡-${m.end}.png`;
    a.click();
    UI.toast('🖼️ 已生成高清五维复盘海报并触发下载');
  }
};

/* ============================================================
   14. 系统设置 (Settings) & 全局应用总控 (App)
   ============================================================ */
const Settings = {
  refreshBackupInfo(){
    const el = document.getElementById('backupInfo');
    if (!el) return;
    const t = Store.get('_lastBackup', 0);
    el.textContent = t ? ('上次导出备份：' + new Date(t).toLocaleString('zh-CN')) : '建议每月导出一次 JSON 本地归档快照';
  },
  render(){
    const on = Sync.on();
    const sOff = document.getElementById('syncOff');
    const sOn = document.getElementById('syncOn');
    if (sOff) sOff.style.display = on ? 'none' : '';
    if (sOn) sOn.style.display = on ? '' : 'none';
    if (on) {
      document.getElementById('syncWho').textContent = '标识：' + Sync.cfg().user;
      const at = Store.get('_syncAt', 0);
      document.getElementById('syncTime').textContent = at ? new Date(at).toLocaleTimeString('zh-CN') : '';
    }
    this.refreshBackupInfo();
    const aiCfg = Assistant.getCfg();
    const fEl = document.getElementById('cfg_fitnessUrl');
    const bEl = document.getElementById('cfg_aiBaseUrl');
    const mEl = document.getElementById('cfg_aiModel');
    const kEl = document.getElementById('key_aiApiKey');
    if (fEl) fEl.value = Fitness.getUrl();
    if (bEl) bEl.value = aiCfg.baseUrl;
    if (mEl) mEl.value = aiCfg.model;
    if (kEl) kEl.value = Store.getSecret('aiApiKey') || '';
  },
  enableSync(){
    Sync.enable(document.getElementById('syncUser')?.value, document.getElementById('syncPass')?.value);
  },
  changePass(){
    UI.modal(`
      <h3 style="margin-bottom:8px">🔑 修改多端同步口令</h3>
      <input type="password" id="modalNewPass" placeholder="输入至少 8 位新口令" style="margin-bottom:12px">
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button class="btn ghost sm" onclick="UI.closeModal()">取消</button>
        <button class="btn sm" onclick="const v=document.getElementById('modalNewPass').value;UI.closeModal();Sync.changePass(v)">确认修改</button>
      </div>
    `, 400);
  },
  saveKeys(){
    const f = (document.getElementById('cfg_fitnessUrl')?.value || '').trim();
    const b = (document.getElementById('cfg_aiBaseUrl')?.value || '').trim();
    const m = (document.getElementById('cfg_aiModel')?.value || '').trim();
    const k = (document.getElementById('key_aiApiKey')?.value || '').trim();
    if (f) Store.set('cfg_fitnessUrl', f, true);
    if (b) Store.set('cfg_aiBaseUrl', b, true);
    if (m) Store.set('cfg_aiModel', m, true);
    if (k) Store.setSecret('aiApiKey', k);
    Assistant.updateBadge();
    UI.toast('✅ 外链与 AI 参数已保存');
  }
};

const App = {
  currentPage: 'desk',
  navGroups: [
    { group:'核心日常', items:[
      { id:'desk', icon:'🖥️', label:'桌面总览' },
      { id:'plan', icon:'🎯', label:'计划灯塔' },
      { id:'health', icon:'🫀', label:'健康睡眠' },
      { id:'fitness_ext', icon:'💪', label:'健身训练 ↗', external:true }
    ]},
    { group:'财富账本', items:[
      { id:'market', icon:'💎', label:'实盘理财' },
      { id:'money', icon:'💰', label:'消费账本' }
    ]},
    { group:'智库前沿', items:[
      { id:'assistant', icon:'✨', label:'AI 参谋' },
      { id:'ai', icon:'🤖', label:'科技雷达' },
      { id:'idea', icon:'💡', label:'灵感闪念' }
    ]},
    { group:'档案复盘', items:[
      { id:'duzi', icon:'📜', label:'独自档案' },
      { id:'recap', icon:'📊', label:'五维复盘' },
      { id:'settings', icon:'⚙️', label:'设置备份' }
    ]}
  ],

  renderSidebar(){
    const nav = document.getElementById('navContainer');
    if (!nav) return;
    nav.innerHTML = this.navGroups.map(g => `
      <div class="nav-group-label">${g.group}</div>
      ${g.items.map(it => it.external
        ? `<button type="button" title="${it.tip || it.label}" onclick="Fitness.openExternal()"><span class="ico">${it.icon}</span><span class="nav-txt">${it.label}</span></button>`
        : `<button type="button" data-page="${it.id}" class="${this.currentPage === it.id ? 'active' : ''}" title="${it.tip || it.label}" onclick="App.go('${it.id}')"><span class="ico">${it.icon}</span><span class="nav-txt">${it.label}</span></button>`
      ).join('')}
    `).join('');

    const collapsed = !!Store.get('sidebar_collapsed', false);
    document.getElementById('sidebar')?.classList.toggle('collapsed', collapsed);
  },

  toggleSidebar(){
    const sb = document.getElementById('sidebar');
    if (!sb) return;
    const next = !sb.classList.contains('collapsed');
    sb.classList.toggle('collapsed', next);
    Store.set('sidebar_collapsed', next, true);
    if (this.currentPage === 'health') setTimeout(() => Health.render(), 220);
  },

  go(pageId){
    if (!document.getElementById('page-' + pageId)) pageId = 'desk';
    this.currentPage = pageId;
    document.querySelectorAll('.page').forEach(p => {
      const hit = p.id === 'page-' + pageId;
      p.classList.toggle('active', hit);
      p.classList.toggle('on', hit);
    });
    document.querySelectorAll('#navContainer button[data-page]').forEach(b => {
      const hit = b.dataset.page === pageId;
      b.classList.toggle('active', hit);
      b.classList.toggle('on', hit);
    });
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'instant' });
    this.renderCurrent();
  },

  renderCurrent(){
    const map = {
      desk: () => { Desk.render(); Recap.updateDeskBadge(); },
      plan: () => Plan.render(),
      health: () => Health.render(),
      market: () => Market.render(),
      money: () => Money.render(),
      assistant: () => Assistant.render(),
      ai: () => AiRadar.render(),
      idea: () => Idea.render(),
      duzi: () => Duzi.render(),
      recap: () => Recap.render(),
      settings: () => Settings.render()
    };
    if (map[this.currentPage]) map[this.currentPage]();
  },

  refresh(){
    this.renderCurrent();
    Recap.updateDeskBadge();
  },

  bindShortcuts(){
    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        CmdPalette.open();
      } else if (e.key === 'Escape') {
        UI.closeModal();
      } else if (e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        this.toggleSidebar();
      } else if (e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const order = ['desk','plan','health','market','money','assistant','ai','duzi','recap'];
        const target = order[parseInt(e.key, 10) - 1];
        if (target) this.go(target);
      }
    });
    window.addEventListener('resize', () => {
      if (this.currentPage === 'health') {
        clearTimeout(this._rz);
        this._rz = setTimeout(() => Health.render(), 180);
      } else if (this.currentPage === 'market' && typeof NetWorth !== 'undefined') {
        clearTimeout(this._rz);
        this._rz = setTimeout(() => NetWorth.render(Market._lastBrokerAssets || 25000), 180);
      }
    });
  },

  async init(){
    Store.migrate();
    Store.dedupLocalPlans();
    Theme.init();
    this.renderSidebar();
    this.bindShortcuts();

    // 1. 第一阶段：0毫秒纯本地离线快照瞬时渲染（不盲塞种子，防止覆盖网关真实计划）
    Desk.render();
    Recap.updateDeskBadge();
    Assistant.updateBadge();

    // 2. 第二阶段：先探测网关并拉取合并存储；仅当网关与本地均无任何计划时才播种初始示例
    Api.ping().then(async online => {
      Assistant.updateBadge();
      if (online) {
        await FeishuSync.pullInitial();
        Store.dedupLocalPlans();
        Plan.seed();
        Desk.render();
        Health.fetch(false).then(() => {
          Health.renderDeskCard();
          if (this.currentPage === 'health') Health.render();
        });
      } else {
        Plan.seed();
        Desk.render();
      }
    });
    Sync.init();
    Market.fetchLive(false);
    AiRadar.fetchLiveAi(false);

    // 交易与办公时段每 60 秒自动静默刷新一次行情与网关状态
    setInterval(() => {
      if (!document.hidden) {
        Market.fetchLive(false);
        Api.ping();
      }
    }, 60000);
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());

// 挂载核心命名空间至 window，方便控制台诊断与子页面 postMessage 互操作
Object.assign(window, { Store, Util, Api, Privacy, UI, CmdPalette, Theme, Desk, Plan, Health, Market, PriceAlert, NetWorth, Money, AiRadar, Idea, Duzi, Heatmap, Assistant, Recap, Settings, App });

