# -*- coding: utf-8 -*-
"""Bridge exporter writing synced holdings into Taichu Personal OS (0.资料/3.财务理财/invest_sync.{json,js})."""

from __future__ import annotations

import json
from typing import Any

from .env_boot import TAICHU_FINANCE_DIR, ensure_dirs
from .storage import now_cn_str

BRIDGE_JS = TAICHU_FINANCE_DIR / "invest_sync.js"
BRIDGE_JSON = TAICHU_FINANCE_DIR / "invest_sync.json"


def _to_secid(symbol: str, market: str) -> str:
    s = str(symbol).strip().upper()
    if market == "CN":
        return f"1.{s}" if s.startswith(("5", "6", "9", "11")) else f"0.{s}"
    return s


def _market_cn_label(symbol: str, market: str) -> str:
    if market == "CN":
        return "沪" if str(symbol).startswith(("5", "6", "9", "11")) else "深"
    return market


def export_to_taichu(holdings: dict[str, Any] | None = None) -> dict[str, Any]:
    """Export unified holdings snapshot to 0.资料/3.财务理财/invest_sync.{json,js}."""
    ensure_dirs()
    existing: dict[str, Any] = {}
    if BRIDGE_JSON.exists():
        try:
            existing = json.loads(BRIDGE_JSON.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    if holdings:
        rows = []
        for p in holdings.get("positions") or []:
            sym = str(p.get("symbol") or "").strip()
            mkt = str(p.get("market") or "CN")
            if not sym:
                continue
            rows.append(
                {
                    "code": sym,
                    "secid": _to_secid(sym, mkt),
                    "name": p.get("name") or sym,
                    "market": _market_cn_label(sym, mkt),
                    "asset_type": p.get("asset_type", "stock"),
                    "shares": float(p.get("shares") or 0),
                    "cost": float(p.get("cost") or 0),
                    "price": p.get("price"),
                    "market_value": p.get("market_value"),
                    "pnl": p.get("pnl"),
                    "pnl_pct": p.get("pnl_pct"),
                    "day_pct": p.get("day_pct"),
                    "weight_pct": p.get("weight_pct"),
                    "stock_weight_pct": p.get("stock_weight_pct"),
                }
            )
        existing["holdings"] = rows
        existing["cash"] = round(float(holdings.get("cash") or 0.0), 2)
        existing["total_asset"] = round(float(holdings.get("total_asset") or 0.0), 2)
        existing["market_value"] = round(float(holdings.get("market_value") or 0.0), 2)
        existing["source"] = holdings.get("source", "")
        existing["sync_status"] = holdings.get("ths_sync_status", "")
        existing["sync_note"] = holdings.get("ths_sync_note", "")
        existing["holdings_updated_at"] = holdings.get("sync_time") or now_cn_str()

    existing["bridge_updated_at"] = now_cn_str()
    json_str = json.dumps(existing, ensure_ascii=False, indent=2)
    BRIDGE_JSON.write_text(json_str, encoding="utf-8")
    BRIDGE_JS.write_text(f"window.TAICHU_INVEST_BRIDGE = {json_str};\n", encoding="utf-8")
    return {"ok": True, "js_path": str(BRIDGE_JS), "json_path": str(BRIDGE_JSON)}
