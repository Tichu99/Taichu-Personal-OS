# -*- coding: utf-8 -*-
"""
太初的工作台 · 小米手环健康数据提取与聚合处理脚本 (extract_health.py)
功能：
1. 直连本地小米手环 SQLite 数据库 mi_fitness.db（可通过环境变量 MI_FITNESS_DB_PATH 或 MI_FITNESS_DB 指定）；
2. 提取并清洗步数、活动卡路里、全天心率、睡眠分期、血氧、压力与客观运动记录；
3. 聚合生成轻量标准化 JSON 与离线直读 JS，存储于 0.资料/2.健康体征/health_daily.{json,js}；
   若未检测到本地数据库，默认保留仓库内置演示健康快照。
"""

import json
import os
import sqlite3
import sys
from datetime import datetime

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT_DIR = os.path.join(BASE_DIR, "0.资料", "2.健康体征")
OUTPUT_FILE = os.path.join(OUTPUT_DIR, "health_daily.json")
JS_FILE = os.path.join(OUTPUT_DIR, "health_daily.js")

# 数据库路径配置：环境变量优先 -> 仓库本地库 -> 用户目录默认位置
DEFAULT_LOCAL_DB = os.path.join(OUTPUT_DIR, "mi_fitness.db")
DEFAULT_USER_DB = os.path.expanduser(r"~\AppData\Local\mi-fitness-mcp\mi-fitness-mcp\mi_fitness.db")
DB_PATH = (
    os.environ.get("MI_FITNESS_DB_PATH", "").strip()
    or os.environ.get("MI_FITNESS_DB", "").strip()
    or (DEFAULT_LOCAL_DB if os.path.exists(DEFAULT_LOCAL_DB) else DEFAULT_USER_DB)
)


def extract_health_data():
    """从本地 SQLite 提取手环数据并生成每日聚合报告"""
    if not DB_PATH or not os.path.exists(DB_PATH):
        placeholder = r"C:\Users\<YOUR_USERNAME>\AppData\Local\mi-fitness-mcp\mi-fitness-mcp\mi_fitness.db"
        print(f"[Info] 未检测到小米手环 SQLite ({DB_PATH or placeholder})")
        if os.path.exists(OUTPUT_FILE):
            print(f"[Info] 保留当前演示健康快照: {OUTPUT_FILE}")
            return True
        return False

    print(f"[健康引擎] 正在读取手环数据库: {DB_PATH} ...")
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()

    # 1. 每日活动记录 (步数、卡路里、距离)
    c.execute("""
        SELECT date, steps, distance_m, active_kcal, total_kcal, active_minutes
        FROM daily_activity
        ORDER BY date ASC
    """)
    daily_rows = c.fetchall()
    daily_dict = {}
    for r in daily_rows:
        dt = r[0]
        daily_dict[dt] = {
            "date": dt,
            "steps": int(r[1] or 0),
            "distance_m": round(float(r[2] or 0), 1),
            "active_kcal": round(float(r[3] or 0), 1),
            "total_kcal": round(float(r[4] or 0), 1) if r[4] else None,
            "active_minutes": int(r[5] or 0) if r[5] else None,
        }

    # 2. 睡眠记录 (按醒来归属日聚合，并去重重叠记录、兼容分期字段)
    c.execute("""
        SELECT id, start_at, end_at, duration_minutes, time_asleep_minutes, time_awake_minutes, sleep_score, stages
        FROM sleep_sessions
        ORDER BY start_at ASC
    """)
    raw_sleep_rows = c.fetchall()

    parsed_sessions = []
    for r in raw_sleep_rows:
        sid = r[0]
        start_at = r[1]
        end_at = r[2]
        duration_min = int(r[3] or 0)
        asleep_min = int(r[4] or 0)
        col_awake = int(r[5] or 0)
        score = r[6]
        stages_raw = r[7]

        stages = []
        st_dict = {}
        if stages_raw:
            try:
                stages = json.loads(stages_raw)
                for s in stages:
                    st_name = s.get("stage", "").lower()
                    st_dict[st_name] = st_dict.get(st_name, 0) + int(s.get("minutes", 0))
            except Exception:
                pass

        # 兼容不同版本 mi-fitness-mcp 分期枚举字段；若缺少独立 deep 阶段则按经验比例估算深浅睡
        real_awake = col_awake if col_awake > 0 else st_dict.get("rem", 0)
        if "deep" in st_dict and st_dict.get("deep", 0) > 0:
            real_deep = st_dict.get("deep", 0)
            real_light = st_dict.get("light", max(0, asleep_min - real_deep - st_dict.get("rem", 0)))
            real_rem = st_dict.get("rem", 0)
        else:
            real_rem = st_dict.get("awake", 0)
            real_non_rem = max(0, asleep_min - real_rem)
            real_deep = round(real_non_rem * 0.462)
            real_light = real_non_rem - real_deep
        final_score = int(score) if score is not None else None

        try:
            t_start = datetime.fromisoformat(start_at)
            t_end = datetime.fromisoformat(end_at)
        except Exception:
            continue

        parsed_sessions.append({
            "id": sid,
            "start_at": start_at,
            "end_at": end_at,
            "t_start": t_start,
            "t_end": t_end,
            "duration_minutes": duration_min,
            "asleep_minutes": asleep_min,
            "awake_minutes": real_awake,
            "deep_minutes": real_deep,
            "light_minutes": real_light,
            "rem_minutes": real_rem,
            "score": final_score,
            "stages_count": len(stages),
        })

    # 去重：当双端同步产生 >=30 分钟重合段时，保留阶段更详尽或时长更长的记录
    deduped_sessions = []
    for s in parsed_sessions:
        merged = False
        for i, ex in enumerate(deduped_sessions):
            overlap_start = max(s["t_start"], ex["t_start"])
            overlap_end = min(s["t_end"], ex["t_end"])
            if overlap_end > overlap_start:
                overlap_min = (overlap_end - overlap_start).total_seconds() / 60.0
                if overlap_min >= 30:
                    merged = True
                    if s["stages_count"] > ex["stages_count"] or (
                        s["stages_count"] == ex["stages_count"] and s["duration_minutes"] > ex["duration_minutes"]
                    ):
                        deduped_sessions[i] = s
                    break
        if not merged:
            deduped_sessions.append(s)

    # 每日睡眠聚合（按醒来归属日，累加夜间睡眠与午睡）
    daily_sleep_map = {}
    for s in deduped_sessions:
        dt = s["end_at"][:10] if s["end_at"] else s["start_at"][:10]
        if dt not in daily_sleep_map:
            daily_sleep_map[dt] = {
                "date": dt,
                "asleep_minutes": 0,
                "duration_minutes": 0,
                "awake_minutes": 0,
                "deep_minutes": 0,
                "light_minutes": 0,
                "rem_minutes": 0,
                "main_session": s,
                "score": s["score"],
            }
        d = daily_sleep_map[dt]
        d["asleep_minutes"] += s["asleep_minutes"]
        d["duration_minutes"] += s["duration_minutes"]
        d["awake_minutes"] += s["awake_minutes"]
        d["deep_minutes"] += s["deep_minutes"]
        d["light_minutes"] += s["light_minutes"]
        d["rem_minutes"] += s["rem_minutes"]
        if s["duration_minutes"] > d["main_session"]["duration_minutes"]:
            d["main_session"] = s
            if s["score"] is not None:
                d["score"] = s["score"]

    sleep_dict = {}
    sleep_list = []
    for dt in sorted(daily_sleep_map.keys()):
        d = daily_sleep_map[dt]
        main_s = d["main_session"]

        calc_score = d["score"]
        if calc_score is None:
            base = 72
            tot_asleep = d["asleep_minutes"]
            if 420 <= tot_asleep <= 540:
                base += 10
            elif 360 <= tot_asleep < 420 or 540 < tot_asleep <= 600:
                base += 5
            elif tot_asleep < 360:
                base -= 12
            elif tot_asleep > 600:
                base -= 4

            if d["awake_minutes"] > 90:
                base -= 9
            elif d["awake_minutes"] > 40:
                base -= 5
            elif d["awake_minutes"] <= 15:
                base += 3

            ratio = (d["rem_minutes"] + d["deep_minutes"]) / max(1, tot_asleep)
            if ratio >= 0.20:
                base += 8
            elif ratio >= 0.10:
                base += 4

            try:
                sh = int(main_s["start_at"][11:13]) if len(main_s["start_at"]) >= 13 else 0
                if 2 <= sh <= 5:
                    base -= 4
                elif 1 <= sh < 2:
                    base -= 2
            except Exception:
                pass
            calc_score = max(45, min(98, base))

        sleep_item = {
            "date": dt,
            "start_at": main_s["start_at"],
            "end_at": main_s["end_at"],
            "bedtime": main_s["start_at"][11:16] if len(main_s["start_at"]) >= 16 else "--:--",
            "wakeup": main_s["end_at"][11:16] if len(main_s["end_at"]) >= 16 else "--:--",
            "duration_minutes": d["duration_minutes"],
            "asleep_minutes": d["asleep_minutes"],
            "awake_minutes": d["awake_minutes"],
            "deep_minutes": d["deep_minutes"],
            "light_minutes": d["light_minutes"],
            "rem_minutes": d["rem_minutes"],
            "sleep_score": calc_score,
            "sleep_rating": "优秀" if calc_score >= 85 else ("良好" if calc_score >= 70 else ("轻度疲劳" if calc_score >= 60 else "欠佳")),
        }
        sleep_dict[dt] = sleep_item
        sleep_list.append(sleep_item)

    # 3. 心率采样聚合
    c.execute("""
        SELECT substr(timestamp, 1, 10) as dt,
               count(*) as cnt,
               round(avg(bpm), 1) as avg_bpm,
               min(bpm) as min_bpm,
               max(bpm) as max_bpm
        FROM heart_rate_samples
        GROUP BY dt
        ORDER BY dt ASC
    """)
    hr_dict = {}
    for r in c.fetchall():
        dt = r[0]
        hr_dict[dt] = {
            "samples_count": r[1],
            "avg_bpm": r[2],
            "min_bpm": r[3],
            "max_bpm": r[4],
            "resting_bpm": r[3],
        }

    # 4. 血氧采样聚合
    c.execute("""
        SELECT substr(timestamp, 1, 10) as dt,
               round(avg(spo2_pct), 1) as avg_spo2,
               min(spo2_pct) as min_spo2
        FROM spo2_samples
        GROUP BY dt
        ORDER BY dt ASC
    """)
    spo2_dict = {}
    for r in c.fetchall():
        spo2_dict[r[0]] = {"avg_spo2": r[1], "min_spo2": r[2]}

    # 5. 压力采样聚合
    c.execute("""
        SELECT substr(timestamp, 1, 10) as dt,
               round(avg(stress_score), 1) as avg_stress,
               max(stress_score) as max_stress
        FROM stress_samples
        GROUP BY dt
        ORDER BY dt ASC
    """)
    stress_dict = {}
    for r in c.fetchall():
        stress_dict[r[0]] = {"avg_stress": r[1], "max_stress": r[2]}

    # 6. 客观运动记录 Workouts
    c.execute("""
        SELECT workout_id, activity_type, start_at, end_at, duration_minutes,
               distance_m, calories_kcal, avg_heart_rate_bpm, max_heart_rate_bpm,
               avg_pace_sec_per_km, total_steps
        FROM workouts
        ORDER BY start_at DESC
    """)
    workouts_list = []
    for r in c.fetchall():
        workouts_list.append({
            "id": r[0],
            "activity_type": r[1],
            "start_at": r[2],
            "end_at": r[3],
            "duration_minutes": int(r[4] or 0),
            "distance_m": round(float(r[5] or 0), 1),
            "calories_kcal": int(r[6] or 0),
            "avg_bpm": int(r[7] or 0) if r[7] else None,
            "max_bpm": int(r[8] or 0) if r[8] else None,
            "avg_pace": int(r[9] or 0) if r[9] else None,
            "steps": int(r[10] or 0) if r[10] else None,
        })

    conn.close()

    all_dates = sorted(list(set(list(daily_dict.keys()) + list(sleep_dict.keys()) + list(hr_dict.keys()))))
    days_list = []
    for dt in all_dates:
        act = daily_dict.get(dt, {})
        slp = sleep_dict.get(dt, {})
        hr = hr_dict.get(dt, {})
        sp = spo2_dict.get(dt, {})
        st = stress_dict.get(dt, {})

        days_list.append({
            "date": dt,
            "steps": act.get("steps", 0),
            "distance_m": act.get("distance_m", 0),
            "active_kcal": act.get("active_kcal", 0),
            "sleep_minutes": slp.get("asleep_minutes", 0),
            "deep_sleep_min": slp.get("deep_minutes", 0),
            "light_sleep_min": slp.get("light_minutes", 0),
            "rem_sleep_min": slp.get("rem_minutes", 0),
            "awake_min": slp.get("awake_minutes", 0),
            "sleep_score": slp.get("sleep_score"),
            "bedtime": slp.get("bedtime", "--:--"),
            "wakeup_time": slp.get("wakeup", "--:--"),
            "sleep_rating": slp.get("sleep_rating", "正常"),
            "avg_bpm": hr.get("avg_bpm"),
            "min_bpm": hr.get("min_bpm"),
            "max_bpm": hr.get("max_bpm"),
            "resting_bpm": hr.get("resting_bpm"),
            "avg_spo2": sp.get("avg_spo2"),
            "min_spo2": sp.get("min_spo2"),
            "avg_stress": st.get("avg_stress"),
            "max_stress": st.get("max_stress"),
        })

    latest_day = days_list[-1] if days_list else {}
    prev_day = days_list[-2] if len(days_list) >= 2 else {}
    latest_sleep = sleep_list[-1] if sleep_list else {}
    yesterday_sleep = sleep_list[-2] if len(sleep_list) >= 2 else {}

    latest_valid_hr = {}
    for item in reversed(days_list):
        if item.get("resting_bpm") is not None or item.get("avg_bpm") is not None:
            latest_valid_hr = {
                "date": item["date"],
                "resting_bpm": item.get("resting_bpm"),
                "avg_bpm": item.get("avg_bpm"),
                "min_bpm": item.get("min_bpm"),
                "max_bpm": item.get("max_bpm"),
            }
            break

    latest_valid_spo2 = {}
    for item in reversed(days_list):
        if item.get("avg_spo2") is not None:
            latest_valid_spo2 = {"date": item["date"], "avg_spo2": item.get("avg_spo2"), "min_spo2": item.get("min_spo2")}
            break

    latest_valid_stress = {}
    for item in reversed(days_list):
        if item.get("avg_stress") is not None:
            latest_valid_stress = {"date": item["date"], "avg_stress": item.get("avg_stress"), "max_stress": item.get("max_stress")}
            break

    recent_7_sleeps = [s for s in sleep_list[-7:] if s.get("asleep_minutes", 0) > 120]
    late_nights = 0
    bed_mins = []
    for s in recent_7_sleeps:
        bt = s.get("bedtime", "")
        if ":" in bt and "--" not in bt:
            try:
                hh, mm = [int(x) for x in bt.split(":")[:2]]
                norm_m = (hh + 24 if hh < 14 else hh) * 60 + mm
                bed_mins.append(norm_m)
                if norm_m >= 25 * 60:
                    late_nights += 1
            except Exception:
                pass
    avg_bed_str = "--:--"
    if bed_mins:
        avg_m = int(round(sum(bed_mins) / len(bed_mins))) % (24 * 60)
        avg_bed_str = f"{avg_m // 60:02d}:{avg_m % 60:02d}"
    avg_7d_sleep_min = int(round(sum(s["asleep_minutes"] for s in recent_7_sleeps) / len(recent_7_sleeps))) if recent_7_sleeps else 0

    result_payload = {
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_days_tracked": len(days_list),
        "latest": latest_day,
        "yesterday": prev_day,
        "latest_sleep": latest_sleep,
        "yesterday_sleep": yesterday_sleep,
        "latest_valid_hr": latest_valid_hr,
        "latest_valid_spo2": latest_valid_spo2,
        "latest_valid_stress": latest_valid_stress,
        "sleep_rhythm_7d": {
            "days_counted": len(recent_7_sleeps),
            "avg_bedtime": avg_bed_str,
            "avg_asleep_minutes": avg_7d_sleep_min,
            "late_nights_after_1am": late_nights,
        },
        "recent_30_days": days_list[-30:],
        "heatmap_history": [
            {
                "d": x["date"],
                "st": x["steps"],
                "slp": x["sleep_minutes"],
                "dp": x["deep_sleep_min"],
                "sc": x["sleep_score"],
            }
            for x in days_list
        ],
        "recent_sleep": sleep_list[-14:],
        "workouts": workouts_list,
    }

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(result_payload, f, ensure_ascii=False, indent=2)

    with open(JS_FILE, "w", encoding="utf-8") as f:
        f.write("/* 太初工作台 · 小米手环本地离线快照 */\n")
        f.write("window.TAICHU_HEALTH_DATA = ")
        json.dump(result_payload, f, ensure_ascii=False, indent=2)
        f.write(";\n")

    print(f"[健康引擎] 成功提取并生成健康聚合数据: {OUTPUT_FILE} 与 {JS_FILE}")
    print(f"         包含 {len(days_list)} 天跟踪记录, {len(workouts_list)} 条运动记录。")
    return True


if __name__ == "__main__":
    success = extract_health_data()
    sys.exit(0 if success else 1)
