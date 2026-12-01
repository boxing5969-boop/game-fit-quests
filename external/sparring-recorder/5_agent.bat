@echo off
rem 153 ring camera helper - starts ring_agent.py with no window (only one copy runs; see README)
cd /d "%~dp0"
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw "%~dp0ring_agent.py"
) else (
  start "" /min python "%~dp0ring_agent.py"
)
