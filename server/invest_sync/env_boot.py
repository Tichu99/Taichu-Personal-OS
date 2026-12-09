# -*- coding: utf-8 -*-
"""Runtime bootstrap: UTF-8 I/O, optional site-dir, and sanitized relative workspace paths."""

from __future__ import annotations

import os
import site
import sys
from pathlib import Path


def bootstrap_runtime() -> None:
    """Configure UTF-8 streams and optional third-party site-packages directory."""
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        if stream is not None and hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass

    deps_env = os.environ.get("INVEST_DEPS_DIR", "").strip()
    if deps_env and not deps_env.startswith("<"):
        deps_dir = Path(deps_env)
        if deps_dir.is_dir() and str(deps_dir) not in sys.path:
            site.addsitedir(str(deps_dir))


bootstrap_runtime()

MODULE_DIR = Path(__file__).resolve().parent
SERVER_DIR = MODULE_DIR.parent
REPO_ROOT = SERVER_DIR.parent
TAICHU_FINANCE_DIR = REPO_ROOT / "0.资料" / "3.财务理财"

DATA_DIR = MODULE_DIR / "data"
BACKUPS_DIR = MODULE_DIR / "backups"
IMPORTS_DIR = MODULE_DIR / "imports"
IMPORTS_PROCESSED_DIR = IMPORTS_DIR / "processed"
SECRETS_DIR = MODULE_DIR / ".secrets"

HOLDINGS_MD = Path(os.environ.get("TAICHU_HOLDINGS_MD", "").strip() or (MODULE_DIR / "持仓数据.md"))
HOLDINGS_JSON = DATA_DIR / "holdings.json"
WATCHLIST_THS_JSON = DATA_DIR / "watchlist_ths.json"
DB_PATH = DATA_DIR / "invest_sync.db"
THS_STATE_JSON = SECRETS_DIR / "ths_state.json"
TZZB_OAUTH_JSON = SECRETS_DIR / "tzzb_mcp_oauth.json"

# 本地客户端自选股文件（占位符路径，按需通过环境变量覆盖）
_ths_self_env = os.environ.get("THS_SELFSTOCK_PATH", "").strip()
LOCAL_THS_SELFSTOCK = Path(_ths_self_env) if (_ths_self_env and not _ths_self_env.startswith("<")) else Path("<PATH_TO_THS_SELFSTOCK_JSON>")

_zxg_env = os.environ.get("BROKER_ZXG_PATH", "").strip()
LOCAL_BROKER_ZXG = Path(_zxg_env) if (_zxg_env and not _zxg_env.startswith("<")) else Path("<PATH_TO_BROKER_ZXG_BLK>")


def ensure_dirs() -> None:
    """Ensure runtime workspace subdirectories exist."""
    for d in (
        DATA_DIR,
        BACKUPS_DIR,
        IMPORTS_DIR,
        IMPORTS_PROCESSED_DIR,
        SECRETS_DIR,
        TAICHU_FINANCE_DIR,
    ):
        d.mkdir(parents=True, exist_ok=True)
