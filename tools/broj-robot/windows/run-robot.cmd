@echo off
rem 153 브로제이 로봇(프로그램) 한 회차 — 작업 스케줄러가 07:12 · 23:12 에, 문지기(broj-watch.ps1)가 새 할 일이 있을 때 부른다.
rem 로그: %USERPROFILE%\.153broj\logs (회차마다 run-날짜-시각.log · 시작 기록 start.log)
chcp 65001 >nul
cd /d "%~dp0.."
rem 12/18: 회차마다 로봇 가지(claude/broj-local-robot)를 앞으로만 당겨 받는다 — 고친 것이 더블클릭 없이 다음 회차부터 들어가게.
rem 12/30: 받기는 src\start.mjs 가 한다(25초 안에 안 되면 지금 코드 그대로 · 받은 코드가 깨졌으면 휴대폰으로 알림).
rem   start.mjs 가 깨져 오류로 끝나면 고친 코드도 못 받으니, 오류로 끝난 회차는 여기서 한 번 직접 받아 둔다(다음 회차부터 고친 코드).
rem   괄호 한 묶음으로 미리 읽어 두고 실행한다 — 받기가 이 파일을 바꿔도 도는 중인 줄이 꼬이지 않게.
(
node src\start.mjs %*
if errorlevel 1 git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=20 fetch -q origin claude/broj-local-robot && git merge -q --ff-only FETCH_HEAD
exit /b
)
