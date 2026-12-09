@echo off
chcp 65001 >nul
title 太初的工作台 · 本地智能网关服务

echo ========================================================
echo 🌿 正在检查并启动「太初的工作台」本地智能网关服务 (端口 3210)...
echo ========================================================
echo.

cd /d "%~dp0"

netstat -ano | findstr ":3210 " | findstr "LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
    echo [状态] 后台网关服务已在运行，正在为您打开主控台...
    start "" "http://localhost:3210"
    exit /b 0
)

echo [启动] 正在后台静默拉起网关服务...
wscript.exe "%~dp0server\start_silently.vbs"

:: 轮询等待端口就绪（最多等待 4 秒），彻底告别先开网页报错白屏
for /l %%i in (1,1,8) do (
    netstat -ano | findstr ":3210 " | findstr "LISTENING" >nul 2>&1
    if not errorlevel 1 (
        echo [就绪] 网关端口 3210 已就绪，正在打开主控台...
        start "" "http://localhost:3210"
        exit /b 0
    )
    ping -n 2 127.0.0.1 >nul
)

start "" "http://localhost:3210"
