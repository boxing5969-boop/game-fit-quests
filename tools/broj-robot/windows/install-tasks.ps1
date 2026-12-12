# 153 브로제이 로봇(프로그램) — 윈도우 작업 스케줄러 등록 (대표님 확인 뒤 노트북에서 한 번 실행)
#   powershell -ExecutionPolicy Bypass -File tools\broj-robot\windows\install-tasks.ps1            → 하루 두 번(07:12 · 23:12)
#   ... install-tasks.ps1 -Watch                                                               → + 결제 직후 문지기(07~23시 1분마다)
#   ... install-tasks.ps1 -Remove                                                              → 둘 다 지우기
# 로그인한 사용자 계정으로만 돈다(비밀번호를 저장하지 않음). 노트북이 잠자고 있었으면 깨어난 뒤 바로 한 번 돈다.
param([switch]$Watch, [switch]$Remove)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$robotTask = "153 브로제이 로봇(프로그램)"
$watchTask = "153 브로제이 문지기(프로그램)"

if ($Remove) {
  foreach ($t in @($robotTask, $watchTask)) { Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue }
  Write-Host "지웠어요: $robotTask · $watchTask"
  return
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "node 가 없어요 — Node.js LTS 를 먼저 설치해 주세요(README 설치 1번)" }

$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 40) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

$runCmd = Join-Path $here "run-robot.cmd"
$action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless `"$runCmd`""
$triggers = @(
  (New-ScheduledTaskTrigger -Daily -At "07:12"),
  (New-ScheduledTaskTrigger -Daily -At "23:12")
)
Register-ScheduledTask -TaskName $robotTask -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force | Out-Null
Write-Host "등록: $robotTask (매일 07:12 · 23:12)"

if ($Watch) {
  $watchPs = Join-Path $here "broj-watch.ps1"
  $wAction = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$watchPs`""
  $wTrigger = New-ScheduledTaskTrigger -Daily -At "07:00"
  $wTrigger.Repetition = (New-ScheduledTaskTrigger -Once -At "07:00" -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Hours 16)).Repetition
  $wSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 40) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $watchTask -Action $wAction -Trigger $wTrigger -Principal $principal -Settings $wSettings -Force | Out-Null
  Write-Host "등록: $watchTask (07:00~23:00 1분마다 · 새 결제가 있을 때만 로봇을 깨움)"
}
