# 마이복서153 안드로이드 앱 서명 (2026-12-06 · 153 확언 알림창 · 홈 위젯 판)
#   · GitHub 「안드로이드 앱 빌드」가 만든 서명 전 app-release.aab 를 이 폴더(android-app\sign)에 두고 실행한다.
#   · 업로드 키(.keystore/.jks)는 대표님이 파일 창에서 고른다 — 클로드는 키 파일을 열어 보지 않는다.
#   · 비밀번호는 대표님만 입력(화면에 안 보임 · 저장 안 함). 서명 뒤 키 지문이 사이트 assetlinks 지문과 같은지 확인한다.
#   · 결과: myboxer-<버전>.aab → 플레이 콘솔(내부 테스트 → 프로덕션)
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot
$log = Join-Path $PSScriptRoot '_myboxer-sign.log'
function Say($m) { Write-Host $m; Add-Content -Path $log -Value $m -Encoding UTF8 }
Set-Content -Path $log -Value "==== 마이복서153 android sign $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ====" -Encoding UTF8

$unsigned = Get-ChildItem -Path $PSScriptRoot -Filter '*.aab' | Where-Object { $_.Name -notlike 'myboxer-*' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $unsigned) { Say '서명 전 .aab 가 이 폴더에 없어요 (GitHub 「안드로이드 앱 빌드」 결과물을 여기에)'; Read-Host '엔터를 누르면 닫힙니다' | Out-Null; exit 1 }
Say "서명할 파일: $($unsigned.Name)"

# 자바(버블랩이 받아 둔 JDK)
$jdk = $null
foreach ($d in @((Join-Path $env:USERPROFILE '.bubblewrap\jdk'), (Join-Path $env:USERPROFILE '.jdks'))) {
  if (Test-Path $d) { $c = Get-ChildItem $d -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'bin\jarsigner.exe') } | Select-Object -First 1; if ($c) { $jdk = $c.FullName; break } }
}
if (-not $jdk) { Say '자바(jarsigner)를 찾지 못했어요'; Read-Host '엔터를 누르면 닫힙니다' | Out-Null; exit 1 }
$jarsigner = Join-Path $jdk 'bin\jarsigner.exe'
$keytool = Join-Path $jdk 'bin\keytool.exe'
Say "자바: $jdk"

Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = '마이복서153 업로드 키 파일 고르기 (10/20 구글 플레이 출시 때 쓴 키)'
$dlg.Filter = '키 파일 (*.keystore;*.jks)|*.keystore;*.jks|모든 파일 (*.*)|*.*'
if ($dlg.ShowDialog() -ne 'OK') { Say '키 파일을 고르지 않아 멈췄어요'; Read-Host '엔터를 누르면 닫힙니다' | Out-Null; exit 1 }
$ks = $dlg.FileName
$alias = Read-Host '키 별칭(alias) — 모르면 엔터(목록에서 첫 번째)'

function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
$env:MB_KS_PASS = Read-Secret '키 비밀번호'
try {
  if (-not $alias) {
    $list = & $keytool -list -keystore $ks -storepass:env MB_KS_PASS 2>&1
    $alias = ($list | Select-String -Pattern '^([^,]+), ' | Select-Object -First 1).Matches[0].Groups[1].Value
  }
  $fp = (& $keytool -list -v -keystore $ks -alias $alias -storepass:env MB_KS_PASS 2>&1 | Select-String -Pattern 'SHA256:' | Select-Object -First 1).ToString().Trim()
  Say "업로드 키 $fp"
  $known = @('1C:BF:71:BC:49:EB:23:A1:FD:AD:57:DD:D6:3A:AB:82:61:DC:D7:5E:10:81:9E:3C:D6:69:BE:1E:B2:33:5C:94', '30:3B:50:06:8C:33:10:42:C7:1F:67:23:E7:A9:0E:95:16:3C:24:BA:34:A5:31:D4:63:46:49:57:87:9F:0F:8C')
  if (-not ($known | Where-Object { $fp -like "*$_*" })) { Say '!! 이 키는 사이트 assetlinks 지문과 달라요 — 플레이에 올라간 마이복서153 의 업로드 키가 맞는지 확인하세요 (멈춤)'; throw 'wrong key' }
  $ver = (Select-String -Path (Join-Path $PSScriptRoot '..\app\build.gradle') -Pattern 'versionName "([^"]+)"').Matches[0].Groups[1].Value
  $out = Join-Path $PSScriptRoot ("myboxer-$ver.aab")
  Copy-Item $unsigned.FullName $out -Force
  $o = & $jarsigner -keystore $ks -storepass:env MB_KS_PASS -keypass:env MB_KS_PASS -sigalg SHA256withRSA -digestalg SHA-256 $out $alias 2>&1
  $o | ForEach-Object { Say "  $_" }
  Say "SIGNED_AAB $(Split-Path $out -Leaf)"
  Say 'DONE'
} catch {
  Say "멈춤: $($_.Exception.Message)"
} finally {
  Remove-Item Env:MB_KS_PASS -ErrorAction SilentlyContinue
}
Read-Host '엔터를 누르면 닫힙니다' | Out-Null
