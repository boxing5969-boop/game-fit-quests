@echo off
rem 153 브로제이 로봇(프로그램) 한 회차 — 작업 스케줄러가 07:12 · 23:12 에 부른다. 로그: %USERPROFILE%\.153broj\logs
chcp 65001 >nul
cd /d "%~dp0.."
node src\run.mjs %*
