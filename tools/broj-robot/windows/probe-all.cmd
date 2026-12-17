@echo off
rem 153 브로제이 로봇 — 모든 자동 입력 시험(저장 안 함 · 12/17). 결제 · 고객 등록 · 환불 · 사진 올리기 · DB 기록 · 알림 없음.
rem   probe-all.cmd 01012345678 [01087654321]   ← 브로제이에 딱 1명 있는 기존 고객 번호(없으면 robot.json 의 probePhone) · [양도 받을 기존 고객 번호]
rem 1) 실제 주문 모양 8가지: 판매 창 → 상품 → 옵션(개월 수 · 이용일 · 할인) → 장바구니 → 결제 창(결제일 · 결제채널 · 카드사 · 승인번호 · 메모)까지 채우고 닫음
rem 2) 환불: 이번 달 주문 창에서 판매 거래 줄 고르기 · 「환불」 단추 확인까지(누르지 않음)
rem 3) 사진: 옆 창 사진 파일 칸 확인까지(올리지 않음)
rem 4) 양도(두 번째 번호 또는 _probe-transfer-to.txt 가 있을 때): 첫 번호 고객 창 → 「양도하기」 4단계 → 사유까지 채우고 Escape 로 닫음(「양도하기」는 누르지 않음)
rem 결과 글: 이 폴더의 _probe-all-last.log (git 이 무시하는 .log)
chcp 65001 >nul
cd /d "%~dp0.."
set PHONE=%1
set LOGF=%~dp0_probe-all-last.log
echo 153 broj robot - PROBE ALL (nothing is saved) > "%LOGF%"
if "%PHONE%"=="" (node src\run.mjs --probe-all >> "%LOGF%" 2>&1) else (node src\run.mjs --probe-all=%PHONE% >> "%LOGF%" 2>&1)
echo probe-all exit %ERRORLEVEL% >> "%LOGF%"
if not "%PHONE%"=="" node src\run.mjs --probe-refund=%PHONE% >> "%LOGF%" 2>&1
if not "%PHONE%"=="" echo probe-refund exit %ERRORLEVEL% >> "%LOGF%"
if not "%PHONE%"=="" node src\run.mjs --probe-photo=%PHONE% >> "%LOGF%" 2>&1
if not "%PHONE%"=="" echo probe-photo exit %ERRORLEVEL% >> "%LOGF%"
rem 양도 받을 번호: 두 번째 인자 · 없으면 이 폴더의 _probe-transfer-to.txt 첫 줄(git 이 무시 · 번호를 저장소에 두지 않음)
set TO=%2
if "%TO%"=="" if exist "%~dp0_probe-transfer-to.txt" set /p TO=<"%~dp0_probe-transfer-to.txt"
if not "%TO%"=="" if not "%PHONE%"=="" node src\run.mjs --probe-transfer=%PHONE%:%TO% >> "%LOGF%" 2>&1
if not "%TO%"=="" if not "%PHONE%"=="" echo probe-transfer exit %ERRORLEVEL% >> "%LOGF%"
echo Done. Result: windows\_probe-all-last.log
timeout /t 10 >nul
