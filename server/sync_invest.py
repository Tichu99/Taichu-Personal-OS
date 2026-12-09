# -*- coding: utf-8 -*-
"""
太初的工作台 · 投资账本与同花顺四通道持仓同步入口 (sync_invest.py)

用法：
  python server/sync_invest.py sync       # 依次尝试：官方 TZZB MCP -> 同花顺 Cookie -> imports/ 导表 -> 持仓数据.md 兜底
  python server/sync_invest.py login-mcp  # 启动浏览器完成同花顺官方投资账本 MCP OAuth 2.1 授权（仅需一次）
  python server/sync_invest.py login-ths  # 启动浏览器扫码获取同花顺投资账本网页端 Cookie
  python server/sync_invest.py status     # 检查当前已配置的同步通道与快照状态
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from invest_sync.env_boot import HOLDINGS_MD, IMPORTS_DIR, THS_STATE_JSON, TZZB_OAUTH_JSON  # noqa: E402
from invest_sync.taichu_bridge import BRIDGE_JSON  # noqa: E402
from invest_sync.ths_sync import login_ths_interactive, sync_all_holdings  # noqa: E402
from invest_sync.tzzb_mcp_client import authorize_tzzb_mcp  # noqa: E402


def cmd_status() -> int:
    info = {
        "ok": True,
        "tzzb_mcp_oauth_configured": TZZB_OAUTH_JSON.exists(),
        "ths_cookie_configured": THS_STATE_JSON.exists(),
        "imports_files_waiting": len([p for p in IMPORTS_DIR.iterdir() if p.is_file()]) if IMPORTS_DIR.exists() else 0,
        "holdings_md_exists": HOLDINGS_MD.exists(),
        "bridge_json_exists": BRIDGE_JSON.exists(),
    }
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


def main() -> int:
    action = sys.argv[1].strip().lower() if len(sys.argv) > 1 else "sync"
    if action == "status":
        return cmd_status()
    if action == "login-mcp":
        res = authorize_tzzb_mcp()
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res.get("ok") else 1
    if action == "login-ths":
        res = login_ths_interactive()
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res.get("ok") else 1
    if action == "sync":
        res = sync_all_holdings()
        print(json.dumps({
            "ok": bool(res.get("ok")),
            "source": res.get("source"),
            "reason": res.get("reason"),
            "preserved_demo": res.get("preserved_demo", False),
            "positions_count": len(res.get("positions") or []),
            "watchlist_synced_count": res.get("watchlist_synced_count", 0),
        }, ensure_ascii=False, indent=2))
        return 0
    print(f"未知子命令: {action}（支持: sync / login-mcp / login-ths / status）", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
