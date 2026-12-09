# 🌿 太初的工作台 (Taichu Personal OS)

> **零第三方前端框架依赖 · 离线 `file://` 与本地网关双轨秒开 · 默认防窥安全优先的个人数字主控舱**

![License](https://img.shields.io/badge/license-MIT-10B981)
![Zero Framework](https://img.shields.io/badge/Frontend-Vanilla%20ES6%20%2B%20SVG-2563EB)
![Offline First](https://img.shields.io/badge/Architecture-Local--First%20Dual--Track-D97706)

**Taichu Personal OS（太初的工作台）** 是一套面向工程师与长期主义者的**本地优先（Local-First）个人全景数字工作台**。无需安装任何繁重的 npm 前端构建链，**直接双击 `index.html` 即可 0 毫秒离线运行全部核心图表**；配合轻量级零依赖原生 Node.js 网关（`:3210`），更可解锁局域网多端同步、SSE 流式 AI 参谋、四源实时科技雷达与本地数据落盘。

> 💡 **隐私说明**：本仓库内所有薪资、账单、持仓与健康睡眠数据均为 **100% 随机生成的虚拟演示数据（Synthetic Demo Data）**，开箱即可直观预览完整交互效果。

---

## ✨ 核心特性一览

### 1. 🖥️ 晨间黄金 3 秒 Bento 桌面总览
- **🌙 睡眠分期圆环与训练绿灯研判**：自动解析深睡、浅睡、REM 快速眼动与静息心率，给出当日力量训练恢复建议；
- **⛅ 多城实时气象与三维穿衣矩阵**：免 Key 直连 Open-Meteo 气象源，自动生成「上装 / 下装 / 训练通勤」穿衣指南；
- **🎯 长短期计划灯塔 + ⚡ 随手记/灵感双栏快录**：支持把突发闪念一键转化为短期行动待办（`🎯 转为待办`）。

### 2. 💎 跨资产实盘看板、单真源 ATR 风控与 Ghostfolio 净值曲线
- **毫秒级实时行情**：通过原生 `<script>` 免跨域直连公开财经行情接口，A 股/ETF/纳指与金银铜油在 `file://` 纯离线双击模式下同样实时跳动；
- **区间游标尺关键价位预警灯**：融合动态 ATR 止损防线与阻力位，支持手动设定上下轨预警线；
- **Ghostfolio 个人总净值复利曲线**：自动核算流动总净值、近 12 月储蓄率与安全垫自由跑道（FIRE 月数）；
- **全站「收入红 / 支出绿」统一视觉语义 + `🙈` 一键金额防窥遮罩**（悬停单个数字可临时透视）。

### 3. 📊 52 周 GitHub 自律绿格子热力图 & 矢量足迹地图
- **GitHub Contribution Graph**：自动聚合睡眠达标、运动步数与待办复盘，支持「综合 / 睡眠 / 运动 / 行动」四图层切换与一键导出高清圆角周报海报；
- **无级光标中心缩放中国地图**：基于阿尔伯斯投影纯手写 SVG 矢量边界，支持 `0.6x ~ 16x` 无损缩放、拖拽平移与四套东方/极简美学主题（🌌 曜石黑金 / 🌿 汝窑草木 / ☁️ 晴空冰晶 / 🍂 京都金缮）。

### 4. 🤖 四源去噪科技雷达 & ✨ 原生 SSE 流式 AI 参谋
- 并发聚合 **IT之家 RSS + 产业科技快讯 + GitHub 近期飙升 AI 仓库 + Hacker News 极客热帖**，自动剔除股市涨跌水贴并支持英文开源项目一键中文白话导读；
- 内置 OpenAI / 智谱兼容的原生 **SSE 流式打字机参谋**，支持一键注入当前页面的健康、计划、持仓或账本摘要进行交叉诊断。

---

## 🚀 30 秒极速上手

### 方式一：纯静态零安装体验（推荐先试这个）
克隆或下载本仓库后，直接用浏览器双击打开根目录下的 **`index.html`**，或直接部署至 **GitHub Pages**，无需任何后端即可体验完整界面、实时行情、实时气象与四套主题切换。

### 方式二：启动本地智能网关（解锁多端同步 + AI 流式代理 + 四源新闻汉化）
确保本机已安装 Node.js（≥ 18，**零 `npm install` 第三方依赖**）：

```bash
# 启动本地网关（默认监听 http://localhost:3210）
node server/feishu_sync_server.js
```
Windows 用户也可以直接双击 `start_dashboard.bat` 一键后台静默拉起并打开浏览器。

如需配置个人大模型 API Key、局域网访问口令或接入你自己的数据源：
1. 将 `server/config.example.json` 复制为 `server/config.json`（已被 `.gitignore` 严格忽略，绝不上传），填入大模型 API Key 或局域网口令；
2. 若希望纯双击 `index.html` 时也自动读取默认模型配置，可将 `0.资料/local_ai_secret.example.js` 复制为 `0.资料/local_ai_secret.js`（已被 `.gitignore` 严格忽略）；
3. 接入个人真实数据源（所有占位符均支持环境变量或本地忽略配置文件，默认保留 Demo 数据）：
   - **微信 / 支付宝账单**：将 `0.资料/3.财务理财/个人消费账本/importer/config.example.json` 复制为 `config.json`，填入导出账单路径后运行 `python 0.资料/3.财务理财/个人消费账本/importer/import_bills.py` 生成本地 `bills.db`；
   - **小米运动健康**：设置环境变量 `MI_FITNESS_DB_PATH`（指向本地 `mi_fitness.db`）和可选的 `MI_FITNESS_MCP_SRC`，运行 `python server/sync_all_health.py` 或 `python server/extract_health.py`；
   - **个人档案 Excel**：设置环境变量 `PERSONAL_ARCHIVE_XLSX`（或放置 `0.资料/1.独自档案/personal_archive.xlsx`）与可选的 `0.资料/1.独自档案/duzi_static.local.json`，运行 `python server/extract_duzi.py`；
   - **同花顺 / 券商持仓自动同步（内置精简版 `server/invest_sync/`）**：
     - 若需启用同花顺官方投资账本 OAuth MCP 或浏览器扫码抓 Cookie，先安装可选依赖 `pip install -r server/invest_sync/requirements.txt`；
     - 运行 `python server/sync_invest.py login-mcp`（或 `login-ths`）授权一次，或把券商导表放到 `server/invest_sync/imports/`、复制 `server/invest_sync/持仓数据.example.md` 为 `持仓数据.md`；
     - 运行 `python server/sync_invest.py sync`（或调用网关 `POST /api/invest/sync`）即可刷新 `0.资料/3.财务理财/invest_sync.{json,js}`。若需完整回测、信号扫描与邮件研报能力，可搭配独立投研系统仓库 **`Taichu-Invest-Sys`**。

---

## 🗂️ 模块化目录结构

```text
Taichu-Personal-OS/
├── index.html                      # 纯净语义化 HTML 骨架与矢量中国地图
├── start_dashboard.bat             # Windows 一键检测并静默启动网关脚本
├── assets/
│   ├── css/dashboard.css           # 四套主题 Design Token、Bento 栅格与移动端底部导航坞
│   └── js/
│       ├── 01-core-store.js        # 本地优先存储、跨源去重合并、防窥遮罩与 Ctrl+K 命令面板
│       ├── 02-desk-plan-health.js  # 首屏总览、长短期计划灯塔、睡眠分期与 1:1 贝塞尔曲线
│       ├── 03-market-wealth.js     # 跨资产行情、ATR公差预警、Ghostfolio净值曲线与消费账本
│       └── 04-duzi-ai-recap-app.js # 科技雷达、灵感闪念、全景档案地图、52周热力图与流式AI参谋
├── 0.资料/                         # 内置开箱即用的 100% 虚拟演示数据集与账单导入器模板
│   ├── local_ai_secret.example.js  # 本地 AI 默认配置模板（复制到 local_ai_secret.js 即可生效）
│   └── 3.财务理财/个人消费账本/
│       └── importer/               # 微信 xlsx + 支付宝 csv 清洗导入 SQLite 脚本与 config.example.json
├── edge-functions/
│   └── api/sync.js                 # EdgeOne Pages Blob 边缘函数多端同步适配器
└── server/
    ├── feishu_sync_server.js       # 零外部依赖原生 Node.js 本地同步与 AI/资讯代理网关
    ├── sync_invest.py              # 同花顺官方 MCP / Cookie / 券商导表 / 持仓Markdown 四通道同步入口
    ├── invest_sync/                # 脱敏独立的持仓捕获模块 (tzzb_mcp_client.py + ths_sync.py + taichu_bridge.py)
    ├── bills_service.py            # SQLite 消费账本聚合与商户红黑评价服务（兼容 Demo JSON 回退）
    ├── extract_duzi.py             # 个人档案 Excel 解析与离线快照生成引擎
    ├── extract_health.py           # 小米健康 SQLite 提取与睡眠/心率/步数聚合引擎
    ├── sync_all_health.py          # 云端同步 + 本地健康快照端到端流水线
    ├── sync_health.bat             # Windows 一键刷新手环数据脚本
    ├── cloud_session_proxy.example.js # 可选：私有云端站点同源会话反代模板
    ├── config.example.json         # 网关口令与大模型配置示例模板
    └── start_silently.vbs          # 纯 ASCII 免乱码 Windows 后台静默启动器
```

---

## ⌨️ 全局快捷键
- `Ctrl + K`：唤起全局快捷命令面板（秒跳任意模块、切换主题、开关防窥、导出 JSON 备份）
- `Alt + B`：折叠 / 展开左侧导航栏
- `Alt + 1 ~ 9`：一键切换核心功能模块

## 📄 开源协议
本项目基于 [MIT License](./LICENSE) 开源。
