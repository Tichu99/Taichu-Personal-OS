# -*- coding: utf-8 -*-
"""
太初的工作台 · 独自全景档案 Excel 动态萃取与离线数据包生成器 (extract_duzi.py)
功能：
1. 读取个人档案 Excel（支持通过环境变量 PERSONAL_ARCHIVE_XLSX 指定路径，或放置于 0.资料/1.独自档案/personal_archive.xlsx）；
2. 自动解析 [工资明细]、[花费]、[计划明细] 工作表，核算年度汇总、大宗支出明细与往来台账；
3. 支持通过 0.资料/1.独自档案/duzi_static.local.json（已加入 .gitignore）覆写静态生活智库底座；
4. 输出 0.资料/1.独自档案/duzi_data.json 与离线直读脚本 0.资料/1.独自档案/duzi_data.js；
   若未配置本地 Excel 原件，则自动保留仓库自带的演示快照数据。
"""

import json
import os
import sys
from datetime import date, datetime

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DUZI_DIR = os.path.join(BASE_DIR, "0.资料", "1.独自档案")
ENV_XLSX = os.environ.get("PERSONAL_ARCHIVE_XLSX", "").strip()
PRIMARY_XLSX = ENV_XLSX or os.path.join(DUZI_DIR, "personal_archive.xlsx")
FALLBACK_XLSX = os.path.join(BASE_DIR, "0.资料", "personal_archive.xlsx")
STATIC_LOCAL_FILE = os.path.join(DUZI_DIR, "duzi_static.local.json")
OUT_JSON = os.path.join(DUZI_DIR, "duzi_data.json")
OUT_JS = os.path.join(DUZI_DIR, "duzi_data.js")

# 静态智库默认占位底座（可在 duzi_static.local.json 中覆盖为个人真实配置）
DEFAULT_STATIC_KNOWLEDGE = {
    "trips": [
        {
            "name": "<DEMO_TRIP_1> (示例出行)",
            "date": "2025.07",
            "total_cost": 580.0,
            "days": "2天",
            "destination": "<DESTINATION_CITY_1>",
            "highlights": "示例行程亮点描述，可在 duzi_static.local.json 中替换为你的真实行程",
            "breakdown": [
                {"item": "拼车交通", "amount": 220.0},
                {"item": "住宿餐饮", "amount": 360.0},
            ],
        },
        {
            "name": "<DEMO_TRIP_2> (示例出行)",
            "date": "2026.04",
            "total_cost": 1250.0,
            "days": "3天",
            "destination": "<DESTINATION_CITY_2>",
            "highlights": "示例行程亮点描述",
            "breakdown": [
                {"item": "高铁二等座", "amount": 550.0},
                {"item": "青旅食宿", "amount": 700.0},
            ],
        },
    ],
    "payments": [
        {
            "name": "合租房租 / 居住固定开销 (示例)",
            "amount": 1200.0,
            "cycle": "每月固定扣款",
            "bank": "<YOUR_BANK_NAME> (尾号 <LAST4>)",
            "status": "按月正常扣缴",
            "note": "请在 duzi_static.local.json 中填写你自己的固定扣款账户",
        },
        {
            "name": "稳健定投储备金 (示例)",
            "amount": 800.0,
            "cycle": "每月定期存入",
            "bank": "<YOUR_SAVINGS_ACCOUNT>",
            "status": "长期稳健安全垫",
            "note": "每月小额定投储备金示例",
        },
    ],
    "daily_cost": {
        "annual_total": 19800,
        "monthly_avg": 1650,
        "workday_daily": 45.0,
        "weekend_daily": 80.0,
        "breakdown": [
            {"item": "日常三餐与果蔬茶饮", "work": 30.0, "weekend": 50.0, "annual": 12000.0, "note": "示例分类"},
            {"item": "地铁公交与单车通勤", "work": 7.0, "weekend": 10.0, "annual": 2400.0, "note": "示例分类"},
            {"item": "宽带通讯与数字订阅", "work": 5.0, "weekend": 5.0, "annual": 1800.0, "note": "示例分类"},
            {"item": "运动健身与日用杂项", "work": 3.0, "weekend": 15.0, "annual": 3600.0, "note": "示例分类"},
        ],
    },
    "travel_guide": {
        "title": "出行与证件核对清单模板 (示例)",
        "checklist": [
            {"item": "1. 身份证 / 护照及有效签注", "status": "必备", "desc": "出行前确认证件在有效期内并核对车票/航班订单"},
            {"item": "2. 移动电源与通讯流量包", "status": "必备", "desc": "可在 duzi_static.local.json 自定义清单项"},
            {"item": "3. 常用应急药包与雨具", "status": "推荐", "desc": "跨城出行备齐基础日用品"},
        ],
        "tips": "此为通用出行清单模板，请在 duzi_static.local.json 中按个人需求定制。",
    },
    "broadband": [
        {"carrier": "<CARRIER_A> (示例)", "package": "1000M 千兆套餐", "monthly_fee": 99, "features": "低延迟主力线路示例", "score": "★★★★☆"},
        {"carrier": "<CARRIER_B> (示例)", "package": "500M 备选套餐", "monthly_fee": 79, "features": "高性价比备选示例", "score": "★★★★☆"},
    ],
    "joint_fund": {
        "total_pool": 55000.0,
        "accounts": [
            {"name": "🛡️ 应急安全垫底仓 (货币/定存)", "balance": 30000.0, "ratio": "54.5%", "purpose": "覆盖约 10 个月刚性房租与生活费安全垫"},
            {"name": "📈 跨资产 ETF 组合 (<YOUR_BROKER>)", "balance": 25000.0, "ratio": "45.5%", "purpose": "宽基 + 科技 + 黄金小额定投长期复利"},
        ],
        "rule": "三仓配置原则：生活应急金 + 核心稳健资产 + 卫星进攻仓位严格分离。",
    },
    "career_level": {
        "current_level": "<CURRENT_ROLE_LEVEL> (示例)",
        "target_level": "<TARGET_ROLE_LEVEL> (示例)",
        "monthly_base_diff": "+¥1,200 / 月 (示例)",
        "annual_impact": "+¥16,000 / 年 (示例)",
        "core_criteria": [
            "主导核心项目架构演进与标准化沉淀",
            "落地可复用的自动化工程工具链",
            "输出高质量复盘文档与技术资产",
        ],
    },
    "rates": [
        {"name": "货币基金 / 现金宝参考", "rate": "~1.65%", "daily_10k": "约 0.45 元", "features": "T+0 灵活取用 · 零回撤底仓"},
        {"name": "国债逆回购 (月末/季末参考)", "rate": "~2.20%", "daily_10k": "约 0.60 元", "features": "证券账户闲置资金短期增厚收益"},
    ],
}


def load_static_knowledge():
    if os.path.exists(STATIC_LOCAL_FILE):
        try:
            with open(STATIC_LOCAL_FILE, "r", encoding="utf-8") as f:
                custom = json.load(f)
            merged = dict(DEFAULT_STATIC_KNOWLEDGE)
            merged.update(custom)
            return merged
        except Exception as exc:
            print(f"[警告] 读取 {STATIC_LOCAL_FILE} 失败，改用默认占位配置: {exc}")
    return dict(DEFAULT_STATIC_KNOWLEDGE)


def fnum(val):
    if val is None or val == "":
        return 0.0
    try:
        return round(float(val), 2)
    except Exception:
        return 0.0


def fmt_date(val, default_str="历年台账"):
    if isinstance(val, (datetime, date)):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, str) and val.strip():
        return val.strip()
    return default_str


def infer_expense_cat(item_name, raw_cat):
    if raw_cat and isinstance(raw_cat, str) and not raw_cat.startswith("202"):
        return raw_cat.strip()
    s = str(item_name)
    if any(k in s for k in ["电脑", "手机", "电瓶车", "WPS", "硬件", "数码", "显示器"]):
        return "数码/装备"
    if any(k in s for k in ["出游", "旅行", "机票", "酒店"]):
        return "旅行探索"
    if any(k in s for k in ["家庭", "养老", "生日", "黄金", "房贷", "租房"]):
        return "家庭/居住"
    if any(k in s for k in ["考证", "课程", "书籍", "学习"]):
        return "技能自我投资"
    if any(k in s for k in ["医", "体检", "牙"]):
        return "医疗健康"
    return "生活大宗"


def extract_duzi():
    xlsx = PRIMARY_XLSX if os.path.exists(PRIMARY_XLSX) else FALLBACK_XLSX
    if not os.path.exists(xlsx):
        print(f"[Info] 未设置 PERSONAL_ARCHIVE_XLSX 且未找到本地档案 Excel ({xlsx})，保留当前快照: {OUT_JSON}")
        return None

    try:
        import openpyxl
    except ImportError:
        print("[提示] 缺少 openpyxl 依赖，请先执行: pip install openpyxl")
        return None

    wb = openpyxl.load_workbook(xlsx, data_only=True, read_only=True)

    # 1. 解析 [工资明细]
    ws_sal = wb["工资明细"]
    monthly_salaries = []
    cur_year = int(os.environ.get("PERSONAL_ARCHIVE_START_YEAR", "2024"))
    prev_month = None
    excel_total_pre = 0.0
    excel_total_net = 0.0

    for idx, r in enumerate(ws_sal.iter_rows(values_only=True), 1):
        if idx == 1 and r[1] is not None:
            excel_total_pre = fnum(r[1])
            continue
        if idx == 2 and r[1] is not None:
            excel_total_net = fnum(r[1])

        m_val = r[2] if len(r) > 2 else None
        pre_val = r[3] if len(r) > 3 else None

        if isinstance(m_val, (int, float)) and 1 <= int(m_val) <= 12:
            m_int = int(m_val)
            if prev_month is not None and m_int < prev_month:
                cur_year += 1
            prev_month = m_int

            if pre_val is not None and fnum(pre_val) > 0:
                total_pre = fnum(pre_val)
                base_sal = fnum(r[4] if len(r) > 4 else 0)
                perf_sal = fnum(r[16] if (len(r) > 16 and r[16] is not None) else (r[5] if len(r) > 5 else 0))
                allowance = round(fnum(r[6] if len(r) > 6 else 0) + fnum(r[7] if len(r) > 7 else 0), 2)
                bonus = fnum(r[8] if len(r) > 8 else 0)
                insurance = fnum(r[10] if len(r) > 10 else 0)
                tax = abs(fnum(r[11] if len(r) > 11 else 0))
                net_take = fnum(r[22] if len(r) > 22 else 0)

                monthly_salaries.append({
                    "year": str(cur_year),
                    "month": m_int,
                    "month_str": f"{cur_year}-{m_int:02d}",
                    "total_pre_tax": total_pre,
                    "base_salary": base_sal,
                    "perf_salary": perf_sal,
                    "allowance": allowance,
                    "bonus": bonus,
                    "insurance": insurance,
                    "tax": tax,
                    "net_takehome": net_take,
                })

    years_map = {}
    for item in monthly_salaries:
        y = item["year"]
        if y not in years_map:
            years_map[y] = {"year": y, "months_count": 0, "pre_tax": 0.0, "net_takehome": 0.0, "bonus": 0.0}
        ym = years_map[y]
        ym["months_count"] += 1
        ym["pre_tax"] = round(ym["pre_tax"] + item["total_pre_tax"], 2)
        ym["net_takehome"] = round(ym["net_takehome"] + item["net_takehome"], 2)
        ym["bonus"] = round(ym["bonus"] + item["bonus"], 2)

    year_summary = []
    for y in sorted(years_map.keys()):
        ym = years_map[y]
        ym["avg_monthly_net"] = round(ym["net_takehome"] / max(1, ym["months_count"]), 2)
        year_summary.append(ym)

    calc_pre = round(sum(x["total_pre_tax"] for x in monthly_salaries), 2)
    calc_net = round(sum(x["net_takehome"] for x in monthly_salaries), 2)
    calc_bonus = round(sum(x["bonus"] for x in monthly_salaries), 2)
    first_m = monthly_salaries[0]["month_str"].replace("-", ".") if monthly_salaries else "2024.01"
    last_m = monthly_salaries[-1]["month_str"].replace("-", ".") if monthly_salaries else "2026.12"

    macro_summary = {
        "total_pre_tax": excel_total_pre or calc_pre,
        "total_net_takehome": excel_total_net or calc_net,
        "total_bonus": calc_bonus,
        "months_count": len(monthly_salaries),
        "period": f"{first_m} ~ {last_m}",
    }

    # 2. 解析 [花费]（大宗支出 + 借款台账）
    ws_exp = wb["花费"]
    large_expenses = []
    debts = []
    last_cat = None
    large_total_cell = None

    for idx, r in enumerate(ws_exp.iter_rows(values_only=True), 1):
        if idx == 3 and len(r) > 4 and r[4] is not None:
            large_total_cell = round(float(r[4]), 2)
        if idx >= 3:
            c5 = r[5] if len(r) > 5 else None
            c6 = r[6] if len(r) > 6 else None
            c7 = r[7] if len(r) > 7 else None
            if isinstance(c5, str) and c5.strip():
                last_cat = c5.strip()
            if c6 is not None and c7 is not None and isinstance(c7, (int, float)):
                dt_str = fmt_date(c5, "历年汇总") if isinstance(c5, (datetime, date)) else "历年台账"
                cat_str = infer_expense_cat(c6, None if isinstance(c5, (datetime, date)) else last_cat)
                large_expenses.append({
                    "date": dt_str,
                    "item": str(c6).strip(),
                    "amount": round(float(c7), 2),
                    "category": cat_str,
                })

            who = r[10] if len(r) > 10 else None
            amt = r[11] if len(r) > 11 else None
            if who and isinstance(amt, (int, float)):
                purpose = str(r[12] or "周转").strip() + ("周转" if len(str(r[12] or "")) <= 2 else "")
                rec = fnum(r[13] if len(r) > 13 else 0)
                bal = fnum(r[14] if len(r) > 14 else (amt - rec))
                debts.append({
                    "who": str(who).strip(),
                    "amount": fnum(amt),
                    "purpose": purpose,
                    "status": "已结清" if bal <= 0 else "待还款",
                    "recovered": rec,
                    "balance": bal,
                })

    if large_total_cell is None:
        large_total_cell = round(sum(x["amount"] for x in large_expenses), 2)

    # 3. 解析 [计划明细]
    ws_plan = wb["计划明细"]
    plans = []
    for idx, r in enumerate(ws_plan.iter_rows(values_only=True), 1):
        if idx == 1:
            continue
        if r[0] and r[1]:
            w = float(r[2] or 0)
            prog_raw = float(r[7] or 0)
            prog_pct = int(round(prog_raw * 100)) if 0 < prog_raw <= 1.0 else int(round(prog_raw))
            plans.append({
                "category": str(r[0]).strip(),
                "title": str(r[1]).strip(),
                "weight": w,
                "weight_pct": f"{int(round(w * 100))}%",
                "start": fmt_date(r[3], "2026-01"),
                "end": fmt_date(r[4], "长期"),
                "span_months": str(round(float(r[5]), 1)) if isinstance(r[5], (int, float)) else "",
                "progress": prog_pct,
                "status": str(r[9] or ("进行中" if prog_pct > 0 else "待推进")).strip(),
            })

    wb.close()

    static_knowledge = load_static_knowledge()
    asset_overrides = static_knowledge.pop("asset_overview", {})

    payload = {
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "source_xlsx": os.path.basename(xlsx),
        "plans": plans,
        "macro_summary": macro_summary,
        "monthly_salaries": monthly_salaries,
        "year_summary": year_summary,
        "asset_overview": {
            "total_pre_tax": macro_summary["total_pre_tax"],
            "total_net": macro_summary["total_net_takehome"],
            "large_expense_total": large_total_cell,
            "large_expense_count": len(large_expenses),
            "current_savings": float(os.environ.get("DUZI_CURRENT_SAVINGS", asset_overrides.get("current_savings", 0.0))),
            "stock_balance": float(os.environ.get("DUZI_STOCK_BALANCE", asset_overrides.get("stock_balance", 0.0))),
            "stock_profit_loss": float(os.environ.get("DUZI_STOCK_PNL", asset_overrides.get("stock_profit_loss", 0.0))),
        },
        "large_expenses": large_expenses,
        "debts": debts,
        **static_knowledge,
    }

    os.makedirs(DUZI_DIR, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("/* 太初工作台 · 独自档案本地离线快照 (由 extract_duzi.py 从 Excel 自动萃取) */\n")
        f.write("window.TAICHU_DUZI_DATA = ")
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write(";\n")

    print(f"[独自档案引擎] 成功解析 {len(monthly_salaries)} 个月薪资、{len(large_expenses)} 笔大宗支出、{len(plans)} 项战略规划 -> {OUT_JS}")
    return payload


if __name__ == "__main__":
    extract_duzi()
