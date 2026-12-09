# CHANGELOG

## [v9.3.0] - 2026-12-09 — Open-Source Public Release
- **Modular Local-First Architecture**: Separated `index.html`, `assets/css/dashboard.css`, and 4 domain-focused vanilla JS modules (`01-core-store.js` ~ `04-duzi-ai-recap-app.js`) with 100% `file://` double-click offline compatibility and synthetic demo datasets.
- **Responsive & Mobile Dock**: Narrow split-screen icon rail (`≤860px`), native-like mobile bottom navigation dock (`≤640px`), and four built-in themes.
- **Wealth, Risk & Portfolio Sync**: Unified ATR/manual price bands, Ghostfolio net-worth curve, built-in sanitized 4-channel holdings sync (`server/invest_sync/` & `server/sync_invest.py`), and cross-compatibility with [Tichu99/Taichu-Invest-Sys](https://github.com/Tichu99/Taichu-Invest-Sys).
- **Data Pipelines & Privacy Masking**: Configurable local pipelines (`server/extract_duzi.py`, `server/extract_health.py`, `server/sync_all_health.py`, `server/bills_service.py`, `0.资料/3.财务理财/个人消费账本/importer/import_bills.py`) with `<...>` placeholder templates, environment-variable overrides, and global hover-peek privacy masking (`data-privacy`).
- **52-Week Heatmap, Vector Map & Zero-Dependency Gateway**: Full-year habit/health heatmap, Albers-projection China vector map with cursor-centered zoom, and native Node.js gateway supporting LAN sync, four-source tech radar, and SSE streaming LLM proxy.
