# -*- coding: utf-8 -*-
"""
太初消费账本 · 账单导入器 v1 (开源脱敏通用版)
=============================================
把微信 / 支付宝官方账单清洗成结构化数据与 SQLite 账本库（供 server/bills_service.py 查询）。

使用前准备：
    1. 将同目录的 config.example.json 复制为 config.json（已加入 .gitignore，绝不提交）；
    2. 在 config.json 中填入你自己的微信/支付宝导出账单路径与分类/别名规则；
    3. 运行：
       python import_bills.py            # 跑全流程并写入 SQLite
       python import_bills.py --dry-run  # 仅试跑统计，不写文件

设计原则：
  1. 规则外置（config.json），改规则不改代码
  2. 三类分流：消费 / 往来借贷 / 中性理财 —— 只有"消费"计入真实消费统计
  3. 别名归一：把不同平台上的同一联系人昵称映射为标准名
  4. 借贷自动配对：跨平台 同金额 ±容差/天数 自动抵销
  5. 全程留痕：每一步均有统计与核对报告
"""

import json
import re
import sqlite3
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

if sys.platform == "win32":
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
CONFIG_PATH = HERE / "config.json"
EXAMPLE_CONFIG_PATH = HERE / "config.example.json"


def load_cfg() -> dict:
    if CONFIG_PATH.exists():
        return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    print(f"[提示] 未找到 {CONFIG_PATH}，请先将 {EXAMPLE_CONFIG_PATH.name} 复制为 config.json 并填入你的账单路径。")
    sys.exit(1)


# ══════════════════════════════════════════════════════════════════
# 一、解析层
# ══════════════════════════════════════════════════════════════════

def parse_wechat(path: str) -> list[dict]:
    """解析微信账单 xlsx。表头通常在第 18 行（索引 17），用订单号去重。"""
    if not path or path.startswith("<") or not Path(path).exists():
        print(f"  [跳过] 微信账单路径未配置或不存在: {path}")
        return []
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    seen_oid = set()
    rows = []
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < 18 or not row or row[0] is None:
            continue
        t = str(row[0])
        if not re.match(r"\d{4}-\d{2}-\d{2}", t):
            continue
        oid = str(row[8] or "").strip()
        if oid and oid in seen_oid:
            continue
        if oid:
            seen_oid.add(oid)
        amt = _to_float(row[5])
        rows.append({
            "平台": "微信",
            "时间": t[:19],
            "类型": str(row[1] or ""),
            "对方": str(row[2] or ""),
            "商品": str(row[3] or ""),
            "收支": str(row[4] or ""),
            "金额": amt,
            "支付方式": str(row[6] or ""),
            "状态": str(row[7] or ""),
            "订单号": oid,
            "商户单号": str(row[9] or ""),
            "备注": str(row[10] or ""),
            "官方分类": "",
        })
    return rows


def parse_alipay(path: str) -> list[dict]:
    """解析支付宝账单 csv（GBK 编码）。"""
    if not path or path.startswith("<") or not Path(path).exists():
        print(f"  [跳过] 支付宝账单路径未配置或不存在: {path}")
        return []
    raw = Path(path).read_bytes().decode("gbk", errors="replace")
    rows = []
    started = False
    for line in raw.splitlines():
        if not started:
            if line.startswith("交易时间,"):
                started = True
            continue
        if not line.strip():
            continue
        p = line.split(",")
        if len(p) < 11:
            continue
        amt = _to_float(p[6])
        if amt == 0 and not re.match(r"[-\d.]", str(p[6] or "0")):
            continue
        rows.append({
            "平台": "支付宝",
            "时间": p[0].strip(),
            "类型": p[1].strip(),
            "对方": p[2].strip(),
            "商品": p[4].strip(),
            "收支": p[5].strip(),
            "金额": amt,
            "支付方式": p[7].strip(),
            "状态": p[8].strip(),
            "订单号": p[9].strip().rstrip("\t"),
            "商户单号": p[10].strip().rstrip("\t") if len(p) > 10 else "",
            "备注": p[11].strip() if len(p) > 11 else "",
            "官方分类": p[1].strip(),
        })
    return rows


def _to_float(v) -> float:
    if v is None:
        return 0.0
    s = str(v).replace("¥", "").replace(",", "").replace("元", "").strip()
    try:
        return float(s)
    except ValueError:
        return 0.0


# ══════════════════════════════════════════════════════════════════
# 二、归类层
# ══════════════════════════════════════════════════════════════════

def normalize_name(name: str, cfg: dict) -> str:
    """按 config.json 中的 别名映射 合并同一联系人不同昵称或脱敏写法。"""
    n = name.strip()
    if not n:
        return n
    alias_map = cfg.get("别名映射", {})
    if n in alias_map:
        return alias_map[n]
    for alias, std in alias_map.items():
        if alias and not alias.startswith("<") and (n.startswith(alias) or alias in n):
            return std
    return n


def classify_category(r: dict, cfg: dict) -> str:
    """按关键词映射到自定义大类。"""
    hay = f"{r['对方']} {r['商品']} {r['备注']}"
    for rule in cfg.get("分类规则", []):
        for kw in rule.get("关键词", []):
            if kw in hay:
                return rule["分类"]
    return r.get("官方分类") or "其他"


def judge_flow(r: dict, cfg: dict) -> str:
    """判定性质：消费 / 收入 / 往来 / 中性。"""
    io = r["收支"]
    party = normalize_name(r["对方"], cfg)
    typ = r["类型"]
    status = r.get("状态", "")
    goods = r.get("商品", "")
    note = r.get("备注", "")
    hay = f"{party} {goods} {note} {status} {typ}"

    exclude_statuses = cfg.get("排除状态关键词", ["全额退款", "退款成功", "对方已退还", "已全额退款", "交易关闭"])
    for kw in exclude_statuses:
        if kw in status:
            return "中性"

    if io == "收入" and ("退款" in typ or "退款" in status or "退款" in goods):
        return "中性"

    for kw in cfg.get("中性关键词", []):
        if kw in r["对方"] or kw in typ:
            return "中性"

    if party in cfg.get("借贷关系人", []):
        return "往来"

    for kw in cfg.get("押金关键词", ["押金", "保证金"]):
        if kw in hay:
            return "中性"

    for kw in cfg.get("机构关键词", []):
        if kw in party:
            return "消费" if io == "支出" else ("收入" if io == "收入" else "中性")

    if typ in cfg.get("往来交易类型", []):
        return "往来"

    if io == "支出":
        return "消费"
    if io == "收入":
        return "收入"
    return "中性" if io == "不计收支" else "其他"


def run_pipeline(wx_rows: list[dict], zfb_rows: list[dict], cfg: dict):
    """主流程：归一 → 判性 → 部分退款处理 → 分类 → 借贷自动配对。"""
    all_rows = wx_rows + zfb_rows
    exclude_statuses = cfg.get("排除状态关键词", ["全额退款", "退款成功", "对方已退还", "已全额退款", "交易关闭"])

    for r in all_rows:
        r["标准对方"] = normalize_name(r["对方"], cfg)
        r["性质"] = judge_flow(r, cfg)
        r["配对状态"] = ""
        r["配对对象"] = ""

        status = r.get("状态", "")
        for kw in exclude_statuses:
            if kw in status:
                r["配对状态"] = f"已排除-{status}"
                break

        part_match = re.search(r"已退款[（\(][¥￥]?([\d.]+)[\)）]", status)
        if part_match and r["性质"] == "消费":
            try:
                ref_amt = float(part_match.group(1))
                orig_amt = r["金额"]
                net_amt = round(orig_amt - ref_amt, 2)
                if net_amt <= 0:
                    r["性质"] = "中性"
                    r["配对状态"] = f"已全额退款剔除(原¥{orig_amt})"
                else:
                    r["金额"] = net_amt
                    r["配对状态"] = f"已扣减退款¥{ref_amt:.2f}"
                    r["备注"] = (r.get("备注") or "") + f" [原付¥{orig_amt:.2f},已退¥{ref_amt:.2f},净¥{net_amt:.2f}]"
            except Exception:
                pass

        r["大类"] = classify_category(r, cfg) if r["性质"] == "消费" else ""

    _pair_debts(all_rows, cfg)
    return all_rows


def _pair_debts(rows: list[dict], cfg: dict):
    """跨平台借贷配对：同金额 ±容差 / ±间隔天数自动抵销。"""
    params = cfg.get("配对参数", {})
    tol = params.get("金额容差", 0.01)
    maxd = params.get("最大间隔天数", 5)
    persons = set(p for p in cfg.get("借贷关系人", []) if p and not p.startswith("<"))

    outs = [r for r in rows if r["性质"] == "往来" and r["收支"] == "支出" and (not persons or r["标准对方"] in persons)]
    ins = [r for r in rows if r["性质"] == "往来" and r["收支"] == "收入" and (not persons or r["标准对方"] in persons)]

    used_in = set()
    for o in outs:
        best = None
        for j, i in enumerate(ins):
            if j in used_in:
                continue
            if abs(i["金额"] - o["金额"]) > tol:
                continue
            d = _days_between(o["时间"], i["时间"])
            if 0 <= d <= maxd:
                best = (j, i, d)
                break
        if best:
            j, i, _ = best
            used_in.add(j)
            o["配对状态"] = "已抵销-借出"
            o["配对对象"] = f"{i['平台']} {i['时间']}"
            i["配对状态"] = "已抵销-收回"
            i["配对对象"] = f"{o['平台']} {o['时间']}"


def _days_between(t1: str, t2: str) -> int:
    try:
        a = datetime.strptime(t1[:19], "%Y-%m-%d %H:%M:%S")
        b = datetime.strptime(t2[:19], "%Y-%m-%d %H:%M:%S")
        return (b - a).days
    except Exception:
        return 999


# ══════════════════════════════════════════════════════════════════
# 三、输出层
# ══════════════════════════════════════════════════════════════════

SCHEMA = """
CREATE TABLE IF NOT EXISTS transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    平台        TEXT,
    时间        TEXT,
    类型        TEXT,
    对方        TEXT,
    标准对方    TEXT,
    商品        TEXT,
    收支        TEXT,
    金额        REAL,
    支付方式    TEXT,
    状态        TEXT,
    订单号      TEXT UNIQUE,
    商户单号    TEXT,
    备注        TEXT,
    官方分类    TEXT,
    性质        TEXT,
    大类        TEXT,
    配对状态    TEXT,
    配对对象    TEXT
);
CREATE INDEX IF NOT EXISTS idx_tx_性质 ON transactions(性质);
CREATE INDEX IF NOT EXISTS idx_tx_时间 ON transactions(时间);
CREATE INDEX IF NOT EXISTS idx_tx_对方 ON transactions(标准对方);

CREATE TABLE IF NOT EXISTS parties (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    标准名      TEXT UNIQUE,
    类型        TEXT,
    评分        INTEGER,
    避雷        INTEGER DEFAULT 0,
    标签        TEXT,
    评价        TEXT
);

CREATE TABLE IF NOT EXISTS meta (
    k TEXT PRIMARY KEY,
    v TEXT
);
"""


def write_sqlite(rows: list[dict], db_path: str):
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    if Path(db_path).exists():
        Path(db_path).unlink()
    con = sqlite3.connect(db_path)
    con.executescript(SCHEMA)
    cols = [
        "平台", "时间", "类型", "对方", "标准对方", "商品", "收支", "金额",
        "支付方式", "状态", "订单号", "商户单号", "备注", "官方分类",
        "性质", "大类", "配对状态", "配对对象",
    ]
    ph = ",".join("?" * len(cols))
    n = 0
    for r in rows:
        try:
            con.execute(f"INSERT INTO transactions ({','.join(cols)}) VALUES ({ph})", [r.get(c, "") for c in cols])
            n += 1
        except sqlite3.IntegrityError:
            pass
    parties = defaultdict(lambda: {"类型": "商家", "n": 0, "sum": 0.0})
    for r in rows:
        if r["性质"] == "消费" and r["标准对方"]:
            p = parties[r["标准对方"]]
            p["n"] += 1
            p["sum"] += r["金额"]
    for name, p in parties.items():
        con.execute("INSERT OR IGNORE INTO parties (标准名,类型) VALUES (?,?)", (name, p["类型"]))
    con.execute("INSERT OR REPLACE INTO meta (k,v) VALUES ('导入时间',?)", (datetime.now().strftime("%Y-%m-%d %H:%M:%S"),))
    con.execute("INSERT OR REPLACE INTO meta (k,v) VALUES ('记录数',?)", (str(n),))
    con.commit()
    con.close()
    return n


def write_clean_csv(rows: list[dict], path: str):
    import csv
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    cols = ["平台", "时间", "性质", "收支", "金额", "标准对方", "对方", "商品", "大类", "类型", "支付方式", "配对状态", "备注"]
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for r in sorted(rows, key=lambda x: x["时间"], reverse=True):
            w.writerow([r.get(c, "") for c in cols])


def write_debt_csv(rows: list[dict], path: str):
    import csv
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    cols = ["平台", "时间", "收支", "金额", "标准对方", "类型", "配对状态", "配对对象"]
    debt = [r for r in rows if r["性质"] == "往来"]
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for r in sorted(debt, key=lambda x: x["时间"], reverse=True):
            w.writerow([r.get(c, "") for c in cols])


def build_report(rows: list[dict], cfg: dict) -> str:
    by_nature = defaultdict(lambda: [0, 0.0])
    for r in rows:
        by_nature[r["性质"]][0] += 1
        by_nature[r["性质"]][1] += r["金额"]

    xf = [r for r in rows if r["性质"] == "消费"]
    xf_sum = sum(r["金额"] for r in xf)

    cat = defaultdict(lambda: [0, 0.0])
    for r in xf:
        cat[r["大类"]][0] += 1
        cat[r["大类"]][1] += r["金额"]

    mer = defaultdict(lambda: [0, 0.0])
    for r in xf:
        mer[r["标准对方"]][0] += 1
        mer[r["标准对方"]][1] += r["金额"]

    debt_persons = set(p for p in cfg.get("借贷关系人", []) if p and not p.startswith("<"))
    debt_rows = [r for r in rows if r["性质"] == "往来" and (not debt_persons or r["标准对方"] in debt_persons)]
    d_out = sum(r["金额"] for r in debt_rows if r["收支"] == "支出")
    d_in = sum(r["金额"] for r in debt_rows if r["收支"] == "收入")

    L = [
        "# 账单导入器 · 校验报告\n",
        f"**生成时间**：{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n",
        "## 一、总记录\n",
        f"- 总记录数：**{len(rows)}** 笔",
        f"- 微信：{sum(1 for r in rows if r['平台'] == '微信')} 笔",
        f"- 支付宝：{sum(1 for r in rows if r['平台'] == '支付宝')} 笔\n",
        "## 二、三类分流（核心）\n",
        "| 性质 | 笔数 | 金额 |",
        "|---|---|---|",
    ]
    for k in ("消费", "收入", "往来", "中性", "其他"):
        if k in by_nature:
            n, s = by_nature[k]
            L.append(f"| {k} | {n} | ¥{s:,.2f} |")
    L.append("")
    L.append(f"> **真实消费支出：¥{xf_sum:,.2f}**\n")
    L.append("## 三、消费大类分布\n| 大类 | 笔数 | 金额 |\n|---|---|---|")
    for k, (n, s) in sorted(cat.items(), key=lambda x: -x[1][1]):
        L.append(f"| {k} | {n} | ¥{s:,.2f} |")
    L.append("")
    L.append("## 四、消费商户 TOP20\n| 商户 | 笔数 | 金额 |\n|---|---|---|")
    for k, (n, s) in sorted(mer.items(), key=lambda x: -x[1][1])[:20]:
        L.append(f"| {k} | {n} | ¥{s:,.2f} |")
    L.append("")
    L.append("## 五、借贷往来\n")
    L.append(f"- 借出合计：**¥{d_out:,.2f}**")
    L.append(f"- 收回合计：**¥{d_in:,.2f}**")
    L.append(f"- 净借出（未还）：**¥{d_out - d_in:,.2f}**\n")
    paired = [r for r in debt_rows if r["配对状态"]]
    L.append(f"- 已自动配对抵销：{len(paired)} 笔\n")
    neutral = [r for r in rows if r["性质"] == "中性"]
    L.append("## 六、中性/理财（已排除）\n")
    L.append(f"- 共 {len(neutral)} 笔，¥{sum(r['金额'] for r in neutral):,.2f}\n")
    return "\n".join(L)


def main():
    cfg = load_cfg()
    dry = "--dry-run" in sys.argv
    print("=" * 64)
    print("太初消费账本 · 账单导入器 v1")
    print("=" * 64)

    print("\n[1/4] 解析账单...")
    src = cfg.get("数据源", {})
    wx = parse_wechat(src.get("微信", ""))
    zfb = parse_alipay(src.get("支付宝", ""))
    print(f"  微信 {len(wx)} 笔 / 支付宝 {len(zfb)} 笔")

    print("\n[2/4] 归类分流...")
    rows = run_pipeline(wx, zfb, cfg)
    stat = defaultdict(int)
    for r in rows:
        stat[r["性质"]] += 1
    for k, v in stat.items():
        print(f"  {k}: {v} 笔")

    print("\n[3/4] 生成输出...")
    if dry:
        print("  (dry-run，不写文件)")
    else:
        out = cfg.get("输出", {})
        db_out = out.get("数据库", str(HERE.parent / "bills.db"))
        clean_csv = out.get("干净流水CSV", str(HERE.parent / "bills_clean.csv"))
        debt_csv = out.get("往来明细CSV", str(HERE.parent / "bills_debt.csv"))
        report_md = out.get("校验报告", str(HERE.parent / "bills_report.md"))

        n = write_sqlite(rows, db_out)
        print(f"  ✅ SQLite: {n} 笔 → {db_out}")
        write_clean_csv(rows, clean_csv)
        print(f"  ✅ 干净流水: {clean_csv}")
        write_debt_csv(rows, debt_csv)
        print(f"  ✅ 往来明细: {debt_csv}")
        Path(report_md).parent.mkdir(parents=True, exist_ok=True)
        Path(report_md).write_text(build_report(rows, cfg), encoding="utf-8")
        print(f"  ✅ 校验报告: {report_md}")

    print("\n[4/4] 核心指标")
    xf = [r for r in rows if r["性质"] == "消费"]
    print(f"  真实消费支出: ¥{sum(r['金额'] for r in xf):,.2f}")
    print("\n完成。")


if __name__ == "__main__":
    main()
