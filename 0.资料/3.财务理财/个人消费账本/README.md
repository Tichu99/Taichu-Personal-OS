# 个人消费账本数据归档与导入说明

本目录用于存放个人微信 / 支付宝对账单清洗脚本与本地生成的数据文件（所有 `.db`、`.csv`、`config.json` 均已被 `.gitignore` 忽略，不会进入公开仓库）。

## 使用方法

1. 将 [config.example.json](./importer/config.example.json) 复制为 `importer/config.json`；
2. 将 `config.json` 中的 `<PATH_TO_WECHAT_BILL_XLSX>`、`<PATH_TO_ALIPAY_BILL_CSV>`、`<STANDARD_NAME>` 等占位符替换为你的个人账单路径与规则；
3. 安装 `openpyxl`（若尚未安装）：`pip install openpyxl`；
4. 运行导入脚本生成本地 `bills.db`：
   ```bash
   python importer/import_bills.py
   ```
5. 启动工作台网关（`node server/feishu_sync_server.js`），即可在「消费账本」页自动读取你自己的 SQLite 账本，并可通过环境变量 `TAICHU_LOAN_PEER` 指定主要往来对账人姓名。
