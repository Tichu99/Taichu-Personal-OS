# -*- coding: utf-8 -*-
"""Official TongHuaShun Investment Ledger MCP (https://tzzb.10jqka.com.cn/mcp) OAuth 2.1 client."""

from __future__ import annotations

import asyncio
import http.server
import json
import os
import subprocess
import threading
import time
import urllib.parse
import webbrowser
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .env_boot import TZZB_OAUTH_JSON, ensure_dirs
from .quotes_lite import classify_symbol, ensure_recent_cn_bars
from .storage import Storage, now_cn_str

TZZB_MCP_URL = os.environ.get("TZZB_MCP_URL", "https://tzzb.10jqka.com.cn/mcp")
TZZB_AS_META_URL = "https://tzzb.10jqka.com.cn/.well-known/oauth-authorization-server"
TZ_CN = timezone(timedelta(hours=8))

try:
    import httpx
    from mcp.client.auth import AuthorizationCodeResult, OAuthClientProvider, TokenStorage
    from mcp.client.session import ClientSession
    from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
    from mcp.shared.auth import OAuthClientInformationFull, OAuthClientMetadata, OAuthToken
    from pydantic import AnyUrl
    _MCP_DEPS_OK = True
    _MCP_IMPORT_ERR = ""
except ImportError as _imp_err:
    _MCP_DEPS_OK = False
    _MCP_IMPORT_ERR = str(_imp_err)
    TokenStorage = object  # type: ignore[misc,assignment]


class ReauthRequiredError(RuntimeError):
    """Raised when stored OAuth tokens are missing or expired during unattended runs."""


class FileTokenStorage(TokenStorage):  # type: ignore[misc]
    """Persist OAuth 2.1 client registration and refreshable tokens locally."""

    def __init__(self, path: Path | None = None) -> None:
        self.path = path or TZZB_OAUTH_JSON
        ensure_dirs()

    def _load_raw(self) -> dict[str, Any]:
        if not self.path.exists():
            return {}
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            return {}

    def _save_raw(self, data: dict[str, Any]) -> None:
        self.path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    async def get_tokens(self) -> Any:
        if not _MCP_DEPS_OK:
            return None
        tok = self._load_raw().get("tokens")
        if not tok:
            return None
        try:
            return OAuthToken.model_validate(tok)
        except Exception:
            return None

    async def set_tokens(self, tokens: Any) -> None:
        data = self._load_raw()
        data["tokens"] = tokens.model_dump(mode="json", exclude_none=True)
        data["updated_at"] = now_cn_str()
        if tokens.expires_in:
            data["expires_at"] = round(time.time() + float(tokens.expires_in), 3)
        self._save_raw(data)

    async def get_client_info(self) -> Any:
        if not _MCP_DEPS_OK:
            return None
        ci = self._load_raw().get("client_info")
        if not ci:
            return None
        try:
            return OAuthClientInformationFull.model_validate(ci)
        except Exception:
            return None

    async def set_client_info(self, client_info: Any) -> None:
        data = self._load_raw()
        data["client_info"] = client_info.model_dump(mode="json", exclude_none=True)
        data["updated_at"] = now_cn_str()
        self._save_raw(data)


def _open_browser_url(url: str) -> None:
    chrome_candidates = [
        Path(os.environ.get("PROGRAMFILES", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
    ]
    for c in chrome_candidates:
        if str(c) and c.is_file():
            try:
                subprocess.Popen([str(c), url])
                return
            except Exception:
                pass
    webbrowser.open(url)


def _start_callback_server() -> tuple[http.server.HTTPServer, int, dict[str, Any], threading.Event]:
    result: dict[str, Any] = {}
    done = threading.Event()

    class CallbackHandler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path != "/callback":
                self.send_response(404)
                self.end_headers()
                return
            qs = urllib.parse.parse_qs(parsed.query)
            result["code"] = (qs.get("code") or [""])[0]
            result["state"] = (qs.get("state") or [None])[0]
            result["error"] = (qs.get("error") or [""])[0]
            ok = bool(result["code"]) and not result["error"]
            html = (
                "<!doctype html><html><meta charset='utf-8'>"
                "<body style='font-family:Microsoft YaHei,sans-serif;padding:40px;text-align:center;'>"
                f"<h2>{'✅ 同花顺投资账本官方 MCP 授权成功！' if ok else '❌ 授权未完成: ' + result.get('error', '')}</h2>"
                "<p>可以关闭此浏览器标签页，返回【太初的工作台】继续。</p>"
                "</body></html>"
            ).encode("utf-8")
            self.send_response(200 if ok else 400)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
            done.set()

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

    server = http.server.HTTPServer(("127.0.0.1", 0), CallbackHandler)
    port = int(server.server_address[1])
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server, port, result, done


async def _authorize_async(timeout_sec: int = 300) -> dict[str, Any]:
    server, port, cb_res, cb_done = _start_callback_server()
    redirect_uri = f"http://127.0.0.1:{port}/callback"
    storage = FileTokenStorage()

    raw = storage._load_raw()
    raw.pop("client_info", None)
    raw.pop("tokens", None)
    storage._save_raw(raw)

    async def redirect_handler(auth_url: str) -> None:
        print(f"已在浏览器打开同花顺官方 MCP OAuth 授权页：\n  {auth_url}\n请在浏览器中登录并点击确认授权...")
        _open_browser_url(auth_url)

    async def callback_handler() -> Any:
        deadline = time.time() + timeout_sec
        while time.time() < deadline:
            if cb_done.is_set():
                break
            await asyncio.sleep(0.25)
        if not cb_done.is_set() or not cb_res.get("code"):
            raise RuntimeError(f"OAuth 授权超时或未收到回调code ({cb_res.get('error') or 'timeout'})")
        return AuthorizationCodeResult(code=cb_res["code"], state=cb_res.get("state"))

    meta = OAuthClientMetadata(
        client_name="Taichu Personal OS",
        redirect_uris=[AnyUrl(redirect_uri)],
        grant_types=["authorization_code", "refresh_token"],
        response_types=["code"],
        token_endpoint_auth_method="none",
    )
    oauth = OAuthClientProvider(
        server_url=TZZB_MCP_URL,
        client_metadata=meta,
        storage=storage,
        redirect_handler=redirect_handler,
        callback_handler=callback_handler,
    )

    try:
        async with create_mcp_http_client(auth=oauth) as http_client:
            async with streamable_http_client(TZZB_MCP_URL, http_client=http_client) as (r, w):
                async with ClientSession(r, w) as session:
                    await session.initialize()
                    tools_res = await session.list_tools()
                    tools = [
                        {"name": t.name, "description": (t.description or "")[:120]}
                        for t in tools_res.tools
                    ]
        data = storage._load_raw()
        data["tools"] = tools
        storage._save_raw(data)
        return {"ok": True, "url": TZZB_MCP_URL, "tools": tools}
    finally:
        server.shutdown()
        server.server_close()


def authorize_tzzb_mcp(timeout_sec: int = 300) -> dict[str, Any]:
    """Interactive OAuth 2.1 login to official TongHuaShun Investment Ledger MCP."""
    if not _MCP_DEPS_OK:
        return {
            "ok": False,
            "reason": "missing_dependencies",
            "error": f"缺少 MCP OAuth 依赖 ({_MCP_IMPORT_ERR})，请执行: pip install -r server/invest_sync/requirements.txt",
        }
    try:
        return asyncio.run(_authorize_async(timeout_sec=timeout_sec))
    except BaseException as e:
        cur: BaseException = e
        while hasattr(cur, "exceptions") and getattr(cur, "exceptions"):
            cur = cur.exceptions[0]
        return {"ok": False, "error": f"{type(cur).__name__}: {cur}"}


def _extract_tool_json(call_res: Any) -> Any:
    if getattr(call_res, "structuredContent", None) is not None:
        return call_res.structuredContent
    texts = []
    for item in getattr(call_res, "content", []) or []:
        txt = getattr(item, "text", None)
        if txt:
            texts.append(txt)
    joined = "\n".join(texts).strip()
    if not joined:
        return None
    try:
        return json.loads(joined)
    except Exception:
        return joined


def _num(val: Any, default: float = 0.0) -> float:
    if val is None or isinstance(val, bool):
        return default
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace(",", "")
    if not s or s in ("--", "-", "null", "None"):
        return default
    if s.endswith("%"):
        s = s[:-1].strip()
    try:
        return float(s)
    except ValueError:
        return default


def _extract_group_ids(acc_json: dict[str, Any], key: str) -> tuple[str, list[str], list[str]]:
    items = acc_json.get(key) or []
    ids: list[str] = []
    sync_times: list[str] = []
    labels: list[str] = []
    if not isinstance(items, list):
        return "", [], []
    for row in items:
        if not isinstance(row, dict):
            continue
        aid = str(row.get("id") or row.get(key) or row.get("account_id") or "").strip()
        if not aid:
            continue
        ids.append(aid)
        st = str(row.get("lastSyncTime") or "").strip()
        if st and st.lower() != "null":
            sync_times.append(st)
        nm = str(row.get("name") or key).strip()
        if nm:
            labels.append(nm)
    return ",".join(ids), sync_times, labels


def _refresh_tokens_if_needed(storage: FileTokenStorage, force: bool = False) -> bool:
    if not _MCP_DEPS_OK:
        return False
    raw = storage._load_raw()
    tok = raw.get("tokens") or {}
    ci = raw.get("client_info") or {}
    rt = tok.get("refresh_token")
    cid = ci.get("client_id")
    if not rt or not cid:
        return False

    expires_at = raw.get("expires_at")
    if expires_at is None and tok.get("expires_in") and raw.get("updated_at"):
        try:
            dt = datetime.strptime(str(raw["updated_at"]), "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_CN)
            expires_at = dt.timestamp() + float(tok["expires_in"])
        except Exception:
            expires_at = None

    if not force and expires_at is not None and time.time() < float(expires_at) - 45:
        return False

    token_ep = raw.get("token_endpoint")
    if not token_ep:
        try:
            meta_res = httpx.get(TZZB_AS_META_URL, timeout=10)
            if meta_res.status_code == 200:
                token_ep = meta_res.json().get("token_endpoint")
                if token_ep:
                    raw["token_endpoint"] = token_ep
                    storage._save_raw(raw)
        except Exception:
            pass
    token_ep = token_ep or "https://tzzb.10jqka.com.cn/oauth2/token"

    form: dict[str, str] = {
        "grant_type": "refresh_token",
        "refresh_token": str(rt),
        "client_id": str(cid),
    }
    if ci.get("client_secret"):
        form["client_secret"] = str(ci["client_secret"])

    try:
        resp = httpx.post(token_ep, data=form, timeout=15)
        if resp.status_code != 200:
            return False
        new_tok = OAuthToken.model_validate_json(resp.text)
        if not new_tok.access_token:
            return False
        if new_tok.scope is None and tok.get("scope"):
            new_tok.scope = tok["scope"]
        if new_tok.refresh_token is None:
            new_tok.refresh_token = rt
        dumped = new_tok.model_dump(mode="json", exclude_none=True)
        raw = storage._load_raw()
        raw["tokens"] = dumped
        raw["updated_at"] = now_cn_str()
        if new_tok.expires_in:
            raw["expires_at"] = round(time.time() + float(new_tok.expires_in), 3)
        storage._save_raw(raw)
        return True
    except Exception:
        return False


async def _probe_recent_holdings_evidence(
    session: Any,
    tool_names: list[str],
    fk: str,
    rz: str,
    mn: str,
    fd: str,
    cu: str,
) -> tuple[bool, str, list[dict[str, Any]], list[list[Any]]]:
    now_cn = datetime.now(TZ_CN)
    recent_sells = False
    if "queryMoneyHistory" in tool_names and (fk or rz or mn):
        start_14d = (now_cn - timedelta(days=14)).strftime("%Y%m%d")
        end_today = now_cn.strftime("%Y%m%d")
        try:
            mh = _extract_tool_json(
                await session.call_tool(
                    "queryMoneyHistory",
                    {
                        "page": "1",
                        "count": "20",
                        "startDate": start_14d,
                        "endDate": end_today,
                        "fundKey": fk,
                        "rzrqFundKey": rz,
                        "manualId": mn,
                    },
                )
            )
            if isinstance(mh, dict):
                for row in mh.get("list") or []:
                    if isinstance(row, dict) and any(k in str(row.get("opName") or "") for k in ("卖", "清")):
                        recent_sells = True
                        break
        except Exception:
            pass

    recent_day_date = ""
    recent_day_holdings: list[dict[str, Any]] = []
    recent_day_rows: list[list[Any]] = []
    if "queryDayProfitSummary" in tool_names:
        for delta in range(0, 5):
            dt_obj = now_cn - timedelta(days=delta)
            if dt_obj.weekday() >= 5 and delta > 0:
                continue
            dt_str = dt_obj.strftime("%Y%m%d")
            try:
                dp = _extract_tool_json(
                    await session.call_tool(
                        "queryDayProfitSummary",
                        {
                            "date": dt_str,
                            "fundKey": fk,
                            "rzrqFundKey": rz,
                            "manualId": mn,
                            "fundId": fd,
                            "custId": cu,
                        },
                    )
                )
                plc = dp.get("profitlossCode") if isinstance(dp, dict) else None
                rows = plc.get("rows") if isinstance(plc, dict) else None
                if rows:
                    recent_day_date = dt_obj.strftime("%Y-%m-%d")
                    recent_day_rows = [r for r in rows if isinstance(r, list) and len(r) >= 5]
                    for r in rows:
                        if isinstance(r, list) and len(r) >= 5:
                            recent_day_holdings.append(
                                {
                                    "code": str(r[2]),
                                    "name": str(r[3]),
                                    "profitloss": r[4],
                                    "rate": r[1],
                                }
                            )
                    break
            except Exception:
                continue
    return recent_sells, recent_day_date, recent_day_holdings, recent_day_rows


async def _fetch_positions_async() -> dict[str, Any]:
    storage = FileTokenStorage()
    tokens = await storage.get_tokens()
    if tokens is None or not tokens.access_token:
        return {"ok": False, "reason": "oauth_not_configured", "error": "尚未授权同花顺官方 TZZB MCP（运行 python server/sync_invest.py login-mcp 授权一次）"}

    async def no_interactive_redir(_url: str) -> None:
        raise ReauthRequiredError("同花顺官方 MCP 授权已失效，需重新运行 python server/sync_invest.py login-mcp 授权")

    async def no_interactive_cb() -> Any:
        raise ReauthRequiredError("同花顺官方 MCP 授权已失效，需重新运行 python server/sync_invest.py login-mcp 授权")

    meta = OAuthClientMetadata(
        client_name="Taichu Personal OS",
        redirect_uris=[AnyUrl("http://127.0.0.1:28765/callback")],
        grant_types=["authorization_code", "refresh_token"],
        response_types=["code"],
        token_endpoint_auth_method="none",
    )
    oauth = OAuthClientProvider(
        server_url=TZZB_MCP_URL,
        client_metadata=meta,
        storage=storage,
        redirect_handler=no_interactive_redir,
        callback_handler=no_interactive_cb,
    )

    async with create_mcp_http_client(auth=oauth) as http_client:
        async with streamable_http_client(TZZB_MCP_URL, http_client=http_client) as (r, w):
            async with ClientSession(r, w) as session:
                await session.initialize()
                tools_res = await session.list_tools()
                tools = tools_res.tools
                tool_names = [t.name for t in tools]

                raw_saved = storage._load_raw()
                raw_saved["tools"] = [{"name": t.name, "description": (t.description or "")[:120]} for t in tools]
                storage._save_raw(raw_saved)

                acc_tool = (
                    "promptAccountSelection"
                    if "promptAccountSelection" in tool_names
                    else next((n for n in tool_names if "accountselection" in n.lower()), None)
                )
                pos_tool = (
                    "queryStockPosition"
                    if "queryStockPosition" in tool_names
                    else next((n for n in tool_names if "stockposition" in n.lower()), None)
                )
                fund_tool = "queryFundAccount" if "queryFundAccount" in tool_names else None

                accounts_data = _extract_tool_json(await session.call_tool(acc_tool, {"scope": "all"})) if acc_tool else {}
                if not isinstance(accounts_data, dict):
                    return {
                        "ok": False,
                        "reason": "mcp_unexpected_payload",
                        "error": f"官方 MCP 账户选择返回异常: {str(accounts_data)[:180]}",
                        "mcp_tools": tool_names,
                    }

                fk, st_fk, lb_fk = _extract_group_ids(accounts_data, "fund_key")
                rz, st_rz, lb_rz = _extract_group_ids(accounts_data, "rzrq_fund_key")
                mn, st_mn, lb_mn = _extract_group_ids(accounts_data, "manual_id")
                fd, st_fd, lb_fd = _extract_group_ids(accounts_data, "fund_id")
                cu, st_cu, lb_cu = _extract_group_ids(accounts_data, "cust_id")
                sync_times = sorted([s for s in (st_fk + st_rz + st_mn + st_fd + st_cu) if s])
                account_labels = list(dict.fromkeys(lb_fk + lb_rz + lb_mn + lb_fd + lb_cu))

                pos_data: Any = {}
                if pos_tool and (fk or rz or mn):
                    pos_data = _extract_tool_json(
                        await session.call_tool(pos_tool, {"fundKey": fk, "rzrqFundKey": rz, "manualId": mn})
                    )

                fund_data: Any = {}
                if fund_tool and (fd or cu):
                    fund_data = _extract_tool_json(
                        await session.call_tool(fund_tool, {"fundId": fd, "custId": cu})
                    )

                recent_sells = False
                recent_day_date = ""
                recent_day_holdings: list[dict[str, Any]] = []
                recent_day_rows: list[list[Any]] = []
                if isinstance(pos_data, dict):
                    ex_chk = pos_data.get("ex_data") if isinstance(pos_data.get("ex_data"), dict) else pos_data
                    raw_chk = ex_chk.get("holdings") or ex_chk.get("position") or ex_chk.get("positions") or []
                    if not raw_chk and (fk or rz or mn):
                        recent_sells, recent_day_date, recent_day_holdings, recent_day_rows = await _probe_recent_holdings_evidence(
                            session, tool_names, fk, rz, mn, fd, cu
                        )

                return _normalize_mcp_holdings(
                    pos_data=pos_data,
                    fund_data=fund_data,
                    accounts_data=accounts_data,
                    sync_times=sync_times,
                    account_labels=account_labels,
                    tool_names=tool_names,
                    recent_sells=recent_sells,
                    recent_day_date=recent_day_date,
                    recent_day_holdings=recent_day_holdings,
                    recent_day_rows=recent_day_rows,
                )


def _parse_mcp_position_row(row: dict[str, Any]) -> dict[str, Any] | None:
    code = str(
        row.get("stockCode")
        or row.get("fundCode")
        or row.get("code")
        or row.get("stock_code")
        or row.get("symbol")
        or ""
    ).strip()
    if not code:
        return None
    if code.isdigit() and len(code) < 6:
        code = code.zfill(6)

    shares = _num(
        row.get("holdNum")
        or row.get("stockCount")
        or row.get("count")
        or row.get("shares")
        or row.get("amount")
        or row.get("hold_num")
        or row.get("volume")
    )
    if shares <= 0:
        return None

    cost = _num(row.get("costPrice") or row.get("cost") or row.get("cost_price") or row.get("avgCost"))
    price = _num(row.get("currentPrice") or row.get("price") or row.get("lastPrice") or row.get("zxj"))
    mv = _num(row.get("marketValue") or row.get("value") or row.get("market_value"), default=round(shares * price, 2))
    pnl = _num(
        row.get("holdProfit") or row.get("profit") or row.get("floatProfit") or row.get("hold_profit"),
        default=round((price - cost) * shares, 2) if cost > 0 and price > 0 else 0.0,
    )
    rate_raw = row.get("profitRate") if row.get("profitRate") is not None else row.get("holdRate")
    if rate_raw is None:
        rate_raw = row.get("hold_rate")
    if rate_raw is not None and str(rate_raw).strip() != "":
        rate_val = _num(rate_raw)
        pnl_pct = round(rate_val if "%" in str(rate_raw) else (rate_val * 100 if abs(rate_val) < 5 else rate_val), 2)
    else:
        pnl_pct = round((price / cost - 1) * 100, 2) if cost > 0 and price > 0 else 0.0

    day_rate_raw = row.get("todayProfitRate") if row.get("todayProfitRate") is not None else row.get("pre_rate")
    day_pct = None
    if day_rate_raw is not None and str(day_rate_raw).strip() != "":
        dr = _num(day_rate_raw)
        day_pct = round(dr if "%" in str(day_rate_raw) else (dr * 100 if abs(dr) < 1.0 else dr), 2)

    w_raw = row.get("positionRatio") if row.get("positionRatio") is not None else row.get("position_rate")
    w_val = _num(w_raw)
    weight_pct = round(w_val if "%" in str(w_raw or "") else (w_val * 100 if 0 < abs(w_val) <= 1.0 else w_val), 2)

    meta = classify_symbol(code)
    return {
        "symbol": meta["symbol"],
        "market": meta["market"],
        "asset_type": meta["asset_type"],
        "name": str(row.get("stockName") or row.get("fundName") or row.get("name") or row.get("stock_name") or code),
        "shares": shares,
        "cost": cost,
        "price": price,
        "market_value": mv,
        "pnl": pnl,
        "pnl_pct": pnl_pct,
        "day_pct": day_pct,
        "weight_pct": weight_pct,
    }


def _load_local_baseline() -> dict[str, dict[str, Any]]:
    try:
        from .env_boot import HOLDINGS_JSON, HOLDINGS_MD
        from .ths_sync import parse_holdings_md

        use_md = HOLDINGS_MD.exists() and (
            not HOLDINGS_JSON.exists()
            or HOLDINGS_MD.stat().st_mtime > HOLDINGS_JSON.stat().st_mtime + 2.0
        )
        data = parse_holdings_md() if use_md else json.loads(HOLDINGS_JSON.read_text(encoding="utf-8"))
        if not (data.get("positions")) and HOLDINGS_MD.exists():
            data = parse_holdings_md()
        by_symbol = {
            str(p.get("symbol")): p
            for p in (data.get("positions") or [])
            if p.get("symbol")
        }
        return {"cash": float(data.get("cash") or 0.0), "by_symbol": by_symbol}
    except Exception:
        return {"cash": 0.0, "by_symbol": {}}


def _load_bar_close(symbol: str, date_str: str, op: str = "<") -> float:
    raw = str(date_str).replace("-", "").strip()
    if len(raw) != 8 or not raw.isdigit() or op not in ("<", "="):
        return 0.0
    d = "%s-%s-%s" % (raw[:4], raw[4:6], raw[6:])
    try:
        storage = Storage()
        order = "ORDER BY trade_date DESC LIMIT 1" if op == "<" else "LIMIT 1"
        with storage.connect() as conn:
            row = conn.execute(
                f"SELECT close FROM bars_daily WHERE symbol=? AND trade_date{op}? {order}",
                (symbol, d),
            ).fetchone()
        if not row:
            ensure_recent_cn_bars(symbol, storage=storage, days=20)
            with storage.connect() as conn:
                row = conn.execute(
                    f"SELECT close FROM bars_daily WHERE symbol=? AND trade_date{op}? {order}",
                    (symbol, d),
                ).fetchone()
        return float(row[0]) if row else 0.0
    except Exception:
        return 0.0


def _snap_lot_shares(raw_shares: float, base_shares: float) -> float:
    if base_shares > 0 and abs(raw_shares - base_shares) / base_shares <= 0.03:
        return round(base_shares, 0)
    if raw_shares >= 50.0:
        return round(raw_shares / 100.0) * 100.0
    return round(raw_shares, 0)


def _rebuild_positions_from_day_profit(
    day_rows: list[list[Any]],
    date_str: str,
    baseline_by_symbol: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    base_map = baseline_by_symbol or {}
    for row in day_rows or []:
        try:
            rate = float(row[1])
            code = str(row[2]).zfill(6)
            name = str(row[3])
            pnl = float(row[4])
        except Exception:
            continue
        if not code.isdigit():
            continue

        base_entry = base_map.get(code) or {}
        base_shares = float(base_entry.get("shares") or 0.0)
        prev_close = _load_bar_close(code, date_str, op="<")

        shares = 0.0
        if abs(rate) >= 0.003 and prev_close > 0:
            raw_shares = (pnl / rate) / prev_close
            if raw_shares > 0:
                shares = _snap_lot_shares(raw_shares, base_shares)
        if shares <= 0 and base_shares > 0:
            shares = round(base_shares, 0)
        if shares <= 0:
            continue

        meta = classify_symbol(code)
        dec = 3 if (meta["asset_type"] == "etf" or (0 < prev_close < 10)) else 2
        close_today = _load_bar_close(code, date_str, op="=")
        if close_today > 0:
            cur_price = round(close_today, dec)
        elif prev_close > 0:
            cur_price = round(prev_close * (1.0 + rate), dec)
        else:
            cur_price = float(base_entry.get("price") or base_entry.get("cost") or 0.0)
        if cur_price <= 0:
            continue

        cur_mv = round(shares * cur_price, 2)
        out.append(
            {
                "symbol": meta["symbol"],
                "market": meta["market"],
                "asset_type": meta["asset_type"],
                "name": name,
                "shares": shares,
                "price": cur_price,
                "market_value": cur_mv,
                "day_pct": round(rate * 100.0, 2),
            }
        )
    return out


def _normalize_mcp_holdings(
    pos_data: Any,
    fund_data: Any,
    accounts_data: dict[str, Any],
    sync_times: list[str],
    account_labels: list[str],
    tool_names: list[str],
    recent_sells: bool = False,
    recent_day_date: str = "",
    recent_day_holdings: list[dict[str, Any]] | None = None,
    recent_day_rows: list[list[Any]] | None = None,
) -> dict[str, Any]:
    if not isinstance(pos_data, dict):
        return {
            "ok": False,
            "reason": "mcp_unexpected_payload",
            "error": f"官方 MCP 股票持仓返回非结构化数据: {str(pos_data)[:180]}",
            "mcp_tools": tool_names,
        }

    ex = pos_data.get("ex_data") if isinstance(pos_data.get("ex_data"), dict) else pos_data
    raw_pos = ex.get("holdings") or ex.get("position") or ex.get("positions") or ex.get("list") or []
    if not isinstance(raw_pos, list):
        raw_pos = []

    positions: list[dict[str, Any]] = []
    for row in raw_pos:
        if isinstance(row, dict):
            parsed = _parse_mcp_position_row(row)
            if parsed is not None:
                positions.append(parsed)

    fund_mv = 0.0
    fund_asset = 0.0
    if isinstance(fund_data, dict):
        for row in fund_data.get("funds") or []:
            if isinstance(row, dict):
                parsed = _parse_mcp_position_row(row)
                if parsed is not None:
                    positions.append(parsed)
                    fund_mv += parsed["market_value"]
        f_acc = fund_data.get("account") or {}
        if isinstance(f_acc, dict):
            fund_asset = _num(f_acc.get("totalAsset") or f_acc.get("asset"))

    upload_str = sync_times[-1] if sync_times else str(ex.get("lastSyncTime") or ex.get("upload_time") or "")
    if upload_str.isdigit() and len(upload_str) >= 10:
        ts = int(upload_str) / (1000.0 if len(upload_str) >= 13 else 1.0)
        upload_str = datetime.fromtimestamp(ts, TZ_CN).strftime("%Y-%m-%d %H:%M:%S")

    stock_asset = _num(ex.get("totalAsset") or ex.get("total_asset"))
    cash = _num(ex.get("availableFunds") or ex.get("money_remain") or ex.get("cash"))
    mv_stock = _num(ex.get("totalMarketValue") or ex.get("total_value"), default=sum(p["market_value"] for p in positions))
    mv_total = round(mv_stock + fund_mv, 2) if (ex.get("totalMarketValue") is not None and fund_mv > 0) else round(mv_stock, 2)
    total_asset = round(stock_asset + (fund_asset or fund_mv), 2) if stock_asset > 0 else round(mv_total + cash, 2)
    denom_asset = total_asset if total_asset > 0 else (mv_total + cash)
    for p in positions:
        mv_i = float(p.get("market_value") or 0.0)
        p["stock_weight_pct"] = round(mv_i / mv_total * 100.0, 1) if mv_total > 0 else 0.0
        if denom_asset > 0:
            p["weight_pct"] = round(mv_i / denom_asset * 100.0, 1)
    cost_total = sum(p["shares"] * p["cost"] for p in positions)
    total_pnl = sum(p["pnl"] for p in positions)
    total_pnl_pct = round(total_pnl / cost_total * 100, 2) if cost_total > 0 else 0.0

    has_any_account = any(bool(accounts_data.get(k)) for k in ("fund_key", "rzrq_fund_key", "manual_id", "fund_id", "cust_id"))
    if not has_any_account or (not positions and total_asset <= 0 and not upload_str):
        return {
            "ok": False,
            "reason": "ledger_not_uploaded",
            "error": "同花顺官方 TZZB MCP 已连通，但投资账本云端尚无持仓上传记录(lastSyncTime为空)；已保护本地持仓表不被覆盖",
            "mcp_tools": tool_names,
        }

    if not positions and recent_day_holdings and not recent_sells:
        baseline = _load_local_baseline()
        base_pos = baseline["by_symbol"]
        rebuilt = _rebuild_positions_from_day_profit(
            recent_day_rows or [],
            recent_day_date,
            baseline_by_symbol=base_pos,
        )
        if rebuilt:
            real_cash = baseline["cash"] if baseline["cash"] > 0 else cash
            mv_rebuilt = round(sum(p["market_value"] for p in rebuilt), 2)
            for p in rebuilt:
                b = base_pos.get(p["symbol"]) or {}
                cost = float(b.get("cost") or 0.0)
                shares = float(p.get("shares") or 0.0)
                p["cost"] = cost
                if cost > 0 and shares > 0:
                    p["pnl"] = round((p["price"] - cost) * shares, 2)
                    p["pnl_pct"] = round((p["price"] / cost - 1) * 100, 2)
                else:
                    p["pnl"] = 0.0
                    p["pnl_pct"] = 0.0
            total_asset_rebuilt = round(mv_rebuilt + real_cash, 2)
            denom = total_asset_rebuilt if total_asset_rebuilt > 0 else mv_rebuilt
            for p in rebuilt:
                p["stock_weight_pct"] = round(p["market_value"] / mv_rebuilt * 100.0, 1) if mv_rebuilt > 0 else 0.0
                p["weight_pct"] = round(p["market_value"] / denom * 100.0, 1) if denom > 0 else 0.0
            cost_total_rebuilt = round(sum(p["shares"] * p["cost"] for p in rebuilt), 2)
            pnl_rebuilt = round(sum(p["pnl"] for p in rebuilt), 2)
            return {
                "ok": True,
                "is_rebuilt": True,
                "source": "同花顺官方MCP·当日盈亏反推(账本未上传)",
                "sync_time": now_cn_str(),
                "upload_time": upload_str,
                "accounts": account_labels,
                "total_asset": total_asset_rebuilt,
                "cash": round(real_cash, 2),
                "market_value": mv_rebuilt,
                "cost_total": cost_total_rebuilt,
                "total_pnl": pnl_rebuilt,
                "total_pnl_pct": round(pnl_rebuilt / cost_total_rebuilt * 100, 2) if cost_total_rebuilt > 0 else 0.0,
                "positions": rebuilt,
                "rebuild_date": recent_day_date,
                "rebuild_note": (
                    f"同花顺账本云端自 {upload_str or '最近上传'} 起无持仓快照，已用 {recent_day_date} 当日盈亏反推校准 {len(rebuilt)} 只持仓"
                ),
                "mcp_tools": tool_names,
            }
        names = "、".join(f"{h.get('name', '')}({h.get('code', '')})" for h in recent_day_holdings[:6])
        return {
            "ok": False,
            "reason": "weekend_clearing_empty",
            "error": (
                f"同花顺官方 TZZB MCP ({upload_str or '最近上传'}) 返回空持仓，"
                f"但 {recent_day_date} 仍有持仓盈亏明细 [{names}]；已拒绝覆盖本地持仓"
            ),
            "upload_time": upload_str,
            "total_asset": total_asset,
            "cash": round(cash, 2),
            "recent_day_date": recent_day_date,
            "recent_day_holdings": recent_day_holdings,
            "mcp_tools": tool_names,
        }

    return {
        "ok": True,
        "source": "同花顺投资账本官方MCP (TZZB)",
        "sync_time": now_cn_str(),
        "upload_time": upload_str,
        "accounts": account_labels,
        "total_asset": total_asset,
        "cash": round(cash, 2),
        "market_value": mv_total,
        "cost_total": round(cost_total, 2),
        "total_pnl": round(total_pnl, 2),
        "total_pnl_pct": total_pnl_pct,
        "positions": positions,
        "mcp_tools": tool_names,
    }


def _unwrap_exc_msg(exc: BaseException) -> tuple[bool, str]:
    cur: BaseException = exc
    while hasattr(cur, "exceptions") and getattr(cur, "exceptions"):
        cur = cur.exceptions[0]
    return isinstance(cur, ReauthRequiredError), f"{type(cur).__name__}: {cur}"


def fetch_tzzb_mcp_positions() -> dict[str, Any]:
    """Fetch holdings through official TZZB MCP endpoint with auto-refreshed OAuth 2.1 tokens."""
    if not _MCP_DEPS_OK:
        return {
            "ok": False,
            "reason": "missing_dependencies",
            "error": f"未安装 MCP OAuth 依赖 ({_MCP_IMPORT_ERR})，跳过官方 MCP 通道",
        }
    storage = FileTokenStorage()
    _refresh_tokens_if_needed(storage, force=False)
    for attempt in range(2):
        try:
            return asyncio.run(_fetch_positions_async())
        except ReauthRequiredError as e:
            if attempt == 0 and _refresh_tokens_if_needed(storage, force=True):
                continue
            return {"ok": False, "reason": "oauth_expired", "error": str(e)}
        except BaseException as e:
            is_reauth, msg = _unwrap_exc_msg(e)
            if is_reauth:
                if attempt == 0 and _refresh_tokens_if_needed(storage, force=True):
                    continue
                return {"ok": False, "reason": "oauth_expired", "error": "同花顺官方 MCP 授权已失效，需重新运行 python server/sync_invest.py login-mcp 授权"}
            return {"ok": False, "reason": "mcp_error", "error": msg}
    return {"ok": False, "reason": "oauth_expired", "error": "同花顺官方 MCP 授权已失效，需重新运行 python server/sync_invest.py login-mcp 授权"}
