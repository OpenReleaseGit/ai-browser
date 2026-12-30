# Installs Glasstide over an old Kinglet, pretends it is an old version, and lets it update itself from a
# release on this computer. Only for a throwaway machine: it changes the current person's installed programs.
param([Parameter(Mandatory)][string]$Setup, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = "Stop"
$Setup = (Resolve-Path $Setup).Path
$app = "$env:LOCALAPPDATA\Programs\Glasstide"; $data = "$env:LOCALAPPDATA\Glasstide"
function Wait-For([string]$What, [int]$Seconds, [scriptblock]$Test) {
  for ($i = 0; $i -lt $Seconds * 2; $i++) { if (& $Test) { Write-Host "ok: $What"; return }; Start-Sleep -Milliseconds 500 }
  Get-Content "$data\update.json", "build\web.log" -ErrorAction SilentlyContinue | Write-Host
  Get-ChildItem $data, "$data\update" -ErrorAction SilentlyContinue | Format-Table FullName, Length | Out-String | Write-Host
  throw "did not happen: $What"
}
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\Kinglet\engine", "$env:LOCALAPPDATA\Programs\Kinglet" | Out-Null
Set-Content "$env:LOCALAPPDATA\Kinglet\settings.json" '{"look.art":"ember"}'
Start-Process $Setup "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART" -Wait
Wait-For "installed, old Kinglet gone" 30 { (Test-Path "$app\glasstide.exe") -and !(Test-Path "$env:LOCALAPPDATA\Programs\Kinglet") }

$feed = "build\feed"; New-Item -ItemType Directory -Force $feed | Out-Null
Copy-Item $Setup $feed
$sha = (Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower()
@{ version = $Version; sha256 = $sha; size = (Get-Item $Setup).Length; url = "http://localhost:8099/GlasstideSetup.exe" } | ConvertTo-Json | Set-Content "$feed\latest.json"
$web = Start-Process python "-m http.server 8099 --bind 127.0.0.1 --directory $feed" -PassThru -RedirectStandardError build\web.log -RedirectStandardOutput build\web.out
try {
  Wait-For "test release is up" 30 { try { (Invoke-WebRequest http://localhost:8099/latest.json).StatusCode -eq 200 } catch { $false } }
  Set-Content "$app\ui\version.txt" "0.0.1" -NoNewline
  $p = Start-Process "$app\glasstide.exe" "--update-feed=http://localhost:8099/latest.json" -PassThru
  Wait-For "settings carried over from Kinglet" 20 { (Get-Content "$data\settings.json" -Raw -ErrorAction SilentlyContinue) -match "ember" }
  Wait-For "update downloaded and its SHA-256 checked" 60 { Test-Path "$data\update\ready.json" }
  # A second account is open: the update must wait for it, and it must take the update over.
  $second = "$data\accounts\a0000beef"; New-Item -ItemType Directory -Force $second | Out-Null
  $q = Start-Process "$app\glasstide.exe" "--account=a0000beef", "--update-feed=http://localhost:8099/latest.json" -PassThru
  Wait-For "second account open" 20 { $q.Refresh(); $q.MainWindowHandle -ne 0 }
  $p.Refresh(); $p.CloseMainWindow() | Out-Null
  Wait-For "browser closed" 20 { $p.HasExited }
  Wait-For "second account took the update over" 60 { "$(Get-Content "$second\update.json" -Raw -ErrorAction SilentlyContinue)" -match '"state":"ready"' }
  if ((Get-Content "$app\ui\version.txt" -Raw) -ne "0.0.1" -or (Get-Process GlasstideSetup* -ErrorAction SilentlyContinue)) { throw "the installer ran while an account was open" }
  $q.Refresh(); $q.CloseMainWindow() | Out-Null
  Wait-For "second account closed" 20 { $q.HasExited }
  Wait-For "update installed on quit" 120 { (Get-Content "$app\ui\version.txt" -Raw -ErrorAction SilentlyContinue) -eq $Version }
  Wait-For "installer finished" 60 { !(Get-Process GlasstideSetup* -ErrorAction SilentlyContinue) }
  Start-Process $Setup "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /UPDATE=1 /REOPEN=1"  # no -Wait: it would wait for the browser too
  Wait-For "opens again after Restart and update" 120 { Get-Process glasstide -ErrorAction SilentlyContinue }
  Wait-For "used installer cleaned up" 30 { !(Test-Path "$data\update") }
} finally {
  Get-Process glasstide -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Stop-Process $web.Id -Force -ErrorAction SilentlyContinue
}
