# -*- coding: utf-8 -*-
"""
太初工作台 · 小米手环全自动端到端同步脚本 (sync_all_health.py)
流程：
1. 若已配置 MI_FITNESS_MCP_SRC（或本地环境已安装 mi_fitness_mcp），从小米运动健康云端同步最新数据至本地 SQLite (mi_fitness.db)；
2. 运行 extract_health.py 提取并聚合为 health_daily.json 与 health_daily.js。
"""

import asyncio
import os
import sys
from datetime import datetime

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

# 可选环境变量：指向 mi-fitness-mcp 源码 src 目录（占位符示例：<PATH_TO_MI_FITNESS_MCP_SRC>）
MCP_SRC = os.environ.get("MI_FITNESS_MCP_SRC", "<PATH_TO_MI_FITNESS_MCP_SRC>").strip()
if MCP_SRC and not MCP_SRC.startswith("<") and os.path.exists(MCP_SRC) and MCP_SRC not in sys.path:
    sys.path.insert(0, MCP_SRC)

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)


def sync_cloud():
    """步骤 1: 云端同步到 SQLite"""
    print("[1/2] 正在连接小米运动健康云端同步最新数据...")
    try:
        from mi_fitness_mcp.adapters.mi_fitness_cloud import MiFitnessCloudAdapter
        from mi_fitness_mcp.auth import load_mi_fitness_token
        from mi_fitness_mcp.config import load_config
        from mi_fitness_mcp.services.sync_service import SyncService
        from mi_fitness_mcp.storage import Database
    except ImportError:
        print("[Info] 未检测到 mi_fitness_mcp 模块（可设置环境变量 MI_FITNESS_MCP_SRC），跳过云端拉取。")
        return False

    try:
        config = load_config()
        user_id, pass_token = load_mi_fitness_token()
        if not user_id or not pass_token:
            print("[Info] 未找到小米运动健康凭据，请先完成 mi_fitness_mcp 登录配置。")
            return False

        adapter = MiFitnessCloudAdapter(user_id=user_id, pass_token=pass_token, region=config.region)

        async def _run_sync():
            if not await adapter.connect():
                print("❌ 无法连接到小米运动健康云端 API")
                return False
            db = Database(config.database_path)
            sync_service = SyncService(adapter, db)
            data_types = adapter.get_available_data_types()
            for dt in data_types:
                try:
                    res = await sync_service.sync_data_type(data_type=dt)
                    added = res.get("added", 0)
                    updated = res.get("updated", 0)
                    if added > 0 or updated > 0:
                        print(f"   - {dt}: 新增 {added} 条, 更新 {updated} 条")
                except Exception as ex:
                    print(f"   - {dt} 同步跳过: {ex}")
            return True

        ok = asyncio.run(_run_sync())
        if ok:
            print("✅ 云端同步完成！")
        return ok
    except Exception as e:
        print(f"⚠️ 云端同步异常: {e}")
        return False


def extract_local():
    """步骤 2: 提取并聚合到 JSON/JS"""
    print("[2/2] 正在从本地 SQLite 提取清洗最新体征数据...")
    try:
        from extract_health import extract_health_data
        ok = extract_health_data()
        if ok:
            print("✅ 健康数据清洗与快照检查完毕！")
            return True
        print("❌ 数据提取返回失败")
        return False
    except Exception as e:
        print(f"❌ 数据提取异常: {e}")
        return False


def main():
    print("=" * 50)
    print("太初工作台 · 小米健康数据全量同步引擎")
    print(f"执行时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("=" * 50)

    sync_cloud()
    ok = extract_local()
    if ok:
        print("🎉 同步/提取流程执行完毕！")
        return 0
    print("❌ 同步或提取过程中发生错误")
    return 1


if __name__ == "__main__":
    sys.exit(main())
