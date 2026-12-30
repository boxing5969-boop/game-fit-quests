# 153 브로제이 문지기(프로그램) — 1분마다 DB 에 「새 할 일이 있나」만 묻고, 있으면 로봇 프로그램을 한 번 돌린다.
# 예전 문지기(클로드 claude -p 를 부름)와 같은 DB 함수 broj_watch_due · 같은 토큰 파일(%USERPROFILE%\.153broj\token.txt).
# 클로드 사용량 0. 할 일이 없으면 DB 에 쓰지 않는다(broj_watch_due 가 알아서).
$ErrorActionPreference = "Stop"
$home153 = Join-Path $env:USERPROFILE ".153broj"
$tokenFile = Join-Path $home153 "token.txt"
$lock = Join-Path $home153 "robot.lock"
$log = Join-Path $home153 "watch.log"
if (-not (Test-Path $tokenFile)) { exit 0 }
if (Test-Path $lock) {
  $age = (Get-Date) - (Get-Item $lock).LastWriteTime
  # 잠금을 건 로봇(프로그램 node · 클로드 cmd)이 아직 살아 있을 때만 쉰다
  # (12/17: 클로드 로봇은 끝나도 잠금을 지우지 않아 문지기가 45분 동안 쉬었다)
  $lockPid = ((Get-Content $lock -Raw -ErrorAction SilentlyContinue) -split '\s+' | Where-Object { $_ })[0]
  $alive = $false
  if ($lockPid -match '^\d+$') { $alive = [bool](Get-Process -Id ([int]$lockPid) -ErrorAction SilentlyContinue) }
  if ($alive -and $age.TotalMinutes -lt 45) { exit 0 }
}
# Get-Content 은 글에 덧붙은 속성까지 JSON 으로 보내 FORBIDDEN 이 난다(12/11 PC 문지기) — 그냥 글로 읽는다
$token = [IO.File]::ReadAllText($tokenFile).Trim()
$url = "https://whnczhxyjmyywhlfbgsd.supabase.co/rest/v1/rpc/broj_watch_due"
$anon = "sb_publishable_FeW9OXw5ZzQ4jDGzpo2rvw_GILQCOeX"
try {
  # 12/30: 답이 안 오면 20초에 끊는다(제한이 없어 한 번 매달리면 1분마다 도는 다음 확인까지 밀렸다)
  $r = Invoke-RestMethod -Method Post -TimeoutSec 20 -Uri $url -Headers @{ apikey = $anon; Authorization = "Bearer $anon" } `
    -ContentType "application/json; charset=utf-8" -Body ('{"p_token":"' + $token + '"}')
} catch {
  Add-Content -Path $log -Value ("{0} 확인 실패(프로그램 문지기): {1}" -f (Get-Date -Format "MM-dd HH:mm:ss"), $_.Exception.Message) -Encoding UTF8
  exit 0
}
if (-not $r.due) { exit 0 }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# 실행 방식(12/17 대표님 「클로드 크롬도 옵션으로」 · DB broj_entry_settings.robot_mode · 앱 「브로제이」 칸):
#   program 프로그램만 · program_claude 프로그램 → 막히면 클로드 크롬(기본) · claude 클로드 크롬만(처음 방식)
$mode = if ($r.robot_mode) { [string]$r.robot_mode } else { "program" }
if ($mode -ne "claude") {
  $what = if ($r.selftest) { "자체 점검" } elseif ($r.stuck) { "멈춘 건 {0}개 다시" -f $r.retry } elseif ($r.retry) { "실패한 건 {0}개 다시" -f $r.retry } else { "새 할 일 {0}건" -f $r.new }
  Add-Content -Path $log -Value ("{0} {1} → 로봇(프로그램)" -f (Get-Date -Format "MM-dd HH:mm:ss"), $what) -Encoding UTF8
  & (Join-Path $here "run-robot.cmd")
}
# 클로드 크롬 로봇 — 「클로드 크롬만」이면 프로그램 대신, 「막히면 클로드 크롬」이면 프로그램이 실패로 남긴 건이 있을 때만(하루 4번까지).
# DB broj_claude_handoff 가 회차를 요청해 두면(run_requested_at) 클로드 로봇이 그 요청으로 회차를 잡는다.
# (12/16 22:30 예전 넘김은 회차 요청 없이 띄워 「차례가 아니어서 아무것도 안 함」으로 끝났다 — 이제는 요청을 먼저 한다)
if ($mode -ne "program") {
  try {
    $h = Invoke-RestMethod -Method Post -TimeoutSec 20 -Uri "https://whnczhxyjmyywhlfbgsd.supabase.co/rest/v1/rpc/broj_claude_handoff" `
      -Headers @{ apikey = $anon; Authorization = "Bearer $anon" } -ContentType "application/json; charset=utf-8" -Body ('{"p_token":"' + $token + '"}')
    if ($h.start) {
      $why = if ($h.why -eq "claude") { "클로드 크롬만" } elseif ($h.why -eq "login") { "로봇 로그인 풀림 · 남은 {0}건" -f $h.failed } else { "프로그램이 막힌 {0}건" -f $h.failed }
      Add-Content -Path $log -Value ("{0} {1} → 클로드 크롬 로봇" -f (Get-Date -Format "MM-dd HH:mm:ss"), $why) -Encoding UTF8
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $home153 "claude-robot-start.ps1")
    }
  } catch {
    Add-Content -Path $log -Value ("{0} 클로드 넘김 확인 실패: {1}" -f (Get-Date -Format "MM-dd HH:mm:ss"), $_.Exception.Message) -Encoding UTF8
  }
}
