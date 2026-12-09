# -*- coding: utf-8 -*-
"""
太初消费账本后端服务 (bills_service.py)
支持双模式运行：
1. 若存在本地 SQLite 账本（可通过 TAICHU_BILLS_DB 环境变量或仓库内 bills.db 指定），直接查询聚合与落库评分；
2. 若尚未导入本地账本数据库，自动降级读写 JSON 快照（bills_cache.json / bills_daily.js），确保开箱即可体验打分与避雷功能。
"""

import json
import os
import sqlite3
import sys
from pathlib import Path

if sys.platform == "win32":
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent.parent
SERVER_DIR = Path(__file__).resolve().parent
CACHE_FILE = SERVER_DIR / "bills_cache.json"
OFFLINE_JS_FILE = BASE_DIR / "0.资料" / "3.财务理财" / "bills_daily.js"

# 往来对账主联系人占位配置（可通过环境变量 TAICHU_LOAN_PEER 指定实际标准对方名）
LOAN_PEER = os.environ.get("TAICHU_LOAN_PEER", "<LOAN_COUNTERPARTY>").strip()


def get_db_path():
    env_db = os.environ.get("TAICHU_BILLS_DB", "").strip()
    candidates = [
        Path(env_db) if env_db else None,
        BASE_DIR / "0.资料" / "3.财务理财" / "个人消费账本" / "bills.db",
        BASE_DIR / "0.资料" / "3.财务理财" / "个人消费账本" / "账本.db",
        BASE_DIR / "0.资料" / "bills.db",
    ]
    for p in candidates:
        if p and p.exists():
            return str(p)
    return ""


def load_json_fallback():
    if CACHE_FILE.exists():
        return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    if OFFLINE_JS_FILE.exists():
        raw = OFFLINE_JS_FILE.read_text(encoding="utf-8")
        idx = raw.find("{")
        r_idx = raw.rfind("}")
        if idx >= 0 and r_idx > idx:
            return json.loads(raw[idx:r_idx + 1])
    return {"ok": True, "db_path": "demo_bills.sqlite", "overview": {}, "parties": [], "recent_transactions": []}


def get_summary_from_sqlite(db_path: str):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    # 1. 核心性质分流（消费 / 往来 / 中性）
    c.execute("SELECT 性质, count(*) as cnt, sum(金额) as total FROM transactions GROUP BY 性质;")
    nature_map = {}
    for r in c.fetchall():
        nature_map[r["性质"]] = {"count": r["cnt"], "amount": round(r["total"] or 0.0, 2)}

    real_spend = nature_map.get("消费", {"count": 0, "amount": 0.0})
    transfers = nature_map.get("往来", {"count": 0, "amount": 0.0})
    neutrals = nature_map.get("中性", {"count": 0, "amount": 0.0})

    # 2. 消费大类排行
    c.execute("""
        SELECT 大类, count(*) as cnt, round(sum(金额), 2) as total
        FROM transactions
        WHERE 性质='消费'
        GROUP BY 大类
        ORDER BY total DESC;
    """)
    total_spend_val = real_spend["amount"] if real_spend["amount"] > 0 else 1.0
    categories = []
    for r in c.fetchall():
        categories.append({
            "name": r["大类"] or "其他",
            "count": r["cnt"],
            "amount": r["total"],
            "pct": round((r["total"] / total_spend_val) * 100, 1),
        })

    # 3. 个人往来借贷台账（按 TAICHU_LOAN_PEER 过滤；未配置时汇总全部往来）
    if LOAN_PEER and not LOAN_PEER.startswith("<"):
        c.execute("SELECT count(*) as cnt, sum(金额) as total FROM transactions WHERE 标准对方=? AND 收支='支出';", (LOAN_PEER,))
        row_borrowed = c.fetchone()
        c.execute("SELECT count(*) as cnt, sum(金额) as total FROM transactions WHERE 标准对方=? AND 收支='收入';", (LOAN_PEER,))
        row_returned = c.fetchone()
        c.execute(
            "SELECT 时间, 平台, 收支, 金额, 备注, 配对状态 FROM transactions WHERE 标准对方=? ORDER BY 时间 DESC LIMIT 12;",
            (LOAN_PEER,),
        )
        loan_rows = c.fetchall()
    else:
        c.execute("SELECT count(*) as cnt, sum(金额) as total FROM transactions WHERE 性质='往来' AND 收支='支出';")
        row_borrowed = c.fetchone()
        c.execute("SELECT count(*) as cnt, sum(金额) as total FROM transactions WHERE 性质='往来' AND 收支='收入';")
        row_returned = c.fetchone()
        c.execute("SELECT 时间, 平台, 收支, 金额, 备注, 配对状态 FROM transactions WHERE 性质='往来' ORDER BY 时间 DESC LIMIT 12;")
        loan_rows = c.fetchall()

    borrowed_amt = round(row_borrowed["total"] or 0.0, 2)
    borrowed_cnt = row_borrowed["cnt"] or 0
    returned_amt = round(row_returned["total"] or 0.0, 2)
    returned_cnt = row_returned["cnt"] or 0
    net_loan = round(borrowed_amt - returned_amt, 2)

    recent_loans = [
        {
            "time": r["时间"],
            "platform": r["平台"],
            "direction": r["收支"],
            "amount": r["金额"],
            "note": r["备注"] or "",
            "matched": r["配对状态"] or "",
        }
        for r in loan_rows
    ]

    # 4. 商户与主体列表
    c.execute("""
        SELECT p.id, p.标准名, p.类型, p.评分, p.避雷, p.标签, p.评价,
               COALESCE(t.cnt, 0) as cnt, COALESCE(t.total_amt, 0.0) as total_amt
        FROM parties p
        LEFT JOIN (
            SELECT 标准对方, count(*) as cnt, round(sum(金额), 2) as total_amt
            FROM transactions
            WHERE 性质='消费'
            GROUP BY 标准对方
        ) t ON p.标准名 = t.标准对方
        WHERE t.cnt > 0 OR p.避雷 = 1 OR p.评分 IS NOT NULL
        ORDER BY p.避雷 DESC, t.total_amt DESC, t.cnt DESC;
    """)
    parties = [
        {
            "id": r["id"],
            "name": r["标准名"],
            "type": r["类型"] or "商家",
            "rating": r["评分"],
            "avoid": int(r["避雷"] or 0),
            "tag": r["标签"] or "",
            "comment": r["评价"] or "",
            "count": r["cnt"],
            "amount": r["total_amt"],
        }
        for r in c.fetchall()
    ]

    # 5. 最近真实消费流水
    c.execute("""
        SELECT 时间, 平台, 标准对方, 商品, 金额, 大类, 备注
        FROM transactions
        WHERE 性质='消费'
        ORDER BY 时间 DESC
        LIMIT 15;
    """)
    recent_tx = [
        {
            "time": r["时间"],
            "platform": r["平台"],
            "party": r["标准对方"],
            "item": r["商品"],
            "amount": r["金额"],
            "category": r["大类"],
            "note": r["备注"] or "",
        }
        for r in c.fetchall()
    ]

    conn.close()
    return {
        "ok": True,
        "db_path": os.path.basename(db_path),
        "overview": {
            "real_spend": real_spend,
            "transfers": transfers,
            "neutrals": neutrals,
            "categories": categories,
        },
        "loan_peer": {
            "borrowed": {"count": borrowed_cnt, "amount": borrowed_amt},
            "returned": {"count": returned_cnt, "amount": returned_amt},
            "net_unpaid": net_loan,
            "recent": recent_loans,
        },
        "parties": parties,
        "recent_transactions": recent_tx,
    }


def get_summary():
    db_path = get_db_path()
    if db_path:
        return get_summary_from_sqlite(db_path)
    return load_json_fallback()


def update_party(payload):
    party_id = payload.get("id")
    name = payload.get("name")
    rating = payload.get("rating")
    avoid = 1 if payload.get("avoid") in [1, True, "1", "true"] else 0
    tag = payload.get("tag", "")
    comment = payload.get("comment", "")

    db_path = get_db_path()
    if not db_path:
        data = load_json_fallback()
        for p in data.get("parties", []):
            if (party_id and str(p.get("id")) == str(party_id)) or (name and p.get("name") == name):
                p["rating"] = rating
                p["avoid"] = avoid
                p["tag"] = tag
                p["comment"] = comment
                return {"ok": True, "msg": "商户评分与避雷状态已更新至本地快照"}, data
        return {"ok": False, "error": "未找到对应商户"}, data

    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    if party_id:
        c.execute("UPDATE parties SET 评分=?, 避雷=?, 标签=?, 评价=? WHERE id=?;", (rating, avoid, tag, comment, party_id))
    elif name:
        c.execute("UPDATE parties SET 评分=?, 避雷=?, 标签=?, 评价=? WHERE 标准名=?;", (rating, avoid, tag, comment, name))
    else:
        conn.close()
        return {"ok": False, "error": "未提供商户 id 或名称"}, None

    conn.commit()
    conn.close()
    return {"ok": True, "msg": "商户评分与避雷状态已写入 SQLite 账本"}, None


def write_caches(summary_obj, update_offline_js=True):
    out_str = json.dumps(summary_obj, ensure_ascii=False)
    try:
        CACHE_FILE.write_text(out_str, encoding="utf-8")
    except Exception:
        pass
    if not update_offline_js:
        return
    try:
        OFFLINE_JS_FILE.parent.mkdir(parents=True, exist_ok=True)
        OFFLINE_JS_FILE.write_text(
            "/* 太初工作台 · 消费账本本地离线快照 (由 bills_service.py 生成) */\n"
            + "window.TAICHU_BILLS_DATA = "
            + out_str
            + ";\n",
            encoding="utf-8",
        )
    except Exception:
        pass


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "summary"
    if cmd == "summary":
        res = get_summary()
        print(json.dumps(res, ensure_ascii=False))
        write_caches(res, update_offline_js=bool(get_db_path()))
    elif cmd == "update_party":
        raw_in = sys.argv[2] if len(sys.argv) > 2 else sys.stdin.read().strip()
        if not raw_in:
            print(json.dumps({"ok": False, "error": "缺少 payload 参数"}, ensure_ascii=False))
            sys.exit(1)
        try:
            payload = json.loads(raw_in)
            res, fallback_data = update_party(payload)
            if res.get("ok"):
                new_summary = fallback_data if fallback_data is not None else get_summary()
                write_caches(new_summary)
            print(json.dumps(res, ensure_ascii=False))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
