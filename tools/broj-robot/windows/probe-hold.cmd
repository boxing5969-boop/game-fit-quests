@echo off
rem 153 브로제이 로봇 - 홀딩 시험(저장 안 함 · 12/28): _probe-hold-phones.txt 의 번호마다 고객 찾기 -> 홀딩 창 사유까지 -> 닫음
chcp 65001 >nul
cd /d "%~dp0.."
set LOGF=%~dp0_probe-hold-last.log
echo PROBE HOLD (nothing is saved) > "%LOGF%"
for /f "usebackq" %%P in ("%~dp0_probe-hold-phones.txt") do (
  node src\run.mjs --probe-hold=%%P >> "%LOGF%" 2>&1
)
echo ALL DONE >> "%LOGF%"
