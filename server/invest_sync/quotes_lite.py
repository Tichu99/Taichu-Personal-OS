# -*- coding: utf-8 -*-
"""Zero-dependency symbol classifier and Tencent realtime/K-line quote helper."""

from __future__ import annotations

import json
import re
import time
import urllib.request
from typing import Any

from .storage import Storage

HEADERS_DEFAULT = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    "Referer": "https://gu.qq.com/",
}


def _safe_float(v: Any, default: float | None = None) -> float | None:
    try:
        if v is None or v == "" or v == "-" or v == "--":
            return default
        x = float(v)
        return default if (x != x) else x
    except (TypeError, ValueError):
        return default


def http_get_bytes(url: str, retry: int = 2, timeout: int = 10) -> bytes | None:
    for i in range(retry):
        try:
            req = urllib.request.Request(url, headers=HEADERS_DEFAULT)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception:
            if i < retry - 1:
                time.sleep(0.5 + i * 0.5)
    return None


def classify_symbol(raw_symbol: str, market_hint: str | None = None) -> dict[str, str]:
    """Normalize symbol across CN / HK / US into Tencent & standard keys."""
    s = raw_symbol.strip().upper()
    hint = (market_hint or "").strip().upper()

    if s.startswith("SH") and len(s) == 8 and s[2:].isdigit():
        code = s[2:]
        asset_type = "etf" if code.startswith(("51", "56", "58", "50")) else "stock"
        return {"symbol": code, "market": "CN", "asset_type": asset_type, "qt_code": f"sh{code}"}
    if s.startswith("SZ") and len(s) == 8 and s[2:].isdigit():
        code = s[2:]
        asset_type = "etf" if code.startswith(("15", "16", "18")) else "stock"
        return {"symbol": code, "market": "CN", "asset_type": asset_type, "qt_code": f"sz{code}"}
    if s.startswith("BJ") and len(s) == 8 and s[2:].isdigit():
        code = s[2:]
        return {"symbol": code, "market": "CN", "asset_type": "stock", "qt_code": f"bj{code}"}

    if s.endswith(".SS") or s.endswith(".SH"):
        code = s.split(".")[0]
        asset_type = "etf" if code.startswith(("51", "56", "58", "50")) else "stock"
        return {"symbol": code, "market": "CN", "asset_type": asset_type, "qt_code": f"sh{code}"}
    if s.endswith(".SZ"):
        code = s.split(".")[0]
        asset_type = "etf" if code.startswith(("15", "16", "18")) else "stock"
        return {"symbol": code, "market": "CN", "asset_type": asset_type, "qt_code": f"sz{code}"}

    if s.endswith(".HK") or s.startswith("HK"):
        digits = re.sub(r"\D", "", s).zfill(5)[-5:]
        yf_digits = digits[-4:] if digits.startswith("0") else digits
        return {"symbol": f"{yf_digits}.HK", "market": "HK", "asset_type": "stock", "qt_code": f"hk{digits}"}

    if re.fullmatch(r"\d{6}", s):
        if hint in ("沪", "SH") or s.startswith(("5", "6", "9")):
            asset_type = "etf" if s.startswith(("51", "56", "58", "50")) else "stock"
            return {"symbol": s, "market": "CN", "asset_type": asset_type, "qt_code": f"sh{s}"}
        if hint in ("北", "BJ") or s.startswith(("4", "8", "92")):
            return {"symbol": s, "market": "CN", "asset_type": "stock", "qt_code": f"bj{s}"}
        asset_type = "etf" if s.startswith(("15", "16", "18")) else "stock"
        return {"symbol": s, "market": "CN", "asset_type": asset_type, "qt_code": f"sz{s}"}

    us_tk = s[2:] if s.startswith("US") and len(s) > 2 else s
    us_tk = us_tk.split(".")[0]
    return {"symbol": us_tk, "market": "US", "asset_type": "stock", "qt_code": f"us{us_tk}"}


def fetch_realtime_quotes(items: list[dict[str, str]]) -> dict[str, dict[str, Any]]:
    """Fetch realtime quotes via Tencent qt.gtimg.cn (pure stdlib)."""
    if not items:
        return {}
    norm_map: dict[str, dict[str, str]] = {}
    qt_codes: list[str] = []
    for it in items:
        meta = classify_symbol(it["symbol"], it.get("market"))
        qt = meta["qt_code"]
        if qt not in norm_map:
            norm_map[qt] = meta
            qt_codes.append(qt)

    results: dict[str, dict[str, Any]] = {}
    for i in range(0, len(qt_codes), 45):
        chunk = qt_codes[i : i + 45]
        raw = http_get_bytes(f"https://qt.gtimg.cn/q={','.join(chunk)}")
        if not raw:
            continue
        text = raw.decode("gbk", errors="ignore")
        for line in text.strip().split(";"):
            if "=" not in line:
                continue
            lhs, rhs = line.split("=", 1)
            qt_key = lhs.strip().split("_")[-1]
            fields = rhs.strip().strip('"').split("~")
            if len(fields) < 35:
                continue
            meta = norm_map.get(qt_key)
            if not meta:
                continue
            price = _safe_float(fields[3])
            prev_close = _safe_float(fields[4])
            if not price or price <= 0:
                continue
            pct = _safe_float(fields[32])
            if pct is None and prev_close and prev_close > 0:
                pct = round((price - prev_close) / prev_close * 100.0, 2)
            results[f"{meta['market']}:{meta['symbol']}"] = {
                "symbol": meta["symbol"],
                "market": meta["market"],
                "name": fields[1].strip() or meta["symbol"],
                "price": price,
                "prev_close": prev_close,
                "pct": pct,
                "source": "tencent_qt",
            }
    return results


def ensure_recent_cn_bars(symbol: str, storage: Storage | None = None, days: int = 20) -> None:
    """Populate recent CN daily bars into local SQLite via Tencent qfq API when missing."""
    meta = classify_symbol(symbol, "CN")
    if meta["market"] != "CN":
        return
    qt_code = meta["qt_code"]
    urls = [
        f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={qt_code},day,,,{days},qfq",
        f"https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param={qt_code},day,,,{days}",
    ]
    for u in urls:
        raw = http_get_bytes(u, retry=2, timeout=8)
        if not raw:
            continue
        try:
            j = json.loads(raw.decode("utf-8", errors="ignore"))
            node = j["data"][qt_code]
            bars = node.get("qfqday") or node.get("day") or []
            rows = []
            for b in bars:
                if len(b) < 6:
                    continue
                rows.append({
                    "date": str(b[0])[:10],
                    "open": float(b[1]),
                    "close": float(b[2]),
                    "high": float(b[3]),
                    "low": float(b[4]),
                    "volume": float(b[5]),
                    "amount": 0.0,
                })
            if rows:
                (storage or Storage()).upsert_bar_rows(meta["symbol"], meta["market"], rows)
                return
        except Exception:
            continue
