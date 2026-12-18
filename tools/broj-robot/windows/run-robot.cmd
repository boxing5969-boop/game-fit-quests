@echo off
rem 153 브로제이 로봇(프로그램) 한 회차 — 작업 스케줄러가 07:12 · 23:12 에 부른다. 로그: %USERPROFILE%\.153broj\logs
chcp 65001 >nul
cd /d "%~dp0.."
rem 12/18: 회차마다 로봇 가지(claude/broj-local-robot)를 앞으로만 당겨 받는다 — 고친 것이 더블클릭 없이 다음 회차부터 들어가게.
rem   받기가 안 되면(인터넷 · 손으로 고친 파일 · 충돌) 지금 코드 그대로 돈다. 비밀번호를 묻지 않게 GIT_TERMINAL_PROMPT=0.
rem   괄호 한 묶음으로 미리 읽어 두고 실행한다 — 받기가 이 파일을 바꿔도 도는 중인 줄이 꼬이지 않게.
set GIT_TERMINAL_PROMPT=0
(
git fetch -q origin claude/broj-local-robot >nul 2>&1 && git merge -q --ff-only FETCH_HEAD >nul 2>&1
node src\run.mjs %*
exit /b
)
