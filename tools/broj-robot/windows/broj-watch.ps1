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
  if ($age.TotalMinutes -lt 45) { exit 0 }
}
# Get-Content 은 글에 덧붙은 속성까지 JSON 으로 보내 FORBIDDEN 이 난다(12/11 PC 문지기) — 그냥 글로 읽는다
$token = [IO.File]::ReadAllText($tokenFile).Trim()
$url = "https://whnczhxyjmyywhlfbgsd.supabase.co/rest/v1/rpc/broj_watch_due"
$anon = "sb_publishable_FeW9OXw5ZzQ4jDGzpo2rvw_GILQCOeX"
try {
  $r = Invoke-RestMethod -Method Post -Uri $url -Headers @{ apikey = $anon; Authorization = "Bearer $anon" } `
    -ContentType "application/json; charset=utf-8" -Body ('{"p_token":"' + $token + '"}')
} catch {
  Add-Content -Path $log -Value ("{0} 확인 실패(프로그램 문지기): {1}" -f (Get-Date -Format "MM-dd HH:mm:ss"), $_.Exception.Message) -Encoding UTF8
  exit 0
}
if (-not $r.due) { exit 0 }
Add-Content -Path $log -Value ("{0} 새 할 일 {1}건 → 로봇(프로그램)" -f (Get-Date -Format "MM-dd HH:mm:ss"), $r.new) -Encoding UTF8
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
& (Join-Path $here "run-robot.cmd")
