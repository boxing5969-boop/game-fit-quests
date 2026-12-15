@echo off
rem 153 브로제이 로봇 시험(저장 안 함) - 대기 건을 끝까지 채워 보고 닫는다. 고객 등록 / 결제 / DB 기록 / 알림 없음 (12/15).
rem 더블클릭하면 된다. 결과 글: 이 폴더의 _dry-run-last.log (git 이 무시하는 .log)
chcp 65001 >nul
cd /d "%~dp0.."
echo 153 broj robot - DRY RUN (nothing is saved). Result: windows\_dry-run-last.log
node src\run.mjs --dry-run > "%~dp0_dry-run-last.log" 2>&1
echo exit code %ERRORLEVEL%>> "%~dp0_dry-run-last.log"
echo Done. This window closes by itself.
timeout /t 10 >nul
