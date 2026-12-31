# Lets the last Glasstide update itself into Lume, then lets Lume update itself, both from a release on this
# computer. Only for a throwaway machine: it changes the current person's installed programs.
param([Parameter(Mandatory)][string]$Setup, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = "Stop"
$Setup = (Resolve-Path $Setup).Path
$app = "$env:LOCALAPPDATA\Programs\Lume"; $data = "$env:LOCALAPPDATA\Lume"
function Wait-For([string]$What, [int]$Seconds, [scriptblock]$Test) {
  for ($i = 0; $i -lt $Seconds * 2; $i++) { if (& $Test) { Write-Host "ok: $What"; return }; Start-Sleep -Milliseconds 500 }
  Get-Content "$data\update.json", "build\web.log" -ErrorAction SilentlyContinue | Write-Host
  Get-ChildItem $data, "$data\update" -ErrorAction SilentlyContinue | Format-Table FullName, Length | Out-String | Write-Host
  Get-Process lume*, glasstide* -ErrorAction SilentlyContinue | Format-Table Id, Name, StartTime, MainWindowHandle | Out-String | Write-Host
  Get-ChildItem $old, $app, $oldData, $link -ErrorAction SilentlyContinue | Format-Table FullName, Length | Out-String | Write-Host
  Get-ChildItem $env:TEMP -Filter "Setup Log*" | Sort-Object LastWriteTime | Select-Object -Last 1 | Get-Content -Tail 60 | Write-Host
  throw "did not happen: $What"
}
# The last release with the old name, as people have it today.
$old = "$env:LOCALAPPDATA\Programs\Glasstide"; $oldData = "$env:LOCALAPPDATA\Glasstide"
$link = "$([Environment]::GetFolderPath('Desktop'))"
Invoke-WebRequest "https://github.com/OpenReleaseGit/ai-browser/releases/download/v0.1.20/GlasstideSetup.exe" -OutFile build\old.exe
Start-Process (Resolve-Path build\old.exe).Path "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART" -Wait
Wait-For "Glasstide installed" 30 { (Test-Path "$old\glasstide.exe") -and (Test-Path "$link\Glasstide.lnk") }
New-Item -ItemType Directory -Force $oldData | Out-Null
Set-Content "$oldData\settings.json" '{"look.art":"ember"}'

$feed = "build\feed"; New-Item -ItemType Directory -Force $feed | Out-Null
Copy-Item $Setup "$feed\GlasstideSetup.exe"
$sha = (Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower()
@{ version = $Version; sha256 = $sha; size = (Get-Item $Setup).Length; url = "http://localhost:8099/GlasstideSetup.exe" } | ConvertTo-Json | Set-Content "$feed\latest.json"
$web = Start-Process python "-m http.server 8099 --bind 127.0.0.1 --directory $feed" -PassThru -RedirectStandardError build\web.log -RedirectStandardOutput build\web.out
try {
  Wait-For "test release is up" 30 { try { (Invoke-WebRequest http://localhost:8099/latest.json).StatusCode -eq 200 } catch { $false } }
  $p = Start-Process "$old\glasstide.exe" "--update-feed=http://localhost:8099/latest.json" -PassThru
  Wait-For "Glasstide downloaded Lume" 60 { Test-Path "$oldData\update\ready.json" }
  Start-Sleep 2; $p.Refresh(); Write-Host "asked it to close: $($p.CloseMainWindow())"
  Wait-For "Glasstide closed" 30 { $p.HasExited }
  Wait-For "Glasstide replaced by Lume" 120 { (Test-Path "$app\lume.exe") -and !(Get-ChildItem $old -ErrorAction SilentlyContinue) -and (Test-Path "$link\Lume.lnk") -and !(Test-Path "$link\Glasstide.lnk") }
  Wait-For "first installer finished" 60 { !(Get-Process GlasstideSetup* -ErrorAction SilentlyContinue) }
  Set-Content "$app\ui\version.txt" "0.0.1" -NoNewline
  $p = Start-Process "$app\lume.exe" "--update-feed=http://localhost:8099/latest.json" -PassThru
  Wait-For "settings carried over from Glasstide" 20 { (Get-Content "$data\settings.json" -Raw -ErrorAction SilentlyContinue) -match "ember" }
  Wait-For "old program folder gone" 20 { !(Test-Path $old) }
  # Not ready.json: the one Glasstide left behind is there for a moment, until Lume throws it away.
  Wait-For "update downloaded and its SHA-256 checked" 60 { "$(Get-Content "$data\update.json" -Raw -ErrorAction SilentlyContinue)" -match '"mine":"0\.0\.1","state":"ready"' }
  # A request to close is lost while there is no window.
  Wait-For "window is up" 30 { $p.Refresh(); $p.MainWindowHandle -ne 0 }
  # A second account is open: the update must wait for it, and it must take the update over.
  $second = "$data\accounts\a0000beef"; New-Item -ItemType Directory -Force $second | Out-Null
  $q = Start-Process "$app\lume.exe" "--account=a0000beef", "--update-feed=http://localhost:8099/latest.json" -PassThru
  Wait-For "second account open" 20 { $q.Refresh(); $q.MainWindowHandle -ne 0 }
  $p.Refresh(); Write-Host "asked it to close: $($p.CloseMainWindow())"
  Wait-For "browser closed" 20 { $p.HasExited }
  Wait-For "second account took the update over" 60 { "$(Get-Content "$second\update.json" -Raw -ErrorAction SilentlyContinue)" -match '"state":"ready"' }
  if ((Get-Content "$app\ui\version.txt" -Raw) -ne "0.0.1" -or (Get-Process LumeSetup* -ErrorAction SilentlyContinue)) { throw "the installer ran while an account was open" }
  $q.Refresh(); $q.CloseMainWindow() | Out-Null
  Wait-For "second account closed" 20 { $q.HasExited }
  Wait-For "update installed on quit" 120 { (Get-Content "$app\ui\version.txt" -Raw -ErrorAction SilentlyContinue) -eq $Version }
  Wait-For "installer finished" 60 { !(Get-Process LumeSetup*, GlasstideSetup* -ErrorAction SilentlyContinue) }
  # "Restart and update" runs the installer from inside the old data folder, which then has to move.
  Rename-Item $data "Glasstide"; New-Item -ItemType Directory -Force "$oldData\update" | Out-Null
  Copy-Item $Setup "$oldData\update\GlasstideSetup.exe"
  Start-Process "$oldData\update\GlasstideSetup.exe" "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /UPDATE=1 /REOPEN=1"  # no -Wait: it would wait for the browser too
  Wait-For "opens again after Restart and update" 120 { Get-Process lume -ErrorAction SilentlyContinue }
  Wait-For "data folder moved while the installer ended" 30 { (Test-Path "$data\settings.json") -and !(Test-Path $oldData) }
  Wait-For "used installer cleaned up" 30 { !(Test-Path "$data\update") }
} finally {
  Get-Process lume, glasstide -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Stop-Process $web.Id -Force -ErrorAction SilentlyContinue
}
