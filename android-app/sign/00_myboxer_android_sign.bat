@echo off
chcp 65001 > nul
REM 마이복서153 안드로이드 앱 서명 — 업로드 키 파일 고르기 + 비밀번호는 대표님만 입력
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0myboxer-android-sign.ps1"
