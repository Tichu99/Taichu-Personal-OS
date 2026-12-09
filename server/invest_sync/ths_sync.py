# -*- coding: utf-8 -*-
"""Four-way TongHuaShun & broker holdings / watchlist capture module (sanitized open-source version).

Capture channels (in priority order):
1. Official TongHuaShun Investment Ledger MCP (OAuth 2.1) via `tzzb_mcp_client.py`.
2. Direct 同花顺投资账本 (tzzb.10jqka.com.cn) via verified cookie + Chameleon v-token refresh.
3. Broker export files dropped in `server/invest_sync/imports/` (.csv / .xls / .xlsx / .txt).
4. Local `持仓数据.md` fallback & local client watchlist (`THS_SELFSTOCK_PATH` / `BROKER_ZXG_PATH`).
"""

from __future__ import annotations

import base64
import csv
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .env_boot import (
    BACKUPS_DIR,
    HOLDINGS_JSON,
    HOLDINGS_MD,
    IMPORTS_DIR,
    IMPORTS_PROCESSED_DIR,
    LOCAL_BROKER_ZXG,
    LOCAL_THS_SELFSTOCK,
    THS_STATE_JSON,
    WATCHLIST_THS_JSON,
    ensure_dirs,
)
from .quotes_lite import classify_symbol, fetch_realtime_quotes
from .storage import Storage, now_cn_str

TZ_CN = timezone(timedelta(hours=8))

TZZB_BASE = "https://tzzb.10jqka.com.cn/caishen_httpserver/tzzb/caishen_fund/"
TZZB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"


class VTokenRefresher:
    """Refresh Chameleon v3 `v=` cookie timestamp/counter without touching stored credentials."""

    def __init__(self) -> None:
        self._counters: dict[str, int] = {}

    @staticmethod
    def _checksum(payload: bytearray) -> int:
        val = 0
        for b in payload:
            val = ((val << 5) - val + b) & 0xFFFFFFFF
        return val & 0xFF

    def refresh(self, cookie: str) -> str:
        matches = re.findall(r"(?:^|;\s*)v=([^;]*)", cookie)
        if len(matches) != 1:
            return cookie
        token = matches[0]
        if not re.fullmatch(r"[A-Za-z0-9_-]{60}", token):
            return cookie
        try:
            padded = token + "=" * (-len(token) % 4)
            raw = bytearray(base64.urlsafe_b64decode(padded))
        except Exception:
            return cookie
        if len(raw) != 45 or raw[0] != 3:
            return cookie
        payload = bytearray(43)
        state = raw[1]
        for i in range(43):
            payload[i] = raw[i + 2] ^ (state & 0xFF)
            state = (~(state * 131)) & 0xFFFFFFFF
        if payload[42] != 3 or self._checksum(payload) != raw[1]:
            return cookie

        sec = int(time.time())
        prev_cnt = self._counters.get(token, int.from_bytes(payload[40:42], "big"))
        cnt = (prev_cnt + 1) & 0xFFFF
        self._counters[token] = cnt
        payload[8:12] = sec.to_bytes(4, "big")
        payload[40:42] = cnt.to_bytes(2, "big")

        chk = self._checksum(payload)
        raw[1] = chk
        state = chk
        for i in range(43):
            raw[i + 2] = payload[i] ^ (state & 0xFF)
            state = (~(state * 131)) & 0xFFFFFFFF
        refreshed = base64.urlsafe_b64encode(bytes(raw)).decode("ascii").rstrip("=")
        return re.sub(r"((?:^|;\s*)v=)[^;]*", lambda m: m.group(1) + refreshed, cookie, count=1)


_V_REFRESHER = VTokenRefresher()


def _normalize_cookie(cookie: str) -> str:
    parts = [re.sub(r"\s+", "", p) for p in cookie.split(";")]
    return "; ".join(p for p in parts if p)


def _cookie_field(cookie: str, name: str) -> str:
    m = re.search(rf"(?:^|;\s*){re.escape(name)}=([^;]*)", cookie)
    return m.group(1) if m else ""


def _tzzb_post(path: str, cookie: str, extra: dict[str, str] | None = None) -> dict[str, Any]:
    norm_ck = _V_REFRESHER.refresh(_normalize_cookie(cookie))
    uid = _cookie_field(norm_ck, "userid")
    if not uid:
        raise RuntimeError("THS Cookie 缺少 userid 字段，请重新扫码登录")
    params = {"terminal": "1", "version": "0.0.0", "userid": uid, "user_id": uid}
    if extra:
        params.update(extra)
    body = urllib.parse.urlencode(params).encode("utf-8")
    url = path if path.startswith("http") else TZZB_BASE + path
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Referer": "https://tzzb.10jqka.com.cn/pc/index.html",
            "User-Agent": TZZB_UA,
            "Cookie": norm_ck,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="ignore"))
    if str(data.get("error_code")) != "0":
        raise RuntimeError(f"同花顺账本接口拒绝 ({data.get('error_code')}): {data.get('error_msg', '')}")
    return data


def _find_browser_exe() -> Path | None:
    candidates = [
        Path(os.environ.get("PROGRAMFILES", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("PROGRAMFILES", "")) / "Microsoft/Edge/Application/msedge.exe",
    ]
    for c in candidates:
        if str(c) and c.is_file():
            return c
    return None


def _cdp_call(ws: Any, req_id: int, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"id": req_id, "method": method}
    if params:
        payload["params"] = params
    ws.send(json.dumps(payload))
    while True:
        msg = json.loads(ws.recv())
        if msg.get("id") == req_id:
            return msg


def login_ths_interactive(timeout_sec: int = 300) -> dict[str, Any]:
    """Launch isolated Chrome/Edge to capture THS investment ledger cookies cleanly."""
    ensure_dirs()
    try:
        from websockets.sync.client import connect
    except ImportError:
        return {"ok": False, "error": "缺少 websockets 依赖，请执行: pip install -r server/invest_sync/requirements.txt"}

    exe = _find_browser_exe()
    if not exe:
        return {"ok": False, "error": "未检测到 Chrome 或 Edge 浏览器，请先安装 Google Chrome"}

    profile_dir = tempfile.mkdtemp(prefix="taichu_ths_login_")
    captured_cookie = ""
    proc: subprocess.Popen[bytes] | None = None
    try:
        proc = subprocess.Popen(
            [
                str(exe),
                f"--user-data-dir={profile_dir}",
                "--remote-debugging-port=0",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-background-mode",
                "--disable-blink-features=AutomationControlled",
                "https://tzzb.10jqka.com.cn/pc/index.html",
            ]
        )
        port_file = Path(profile_dir) / "DevToolsActivePort"
        for _ in range(50):
            if port_file.exists():
                break
            time.sleep(0.2)
        if not port_file.exists():
            return {"ok": False, "error": "浏览器启动超时，未能建立本地会话端口"}

        lines = port_file.read_text(encoding="utf-8", errors="ignore").splitlines()
        ws_url = f"ws://127.0.0.1:{lines[0]}{lines[1]}"
        print(f"已启动 {exe.name}，请在弹出窗口中登录【同花顺投资账本】（支持同花顺 App 扫码）...")

        deadline = time.time() + timeout_sec
        req_id = 0
        with connect(ws_url, open_timeout=8, max_size=8_000_000) as ws:
            while time.time() < deadline:
                if proc.poll() is not None:
                    break
                req_id += 1
                tgts = _cdp_call(ws, req_id, "Target.getTargets")
                pages = [t for t in tgts.get("result", {}).get("targetInfos", []) if t.get("type") == "page"]
                if not pages and (time.time() + timeout_sec - deadline) > 3.0:
                    break
                req_id += 1
                ck_res = _cdp_call(ws, req_id, "Storage.getCookies")
                ths_cookies = [
                    c for c in ck_res.get("result", {}).get("cookies", [])
                    if "10jqka.com.cn" in c.get("domain", "").lower()
                ]
                if any(c.get("name") == "userid" and c.get("value") for c in ths_cookies):
                    time.sleep(0.8)
                    req_id += 1
                    ck_res = _cdp_call(ws, req_id, "Storage.getCookies")
                    ths_cookies = [
                        c for c in ck_res.get("result", {}).get("cookies", [])
                        if "10jqka.com.cn" in c.get("domain", "").lower()
                    ]
                    captured_cookie = "; ".join(f"{c['name']}={c['value']}" for c in ths_cookies)
                    req_id += 1
                    try:
                        _cdp_call(ws, req_id, "Browser.close")
                    except Exception:
                        pass
                    break
                time.sleep(1.0)
            else:
                req_id += 1
                try:
                    _cdp_call(ws, req_id, "Browser.close")
                except Exception:
                    pass
    finally:
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except Exception:
                proc.kill()
        shutil.rmtree(profile_dir, ignore_errors=True)

    if not captured_cookie:
        return {"ok": False, "error": "未检测到登录完成（超时或窗口提前关闭）"}

    return save_ths_cookie(captured_cookie)


def save_ths_cookie(cookie: str, fund_key: str = "") -> dict[str, Any]:
    """Validate THS cookie against account_list and persist to .secrets/ths_state.json."""
    ensure_dirs()
    norm = _normalize_cookie(cookie)
    try:
        res = _tzzb_post("pc/account/v1/account_list", norm)
        accounts = [
            {
                "fund_key": str(it.get("fund_key", "")),
                "name": str(it.get("manualname") or "未命名账本"),
                "broker": str(it.get("brokername") or ""),
            }
            for it in (res.get("ex_data", {}).get("common") or [])
            if it.get("fund_key")
        ]
    except Exception as e:
        return {"ok": False, "error": str(e)}

    chosen = fund_key.strip() or (accounts[0]["fund_key"] if accounts else "")
    state = {
        "cookie": norm,
        "fund_key": chosen,
        "accounts": accounts,
        "saved_at": now_cn_str(),
    }
    THS_STATE_JSON.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "accounts": accounts, "selected_fund_key": chosen}


def fetch_ths_live_positions(fund_key: str = "") -> dict[str, Any]:
    """Fetch real positions from 同花顺投资账本 using stored session state."""
    if not THS_STATE_JSON.exists():
        return {"ok": False, "reason": "not_configured", "error": "尚未登录同花顺投资账本（运行 python server/sync_invest.py login-ths 一键扫码）"}
    try:
        state = json.loads(THS_STATE_JSON.read_text(encoding="utf-8"))
        cookie = state.get("cookie", "")
        fk = fund_key or state.get("fund_key", "")
        if not cookie:
            return {"ok": False, "reason": "not_configured", "error": "同花顺 Cookie 为空"}

        if not fk:
            acc = _tzzb_post("pc/account/v1/account_list", cookie)
            common = acc.get("ex_data", {}).get("common") or []
            if not common:
                return {"ok": False, "reason": "no_portfolio", "error": "同花顺账本列表为空"}
            fk = str(common[0]["fund_key"])

        res = _tzzb_post(
            "pc/asset/v1/stock_position",
            cookie,
            {"manual_id": "", "fund_key": fk, "rzrq_fund_key": "", "is_merge": "0"},
        )
        ex = res.get("ex_data") or {}
        raw_pos = ex.get("position") or []

        positions = []
        for row in raw_pos:
            code = str(row.get("code", "")).zfill(6)
            shares = float(row.get("count") or 0)
            if shares <= 0:
                continue
            cost = float(row.get("cost") or 0)
            price = float(row.get("price") or 0)
            mv = float(row.get("value") or (shares * price))
            pnl = float(row.get("hold_profit") or 0)
            pnl_pct = round(float(row.get("hold_rate") or 0) * 100, 2)
            day_pct = round(float(row.get("pre_rate") or 0) * 100, 2)
            weight = round(float(row.get("position_rate") or 0) * 100, 2)
            meta = classify_symbol(code)
            positions.append(
                {
                    "symbol": meta["symbol"],
                    "market": meta["market"],
                    "asset_type": meta["asset_type"],
                    "name": str(row.get("name") or code),
                    "shares": shares,
                    "cost": cost,
                    "price": price,
                    "market_value": mv,
                    "pnl": pnl,
                    "pnl_pct": pnl_pct,
                    "day_pct": day_pct,
                    "weight_pct": weight,
                }
            )

        up_ms = ex.get("upload_time")
        upload_str = ""
        if up_ms and str(up_ms).isdigit():
            upload_str = datetime.fromtimestamp(int(up_ms) / 1000, TZ_CN).strftime("%Y-%m-%d %H:%M:%S")

        total_asset = float(ex.get("total_asset") or 0)
        cash = float(ex.get("money_remain") or 0)
        mv_total = float(ex.get("total_value") or sum(p["market_value"] for p in positions))
        denom_asset = total_asset if total_asset > 0 else (mv_total + cash)
        for p in positions:
            mv_i = float(p.get("market_value") or 0.0)
            p["stock_weight_pct"] = round(mv_i / mv_total * 100.0, 1) if mv_total > 0 else 0.0
            p["weight_pct"] = round(mv_i / denom_asset * 100.0, 1) if denom_asset > 0 else 0.0
        cost_total = sum(p["shares"] * p["cost"] for p in positions)
        total_pnl = sum(p["pnl"] for p in positions)
        total_pnl_pct = round(total_pnl / cost_total * 100, 2) if cost_total > 0 else 0.0

        if not positions and total_asset <= 0 and not upload_str:
            return {
                "ok": False,
                "reason": "ledger_not_uploaded",
                "error": "已登录同花顺投资账本(账号已绑定)，但云端尚未收到持仓上传(upload_time为空)；已保护本地持仓表不被空壳覆盖",
            }

        if not positions and mv_total <= 0 and total_asset > 0 and datetime.now(TZ_CN).weekday() >= 5:
            local_check = parse_holdings_md()
            if local_check.get("positions"):
                return {
                    "ok": False,
                    "reason": "weekend_clearing_empty",
                    "error": (
                        f"同花顺投资账本网页端 ({upload_str or '周末'}) 返回空持仓（可用资金={cash:,.2f}），"
                        "判定为非交易日券商清算残缺报文，已拒绝覆盖本地持仓"
                    ),
                }

        return {
            "ok": True,
            "source": "同花顺投资账本实时同步",
            "sync_time": now_cn_str(),
            "upload_time": upload_str,
            "total_asset": total_asset,
            "cash": cash,
            "market_value": mv_total,
            "cost_total": round(cost_total, 2),
            "total_pnl": round(total_pnl, 2),
            "total_pnl_pct": total_pnl_pct,
            "positions": positions,
        }
    except Exception as e:
        msg = str(e)
        expired = any(x in msg for x in ("401", "登录", "AUTH", "userid"))
        return {
            "ok": False,
            "reason": "expired" if expired else "error",
            "error": msg,
        }


# ---------- Channel 2: Broker Export Parser (imports/) ----------

def _read_table_rows(path: Path) -> tuple[list[str], list[dict[str, str]]] | None:
    ext = path.suffix.lower()
    if ext in (".xlsx", ".xls"):
        try:
            import pandas as pd
            df = pd.read_excel(path, dtype=str)
            cols = [str(c) for c in df.columns]
            rows = [{str(k): str(v) for k, v in r.items()} for _, r in df.iterrows()]
            return cols, rows
        except Exception:
            if ext == ".xlsx":
                try:
                    import openpyxl
                    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
                    ws = wb.worksheets[0]
                    all_rows = list(ws.iter_rows(values_only=True))
                    wb.close()
                    if len(all_rows) >= 2:
                        cols = [str(c or "").strip() for c in all_rows[0]]
                        rows = [{cols[i]: str(r[i] or "") for i in range(min(len(cols), len(r)))} for r in all_rows[1:]]
                        return cols, rows
                except Exception:
                    pass
    for enc in ("utf-8-sig", "gbk", "gb18030", "utf-16"):
        for sep in ("\t", ",", "|"):
            try:
                text = path.read_text(encoding=enc)
                reader = list(csv.reader(text.splitlines(), delimiter=sep))
                if len(reader) >= 2 and len(reader[0]) >= 3:
                    cols = [c.strip() for c in reader[0]]
                    rows = [{cols[i]: (r[i] if i < len(r) else "") for i in range(len(cols))} for r in reader[1:]]
                    return cols, rows
            except Exception:
                continue
    return None


def parse_imports_folder() -> dict[str, Any] | None:
    """Import latest broker holdings export from imports/ and archive it to imports/processed/."""
    ensure_dirs()
    files = sorted(
        [f for f in IMPORTS_DIR.iterdir() if f.is_file() and f.suffix.lower() in (".csv", ".xls", ".xlsx", ".txt")],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if not files:
        return None
    target = files[0]
    parsed = _read_table_rows(target)
    if not parsed:
        return None
    cols, raw_rows = parsed

    col_map: dict[str, str] = {}
    for c in cols:
        cs = str(c).strip()
        if any(k in cs for k in ("证券代码", "股票代码", "代码")):
            col_map.setdefault("code", c)
        elif any(k in cs for k in ("证券名称", "股票名称", "名称")):
            col_map.setdefault("name", c)
        elif any(k in cs for k in ("实际数量", "股票余额", "持仓数量", "证券数量", "持仓", "数量")):
            col_map.setdefault("shares", c)
        elif any(k in cs for k in ("参考成本价", "成本价", "买入均价", "成本")):
            col_map.setdefault("cost", c)
        elif any(k in cs for k in ("当前价", "最新价", "现价", "市价")):
            col_map.setdefault("price", c)
        elif "市场" in cs:
            col_map.setdefault("market", c)

    if "code" not in col_map or "shares" not in col_map:
        return None

    positions = []
    for r in raw_rows:
        raw_c = re.sub(r"\s+", "", str(r.get(col_map["code"], "") or ""))
        if not raw_c or raw_c.lower() == "nan":
            continue
        try:
            shares = float(str(r.get(col_map["shares"], "")).replace(",", ""))
        except Exception:
            continue
        if shares <= 0:
            continue
        cost = 0.0
        if "cost" in col_map:
            try:
                cost = float(str(r.get(col_map["cost"], "")).replace(",", ""))
            except Exception:
                cost = 0.0
        price = None
        if "price" in col_map:
            try:
                price = float(str(r.get(col_map["price"], "")).replace(",", ""))
            except Exception:
                price = None
        mkt_hint = str(r.get(col_map["market"], "")) if "market" in col_map else None
        meta = classify_symbol(raw_c, mkt_hint)
        name = str(r.get(col_map["name"], "")).strip() if "name" in col_map else meta["symbol"]
        positions.append(
            {
                "symbol": meta["symbol"],
                "market": meta["market"],
                "asset_type": meta["asset_type"],
                "name": name,
                "shares": shares,
                "cost": cost,
                "price": price,
            }
        )

    if not positions:
        return None

    dst = IMPORTS_PROCESSED_DIR / f"{datetime.now(TZ_CN).strftime('%Y%m%d_%H%M%S')}_{target.name}"
    shutil.move(str(target), str(dst))
    return {
        "ok": True,
        "source": f"券商导出文件导入 ({target.name})",
        "sync_time": now_cn_str(),
        "upload_time": now_cn_str(),
        "positions": positions,
    }


# ---------- Channel 3: Local Watchlist Sync ----------

def sync_local_watchlists(recent_limit: int = 45) -> dict[str, Any]:
    """Extract watchlist items from local THS SelfStockInfo.json & broker ZXG.blk if configured."""
    ensure_dirs()
    items: list[dict[str, str]] = []
    seen: set[str] = set()

    if str(LOCAL_THS_SELFSTOCK) and not str(LOCAL_THS_SELFSTOCK).startswith("<") and LOCAL_THS_SELFSTOCK.exists():
        try:
            raw = json.loads(LOCAL_THS_SELFSTOCK.read_text(encoding="utf-8", errors="ignore"))
            raw_sorted = sorted(raw, key=lambda x: str(x.get("T", "")), reverse=True)
            for row in raw_sorted:
                m_code = str(row.get("M", ""))
                code = str(row.get("C", "")).strip()
                if not code:
                    continue
                if m_code in ("17", "19", "20", "22"):
                    meta = classify_symbol(code, "SH")
                elif m_code in ("33", "36"):
                    meta = classify_symbol(code, "SZ")
                elif m_code == "151":
                    meta = classify_symbol(code, "BJ")
                elif m_code == "177":
                    meta = classify_symbol(code, "HK")
                elif m_code in ("185", "169", "186"):
                    meta = classify_symbol(code, "US")
                else:
                    continue
                k = f"{meta['market']}:{meta['symbol']}"
                if k in seen:
                    continue
                seen.add(k)
                items.append(
                    {
                        "symbol": meta["symbol"],
                        "market": meta["market"],
                        "asset_type": meta["asset_type"],
                        "added_date": str(row.get("T", "")),
                        "source": "同花顺本地自选",
                    }
                )
                if len(items) >= recent_limit:
                    break
        except Exception:
            pass

    if str(LOCAL_BROKER_ZXG) and not str(LOCAL_BROKER_ZXG).startswith("<") and LOCAL_BROKER_ZXG.exists():
        try:
            for line in LOCAL_BROKER_ZXG.read_text(encoding="utf-8", errors="ignore").splitlines():
                s = line.strip()
                if len(s) == 7 and s[0] in ("0", "1") and s[1:].isdigit():
                    code = s[1:]
                    if code == "999999":
                        continue
                    mkt = "SH" if s[0] == "1" else "SZ"
                    meta = classify_symbol(code, mkt)
                    k = f"{meta['market']}:{meta['symbol']}"
                    if k not in seen:
                        seen.add(k)
                        items.append(
                            {
                                "symbol": meta["symbol"],
                                "market": meta["market"],
                                "asset_type": meta["asset_type"],
                                "source": "券商客户端本地自选",
                            }
                        )
        except Exception:
            pass

    payload = {"synced_at": now_cn_str(), "count": len(items), "items": items}
    WATCHLIST_THS_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


# ---------- Channel 4: 持仓数据.md Parser & Safe Mirror ----------

def parse_holdings_md(md_path: Path | None = None) -> dict[str, Any]:
    p = md_path or HOLDINGS_MD
    if not p.exists():
        return {"ok": False, "positions": [], "watchlist": [], "source": "无持仓文件"}
    text = p.read_text(encoding="utf-8", errors="ignore")
    lines = text.splitlines()

    positions = []
    watchlist = []
    in_actual = False
    in_watch = False
    cash = None
    total_asset = None

    for line in lines:
        s = line.strip()
        if s.startswith("## 一、实际持仓"):
            in_actual, in_watch = True, False
            continue
        if s.startswith("## 二、") or s.startswith("## 三、"):
            in_actual, in_watch = False, False
            continue
        if s.startswith("## 四、关注池"):
            in_actual, in_watch = False, True
            continue
        if s.startswith("## 五、") or s.startswith("## 六、"):
            in_actual, in_watch = False, False
            continue

        if s.startswith("|") and not s.startswith("|---") and not s.startswith("| 标的") and not s.startswith("| 项目"):
            cols = [c.strip().replace("**", "").replace(",", "") for c in s.strip("|").split("|")]
            if in_actual and len(cols) >= 5 and cols[0] != "合计":
                name, raw_code, mkt_hint = cols[0], cols[1], cols[2]
                try:
                    shares = float(cols[3])
                    cost = float(cols[4])
                except ValueError:
                    continue
                meta = classify_symbol(raw_code, mkt_hint)
                positions.append(
                    {
                        "symbol": meta["symbol"],
                        "market": meta["market"],
                        "asset_type": meta["asset_type"],
                        "name": name,
                        "shares": shares,
                        "cost": cost,
                    }
                )
            elif in_actual and len(cols) == 2:
                k, v = cols[0], cols[1]
                try:
                    num_v = float(re.sub(r"[^\d.\-]", "", v))
                    if k == "可用资金":
                        cash = num_v
                    elif k == "总资产":
                        total_asset = num_v
                except ValueError:
                    pass
            elif in_watch and len(cols) >= 3:
                meta = classify_symbol(cols[1], cols[2])
                watchlist.append({"symbol": meta["symbol"], "market": meta["market"], "name": cols[0], "asset_type": meta["asset_type"]})

    return {
        "ok": True,
        "source": "持仓数据.md (人工基准/兜底)",
        "sync_time": now_cn_str(),
        "cash": cash,
        "total_asset": total_asset,
        "positions": positions,
        "watchlist": watchlist,
    }


def _backup_holdings_md() -> None:
    if HOLDINGS_MD.exists():
        ensure_dirs()
        ts = datetime.now(TZ_CN).strftime("%Y%m%d_%H%M%S")
        dst = BACKUPS_DIR / f"持仓数据_backup_{ts}.md"
        shutil.copy2(HOLDINGS_MD, dst)


def _write_synced_holdings_md(snapshot: dict[str, Any]) -> None:
    _backup_holdings_md()
    positions = snapshot.get("positions", [])
    cash = snapshot.get("cash") or 0.0
    mv_total = snapshot.get("market_value") or sum((p.get("market_value") or 0) for p in positions)
    total_asset = snapshot.get("total_asset") or (mv_total + cash)
    cost_total = sum(p.get("shares", 0) * p.get("cost", 0) for p in positions)
    pnl_total = sum((p.get("pnl") or 0) for p in positions)
    pnl_pct_total = (pnl_total / cost_total * 100) if cost_total > 0 else 0.0

    rows_md = []
    for p in positions:
        mv = p.get("market_value") or 0
        w = (mv / total_asset * 100) if total_asset > 0 else 0
        rows_md.append(
            f"| {p['name']} | {p['symbol']} | {p['market']} | {int(p['shares']):,} | "
            f"{p['cost']:.3f} | {p['shares']*p['cost']:,.2f} | {p.get('price') or 0:.3f} | "
            f"{p.get('day_pct') or 0:+.2f}% | {mv:,.2f} | {w:.1f}% | "
            f"**{p.get('pnl') or 0:+,.2f}** | {p.get('pnl_pct') or 0:+.1f}% |"
        )

    tail = ""
    if HOLDINGS_MD.exists():
        orig = HOLDINGS_MD.read_text(encoding="utf-8", errors="ignore")
        idx = orig.find("## 二、持仓变动记录")
        if idx != -1:
            tail = "\n\n" + orig[idx:].strip() + "\n"

    table_body = "\n".join(rows_md) if rows_md else "| （当前空仓 / 全现金） | — | — | 0 | — | 0.00 | — | — | 0.00 | 0.0% | +0.00 | +0.0% |"
    total_w = f"{(mv_total / total_asset * 100):.1f}%" if (positions and total_asset > 0) else "0.0%"

    header = f"""# 持仓数据

> **位置**：`server/invest_sync/{HOLDINGS_MD.name}`
> **数据来源**：{snapshot.get('source', '自动同步')}（同步时间 **{snapshot.get('sync_time', now_cn_str())}**；账本上传 **{snapshot.get('upload_time') or '—'}**）
> **用途**：个人持仓同步基准表；历史修改自动备份于 `server/invest_sync/backups/`。

---

## 一、实际持仓（{len(positions)} 只）

**行情与同步时点：{snapshot.get('sync_time', now_cn_str())}**

| 标的 | 代码 | 市场 | 持仓(股) | 成本价 | 成本金额 | 最新价 | 涨跌幅 | 市值 | 市值占比 | 浮动盈亏 | 盈亏率 |
|------|------|------|---------|--------|---------:|--------|--------|-------:|---------:|----------:|-------:|
{table_body}
| **合计** | — | — | — | — | **{cost_total:,.2f}** | — | — | **{mv_total:,.2f}** | **{total_w}** | **{pnl_total:+,.2f}** | **{pnl_pct_total:+.1f}%** |

**账户快照**

| 项目 | 数值 |
|------|-----:|
| 总资产 | {total_asset:,.2f} |
| 总市值 | {mv_total:,.2f} |
| 可用资金 | {cash:,.2f} |
| 仓位 | {(mv_total / total_asset * 100) if total_asset > 0 else 0:.1f}% |
| 持仓成本 | {cost_total:,.2f} |
| 浮动盈亏 | **{pnl_total:+,.2f}**（{pnl_pct_total:+.1f}%） |
"""
    HOLDINGS_MD.write_text(header + tail, encoding="utf-8")


def _enrich_positions_with_quotes(md_res: dict[str, Any]) -> None:
    positions = md_res.get("positions") or []
    if not positions:
        return
    try:
        quotes = fetch_realtime_quotes([{"symbol": p["symbol"], "market": p.get("market", "CN")} for p in positions])
    except Exception:
        quotes = {}

    mv_total = 0.0
    cost_total = 0.0
    for p in positions:
        meta = classify_symbol(p["symbol"], p.get("market"))
        q = quotes.get(f"{meta['market']}:{meta['symbol']}")
        if q and q.get("price"):
            p["price"] = float(q["price"])
            p["day_pct"] = q.get("pct")
        px = float(p.get("price") or p.get("cost") or 0)
        sh = float(p.get("shares") or 0)
        cs = float(p.get("cost") or 0)
        mv = round(px * sh, 2)
        pnl = round((px - cs) * sh, 2) if cs > 0 and px > 0 else 0.0
        p["market_value"] = mv
        p["pnl"] = pnl
        p["pnl_pct"] = round((px / cs - 1.0) * 100.0, 2) if cs > 0 and px > 0 else 0.0
        mv_total += mv
        cost_total += cs * sh

    cash = float(md_res.get("cash") or 0.0)
    total_asset_calc = mv_total + cash if (mv_total > 0 or cash > 0) else float(md_res.get("total_asset") or 0.0)
    for p in positions:
        mv_i = float(p.get("market_value") or 0.0)
        p["stock_weight_pct"] = round(mv_i / mv_total * 100.0, 1) if mv_total > 0 else 0.0
        p["weight_pct"] = round(mv_i / total_asset_calc * 100.0, 1) if total_asset_calc > 0 else 0.0

    total_pnl = round(sum(float(p.get("pnl") or 0.0) for p in positions), 2)
    md_res["market_value"] = round(mv_total, 2)
    md_res["cost_total"] = round(cost_total, 2)
    md_res["total_pnl"] = total_pnl
    md_res["total_pnl_pct"] = round(total_pnl / cost_total * 100.0, 2) if cost_total > 0 else 0.0
    if mv_total > 0 or cash > 0:
        md_res["total_asset"] = round(mv_total + cash, 2)


def sync_all_holdings(storage: Storage | None = None, recent_watchlist_limit: int = 45) -> dict[str, Any]:
    """Unified entry: Official TZZB MCP -> THS web session -> imports/ -> 持仓数据.md fallback."""
    ensure_dirs()
    storage = storage or Storage()
    wl = sync_local_watchlists(recent_limit=recent_watchlist_limit)

    from .taichu_bridge import BRIDGE_JSON, export_to_taichu
    from .tzzb_mcp_client import fetch_tzzb_mcp_positions

    mcp_res = fetch_tzzb_mcp_positions()
    if mcp_res.get("ok"):
        if mcp_res.get("is_rebuilt"):
            _enrich_positions_with_quotes(mcp_res)
        mcp_res["ths_sync_status"] = "synced"
        mcp_res["watchlist_synced_count"] = wl["count"]
        storage.save_holdings_snapshot(mcp_res)
        HOLDINGS_JSON.write_text(json.dumps(mcp_res, ensure_ascii=False, indent=2), encoding="utf-8")
        _write_synced_holdings_md(mcp_res)
        export_to_taichu(holdings=mcp_res)
        return mcp_res

    ths_res = fetch_ths_live_positions()
    if ths_res.get("ok"):
        ths_res["ths_sync_status"] = "synced"
        ths_res["watchlist_synced_count"] = wl["count"]
        storage.save_holdings_snapshot(ths_res)
        HOLDINGS_JSON.write_text(json.dumps(ths_res, ensure_ascii=False, indent=2), encoding="utf-8")
        _write_synced_holdings_md(ths_res)
        export_to_taichu(holdings=ths_res)
        return ths_res

    primary_err = (
        mcp_res
        if mcp_res.get("reason") in ("ledger_not_uploaded", "weekend_clearing_empty")
        else (ths_res if ths_res.get("reason") not in ("not_configured",) else mcp_res)
    )

    imp_res = parse_imports_folder()
    if imp_res and imp_res.get("ok"):
        _enrich_positions_with_quotes(imp_res)
        storage.save_holdings_snapshot(imp_res)
        HOLDINGS_JSON.write_text(json.dumps(imp_res, ensure_ascii=False, indent=2), encoding="utf-8")
        _write_synced_holdings_md(imp_res)
        imp_res["ths_sync_status"] = f"imported ({primary_err.get('reason', 'offline')})"
        imp_res["ths_sync_note"] = primary_err.get("error", "")
        imp_res["watchlist_synced_count"] = wl["count"]
        export_to_taichu(holdings=imp_res)
        return imp_res

    md_res = parse_holdings_md()
    if md_res.get("ok") and md_res.get("positions"):
        _enrich_positions_with_quotes(md_res)
        reason = primary_err.get("reason", "fallback_md")
        md_res["ths_sync_status"] = "weekend_clearing_protected" if reason == "weekend_clearing_empty" else reason
        md_res["ths_sync_note"] = primary_err.get("error", "")
        md_res["watchlist_synced_count"] = wl["count"]
        storage.save_holdings_snapshot(md_res)
        HOLDINGS_JSON.write_text(json.dumps(md_res, ensure_ascii=False, indent=2), encoding="utf-8")
        export_to_taichu(holdings=md_res)
        return md_res

    # 若四通道均未配置，安全保留仓库现有 invest_sync.json 演示快照不被空结果覆盖
    return {
        "ok": False,
        "reason": primary_err.get("reason", "not_configured"),
        "error": primary_err.get("error", "未配置同花顺同步凭据、券商导表或持仓数据.md"),
        "preserved_demo": BRIDGE_JSON.exists(),
        "watchlist_synced_count": wl["count"],
    }
