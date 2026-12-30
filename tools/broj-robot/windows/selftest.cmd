@echo off
rem 153 브로제이 로봇 - 저장 없는 전체 점검(12/30): 고객 찾기 · 매출내역 · 판매 창 · 주문 모양 12가지 결제 창 · 홀딩 창 사유 · 사진 칸 · 락커 목록까지 따라가 보고 닫는다
rem   결제 · 고객 등록 · 홀딩 · 사진 올리기 · DB 기록 · 알림 없음. 시험할 회원도 로봇이 고르고 이름 · 번호는 찍지 않는다. 약 5분.
rem   일부만: selftest.cmd --steps=홀딩
rem 결과 글: 이 폴더의 _selftest-last.log (git 이 무시하는 .log)
chcp 65001 >nul
cd /d "%~dp0.."
set LOGF=%~dp0_selftest-last.log
echo SELFTEST (nothing is saved) > "%LOGF%"
node src\run.mjs --selftest %* >> "%LOGF%" 2>&1
echo exit %ERRORLEVEL% >> "%LOGF%"
