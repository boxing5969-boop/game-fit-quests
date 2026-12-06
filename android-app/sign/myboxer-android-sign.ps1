# 마이복서153 안드로이드 앱 서명 (2026-12-06 · 153 확언 알림창 · 홈 위젯 판)
#   · GitHub 「안드로이드 앱 빌드」 결과물(myboxer-android-unsigned.zip 또는 그 안의 app-release.aab)을 이 폴더(android-app\sign)에 두고 실행한다.
#     zip 이면 스스로 풀고, 하위 폴더(bundle\release)의 .aab 도 찾는다.
#   · 업로드 키(.keystore/.jks)는 대표님이 파일 창에서 고른다 — 클로드는 키 파일을 열어 보지 않는다.
#   · 비밀번호는 대표님만 입력(화면에 안 보임 · 저장 안 함 · 3번까지 다시). 키 비밀번호가 저장소 비밀번호와 다르면 따로 묻는다.
#   · 서명 전에 키 지문이 사이트 assetlinks 지문과 같은지, 서명 뒤에 파일 서명이 맞는지(jar verified · 지문) 한 번 더 확인한다.
#   · 결과: myboxer-<버전>.aab → 플레이 콘솔(내부 테스트 → 프로덕션)
#   2026-12-06 고침: 자바 출력 영어로 고정(한글 윈도우에서 별칭 · 지문 읽기 어긋남 방지) · PowerShell 5.1 의 stderr 멈춤 피함 ·
#                    종료 코드 확인 · 자바 위치 더 찾기(JAVA_HOME · 안드로이드 스튜디오 · Adoptium) · 키 창 맨 앞에.
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot
$log = Join-Path $PSScriptRoot '_myboxer-sign.log'
function Say($m) { Write-Host $m; Add-Content -Path $log -Value $m -Encoding UTF8 }
function Stop-Here($m) { Say $m; Read-Host '엔터를 누르면 닫힙니다' | Out-Null; exit 1 }
Set-Content -Path $log -Value "==== 마이복서153 android sign $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ====" -Encoding UTF8

$KNOWN = @(
  '1C:BF:71:BC:49:EB:23:A1:FD:AD:57:DD:D6:3A:AB:82:61:DC:D7:5E:10:81:9E:3C:D6:69:BE:1E:B2:33:5C:94',
  '30:3B:50:06:8C:33:10:42:C7:1F:67:23:E7:A9:0E:95:16:3C:24:BA:34:A5:31:D4:63:46:49:57:87:9F:0F:8C'
)
# 자바 도구 글은 영어로 — 한글 윈도우면 별칭 목록 · 지문 줄 모양이 바뀐다
$JOPT = @('-J-Duser.language=en', '-J-Duser.country=US')

# 자바 도구 실행 — 윈도우 PowerShell 5.1 은 Stop 상태에서 stderr 한 줄(경고)만 나와도 멈추므로 잠깐 Continue
function Run-Tool($exe, [string[]]$argList) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $lines = @(& $exe @argList 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE }
  finally { $ErrorActionPreference = $old }
  return [pscustomobject]@{ Code = $code; Lines = $lines; Text = ($lines -join "`n") }
}
function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
function Find-Fp($text) {
  $m = [regex]::Match($text, 'SHA256:\s*([0-9A-F]{2}(?::[0-9A-F]{2}){31})')
  if ($m.Success) { return $m.Groups[1].Value } else { return $null }
}

# 1) 서명 전 .aab 찾기 (zip 이면 풀기)
function Find-Unsigned {
  Get-ChildItem -Path $PSScriptRoot -Filter '*.aab' -Recurse |
    Where-Object { $_.Name -notlike 'myboxer-*' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
}
$unsigned = Find-Unsigned
if (-not $unsigned) {
  $zip = Get-ChildItem -Path $PSScriptRoot -Filter '*.zip' | Where-Object { $_.Name -like 'myboxer-android-unsigned*' } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($zip) {
    $dest = Join-Path $PSScriptRoot 'unsigned'
    Expand-Archive -Path $zip.FullName -DestinationPath $dest -Force
    Say "압축 풀기: $($zip.Name)"
    $unsigned = Find-Unsigned
  }
}
if (-not $unsigned) { Stop-Here '서명 전 .aab 가 이 폴더에 없어요 (GitHub 「안드로이드 앱 빌드」 결과물 myboxer-android-unsigned 를 여기에)' }
Say "서명할 파일: $($unsigned.FullName.Substring($PSScriptRoot.Length + 1))"

# 2) 자바(jarsigner · keytool) 찾기
$cands = New-Object 'System.Collections.Generic.List[string]'
if ($env:JAVA_HOME) { $cands.Add($env:JAVA_HOME) }
foreach ($root in @(
    (Join-Path $env:USERPROFILE '.bubblewrap\jdk'), (Join-Path $env:USERPROFILE '.jdks'),
    (Join-Path $env:ProgramFiles 'Eclipse Adoptium'), (Join-Path $env:ProgramFiles 'Java'),
    (Join-Path $env:ProgramFiles 'Microsoft'), (Join-Path $env:ProgramFiles 'Zulu'))) {
  if (Test-Path $root) { Get-ChildItem $root -Directory | ForEach-Object { $cands.Add($_.FullName) } }
}
foreach ($p in @((Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'), (Join-Path $env:ProgramFiles 'Android\Android Studio\jre'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr'))) { $cands.Add($p) }
$jdk = $cands | Where-Object { $_ -and (Test-Path (Join-Path $_ 'bin\jarsigner.exe')) } | Select-Object -First 1
if (-not $jdk) {
  $w = Get-Command jarsigner.exe -ErrorAction SilentlyContinue
  if ($w) { $jdk = Split-Path (Split-Path $w.Source) }
}
if (-not $jdk) { Stop-Here 'NO_JAVA 자바(jarsigner)를 찾지 못했어요 — 클로드에게 알려 주세요' }
$jarsigner = Join-Path $jdk 'bin\jarsigner.exe'
$keytool = Join-Path $jdk 'bin\keytool.exe'
Say "자바: $jdk"

# 3) 키 파일 고르기 (창을 맨 앞에)
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = '마이복서153 업로드 키 파일 고르기 (10/20 구글 플레이 출시 때 쓴 키)'
$dlg.Filter = '키 파일 (*.keystore;*.jks)|*.keystore;*.jks|모든 파일 (*.*)|*.*'
$picked = $dlg.ShowDialog($owner)
$owner.Dispose()
if ($picked -ne [System.Windows.Forms.DialogResult]::OK) { Stop-Here '키 파일을 고르지 않아 멈췄어요' }
$ks = $dlg.FileName
Say "키 파일: $(Split-Path $ks -Leaf)"

try {
  # 4) 저장소 비밀번호 (3번까지)
  $list = $null
  for ($try = 1; $try -le 3; $try++) {
    $env:MB_KS_PASS = Read-Secret '키 저장소 비밀번호(store password)'
    $r = Run-Tool $keytool ($JOPT + @('-list', '-keystore', $ks, '-storepass:env', 'MB_KS_PASS'))
    if ($r.Code -eq 0) { $list = $r; break }
    Say "  비밀번호가 맞지 않거나 키 파일을 열 수 없어요 ($try/3)"
  }
  if (-not $list) { throw '저장소 비밀번호 3번 틀림' }

  # 5) 별칭 — 키가 하나면 그대로, 여러 개면 고르기
  $aliases = @($list.Lines | ForEach-Object { if ($_ -match '^(.+?), .*PrivateKeyEntry') { $Matches[1] } })
  if ($aliases.Count -eq 0) { throw '키 파일 안에 서명 키(PrivateKeyEntry)가 없어요' }
  $alias = $aliases[0]
  if ($aliases.Count -gt 1) {
    Say "키 별칭 목록: $($aliases -join ' · ')"
    $a = Read-Host "쓸 별칭 (엔터 = $alias)"
    if ($a) { $alias = $a }
  }
  Say "키 별칭: $alias"

  # 6) 키 지문 = 사이트 assetlinks 지문?
  $v = Run-Tool $keytool ($JOPT + @('-list', '-v', '-keystore', $ks, '-alias', $alias, '-storepass:env', 'MB_KS_PASS'))
  $fp = Find-Fp $v.Text
  if (-not $fp) { throw '키 지문을 읽지 못했어요' }
  Say "업로드 키 SHA256: $fp"
  if ($KNOWN -notcontains $fp) { throw 'WRONG_KEY 이 키는 사이트 assetlinks 지문과 달라요 — 플레이에 올라간 마이복서153 의 업로드 키가 아니에요' }
  Say '  → assetlinks 지문과 같아요'

  # 7) 서명 (키 비밀번호가 다르면 따로 · 3번까지)
  $ver = (Select-String -Path (Join-Path $PSScriptRoot '..\app\build.gradle') -Pattern 'versionName "([^"]+)"').Matches[0].Groups[1].Value
  $code = (Select-String -Path (Join-Path $PSScriptRoot '..\app\build.gradle') -Pattern 'versionCode (\d+)').Matches[0].Groups[1].Value
  $out = Join-Path $PSScriptRoot ("myboxer-$ver.aab")
  $signed = $false
  for ($try = 1; $try -le 3 -and -not $signed; $try++) {
    $kp = Read-Secret '키 비밀번호(key password) — 저장소 비밀번호와 같으면 그냥 엔터'
    if ($kp) { $env:MB_KEY_PASS = $kp } else { $env:MB_KEY_PASS = $env:MB_KS_PASS }
    $kp = $null
    Copy-Item $unsigned.FullName $out -Force
    $s = Run-Tool $jarsigner ($JOPT + @('-keystore', $ks, '-storepass:env', 'MB_KS_PASS', '-keypass:env', 'MB_KEY_PASS',
        '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', $out, $alias))
    if ($s.Code -eq 0 -and $s.Text -match 'jar signed') { $signed = $true }
    else {
      Remove-Item $out -Force -ErrorAction SilentlyContinue
      $why = ($s.Lines | Where-Object { $_.Trim() } | Select-Object -First 1)
      if ($why -match 'not a private key|Cannot recover key') { $why = '키 비밀번호가 저장소 비밀번호와 다른 것 같아요 — 키 비밀번호를 넣어 주세요' }
      Say "  서명 못 함 ($try/3): $why"
    }
  }
  if (-not $signed) { throw '서명 실패 (키 비밀번호 확인)' }

  # 8) 서명 확인 — jar verified + 파일 속 인증서 지문
  $chk = Run-Tool $jarsigner ($JOPT + @('-verify', $out))
  if ($chk.Text -notmatch 'jar verified') { throw "서명 확인 실패: $($chk.Lines | Select-Object -First 1)" }
  $pc = Run-Tool $keytool ($JOPT + @('-printcert', '-jarfile', $out))
  $fp2 = Find-Fp $pc.Text
  if ($KNOWN -notcontains $fp2) { throw "서명된 파일 지문이 달라요: $fp2" }
  $mb = [math]::Round((Get-Item $out).Length / 1MB, 2)
  Say "VERIFIED jar verified · 지문 $($fp2.Substring(0, 11))… · 버전 $ver (코드 $code) · $mb MB"
  Say "SIGNED_AAB $(Split-Path $out -Leaf)"
  Say 'DONE'
  Start-Process explorer.exe "/select,`"$out`""
} catch {
  Say "멈춤: $($_.Exception.Message)"
} finally {
  Remove-Item Env:MB_KS_PASS -ErrorAction SilentlyContinue
  Remove-Item Env:MB_KEY_PASS -ErrorAction SilentlyContinue
}
Read-Host '엔터를 누르면 닫힙니다' | Out-Null
