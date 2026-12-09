# -*- coding: utf-8 -*-
"""Lightweight SQLite persistence layer for holdings snapshots and daily bars (zero external deps)."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from .env_boot import DB_PATH, ensure_dirs

TZ_CN = timezone(timedelta(hours=8))


def now_cn_str() -> str:
    return datetime.now(TZ_CN).strftime("%Y-%m-%d %H:%M:%S")


class Storage:
    """SQLite database wrapper with WAL mode and schema initialization."""

    def __init__(self, db_path: Path | None = None) -> None:
        ensure_dirs()
        self.db_path = db_path or DB_PATH
        self._init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=20.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS bars_daily (
                    symbol TEXT NOT NULL,
                    market TEXT NOT NULL,
                    trade_date TEXT NOT NULL,
                    open REAL NOT NULL,
                    high REAL NOT NULL,
                    low REAL NOT NULL,
                    close REAL NOT NULL,
                    volume REAL NOT NULL DEFAULT 0,
                    amount REAL NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (symbol, market, trade_date)
                );

                CREATE TABLE IF NOT EXISTS holdings_snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sync_time TEXT NOT NULL,
                    source TEXT NOT NULL,
                    upload_time TEXT,
                    total_asset REAL,
                    cash REAL,
                    market_value REAL,
                    total_pnl REAL,
                    total_pnl_pct REAL,
                    raw_json TEXT
                );

                CREATE TABLE IF NOT EXISTS holdings_items (
                    snapshot_id INTEGER NOT NULL,
                    symbol TEXT NOT NULL,
                    market TEXT NOT NULL,
                    name TEXT NOT NULL,
                    shares REAL NOT NULL,
                    cost REAL NOT NULL,
                    price REAL,
                    market_value REAL,
                    pnl REAL,
                    pnl_pct REAL,
                    day_pct REAL,
                    weight_pct REAL,
                    PRIMARY KEY (snapshot_id, symbol, market)
                );
                """
            )

    def upsert_bar_rows(self, symbol: str, market: str, rows: list[dict[str, Any]]) -> int:
        if not rows:
            return 0
        ts = now_cn_str()
        records = []
        for row in rows:
            d = str(row.get("date") or "")[:10]
            try:
                o = float(row["open"])
                h = float(row["high"])
                l = float(row["low"])
                c = float(row["close"])
                v = float(row.get("volume", 0) or 0)
                a = float(row.get("amount", 0) or 0)
            except (TypeError, ValueError, KeyError):
                continue
            if c <= 0 or h <= 0 or l <= 0:
                continue
            records.append((symbol, market, d, o, h, l, c, v, a, ts))
        if not records:
            return 0
        with self.connect() as conn:
            conn.executemany(
                """
                INSERT INTO bars_daily(symbol, market, trade_date, open, high, low, close, volume, amount, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(symbol, market, trade_date) DO UPDATE SET
                    open=excluded.open,
                    high=excluded.high,
                    low=excluded.low,
                    close=excluded.close,
                    volume=excluded.volume,
                    amount=excluded.amount,
                    updated_at=excluded.updated_at
                """,
                records,
            )
        return len(records)

    def save_holdings_snapshot(self, payload: dict[str, Any]) -> int:
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO holdings_snapshots(
                    sync_time, source, upload_time, total_asset, cash, market_value,
                    total_pnl, total_pnl_pct, raw_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.get("sync_time") or now_cn_str(),
                    payload.get("source", "manual"),
                    payload.get("upload_time"),
                    payload.get("total_asset"),
                    payload.get("cash"),
                    payload.get("market_value"),
                    payload.get("total_pnl"),
                    payload.get("total_pnl_pct"),
                    json.dumps(payload, ensure_ascii=False),
                ),
            )
            snap_id = int(cur.lastrowid)
            items = []
            for p in payload.get("positions", []):
                items.append(
                    (
                        snap_id,
                        str(p["symbol"]),
                        str(p.get("market", "CN")),
                        str(p.get("name", p["symbol"])),
                        float(p.get("shares", 0)),
                        float(p.get("cost", 0)),
                        p.get("price"),
                        p.get("market_value"),
                        p.get("pnl"),
                        p.get("pnl_pct"),
                        p.get("day_pct"),
                        p.get("weight_pct"),
                    )
                )
            if items:
                conn.executemany(
                    """
                    INSERT OR REPLACE INTO holdings_items(
                        snapshot_id, symbol, market, name, shares, cost, price,
                        market_value, pnl, pnl_pct, day_pct, weight_pct
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    items,
                )
        return snap_id

    def get_latest_holdings_snapshot(self) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT raw_json FROM holdings_snapshots ORDER BY id DESC LIMIT 1"
            ).fetchone()
        if not row or not row["raw_json"]:
            return None
        return json.loads(row["raw_json"])
