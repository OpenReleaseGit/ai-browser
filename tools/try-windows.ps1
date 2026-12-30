# Opens a built Lume on a few pages, saves a picture of each, and fails if it does not stay open.
param([string]$Dir = "build\windows", [string]$Shots = "build\shots")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
New-Item -ItemType Directory -Force $Shots | Out-Null
$Dir = (Resolve-Path $Dir).Path; $Shots = (Resolve-Path $Shots).Path
$pages = [ordered]@{ newtab = ""; web = "https://example.com/"; google = "https://www.google.com/"; gmail = "https://mail.google.com/"; terms = "https://policies.google.com/terms"; lookalike = "https://paypa1.com/"; settings = "glasstide://settings/"; monitor = "glasstide://shield/" }
$bad = 0
foreach ($name in $pages.Keys) {
  $prof = Join-Path ([IO.Path]::GetTempPath()) "glasstide-$name"
  $a = @("--profile=$($prof.Replace('\','/'))"); if ($pages[$name]) { $a += $pages[$name] }
  $p = Start-Process "$Dir\lume.exe" -ArgumentList $a -PassThru
  for ($i = 0; $i -lt 10 -and !$p.HasExited; $i++) { Start-Sleep 1 }
  $p.Refresh()
  $all = @(Get-Process lume -ErrorAction SilentlyContinue)
  $open = !$p.HasExited -and $p.MainWindowHandle -ne 0
  $mb = [int](($all | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)
  Write-Host "$name`: open=$open processes=$($all.Count) memory=${mb}MB title='$($p.MainWindowTitle)' exit=$($p.HasExited ? $p.ExitCode : '-')"
  Write-Host "  session: $(Get-Content "$prof\session.json" -Raw -ErrorAction SilentlyContinue)"
  Get-Content "$prof\engine\chrome_debug.log", "$Dir\debug.log" -ErrorAction SilentlyContinue | Select-Object -Last 6
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)  # no see-through black
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size)
  $b.Save("$Shots\$name.png")
  if (!$open) { $bad++ }
  elseif (!(Test-Path "$prof\session.json")) { Write-Host "  the core did not start"; $bad++ }
  if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
  Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep 1
}
# Tabs, worked the way a person does: open, type, switch, look at them all, close.
function Snap($name) {
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)  # no see-through black
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size)
  $b.Save("$Shots\$name.png")
}
$prof = Join-Path ([IO.Path]::GetTempPath()) "glasstide-tabs"
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "https://example.com/" -PassThru
Start-Sleep 9
$shell = New-Object -ComObject WScript.Shell
function Keys($k, $ms = 350) {
  $p.Refresh(); if ($p.HasExited -or $p.MainWindowHandle -eq 0) { return }
  $shell.AppActivate($p.Id) | Out-Null; [Windows.Forms.SendKeys]::SendWait($k); Start-Sleep -Milliseconds $ms
}
function Tabs { Start-Sleep 6; $j = Get-Content "$prof\session.json" -Raw -ErrorAction SilentlyContinue; if ($j) { @($j | ConvertFrom-Json).Count } else { 0 } }
function Check($what, $want) {
  $p.Refresh(); $n = Tabs
  $ok = !$p.HasExited -and $p.MainWindowHandle -ne 0 -and $n -eq $want
  Write-Host "$what`: window=$(!$p.HasExited -and $p.MainWindowHandle -ne 0) tabs=$n (want $want)"
  if (!$ok) { $script:bad++ }
}
foreach ($u in "example.org", "www.google.com", "example.net", "policies.google.com/terms", "example.com/five") { Keys "^t" 60; Keys "$u" 300; Keys "{ENTER}" 1500 }
Check "opened five tabs" 6
# Keys typed the instant a tab opens must all arrive.
foreach ($u in "example.org", "www.google.com", "example.net", "policies.google.com/terms", "example.com/five") { if ("$(Get-Content "$prof\session.json" -Raw)" -notlike "*$u*") { Write-Host "  lost typing: $u"; $bad++ } }
for ($i = 0; $i -lt 14; $i++) { Keys "^{TAB}" 90 }
Keys "^2" 900; Keys "^3" 1200; Snap "tabs"
Keys "^l" 900; Snap "command"; Keys "{ESC}"
Keys "^l" 500; Keys "yout" 900; Snap "finish"; Keys "{ESC}"
Keys "^+a" 1200; Snap "all-tabs"; Keys "{ESC}"
Keys "^e" 1800; Snap "assistant"; Keys "^e"
Keys "^w" 200; Keys "^w" 200; Keys "^w" 200
Check "closed three tabs" 3
Keys "^+t" 1200; Check "brought one back" 4
for ($i = 0; $i -lt 6; $i++) { Keys "^t" 80 }; for ($i = 0; $i -lt 6; $i++) { Keys "^w" 80 }
Check "opened and closed six quickly" 4
Snap "after"
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
# Masked tabs on the real Tor network. Trouble on the way there is reported, not held against the build.
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-mask"
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "https://example.com/" -PassThru
Start-Sleep 9
Keys "^+k" 2500; Snap "mask-new"
if (!(Get-Process tor -ErrorAction SilentlyContinue)) { Write-Host "Tor did not start"; $bad++ }
Keys "^l" 500; Keys "check.torproject.org" 500; Keys "{ENTER}" 1500; Snap "mask-connecting"
for ($i = 0; $i -lt 90 -and "$(Get-Content "$prof\tor\log.txt" -Raw -ErrorAction SilentlyContinue)" -notlike "*100%*"; $i++) { Start-Sleep 1 }
Write-Host "Tor after $i s:"; Get-Content "$prof\tor\log.txt" -ErrorAction SilentlyContinue | Select-Object -Last 8
Start-Sleep 25; Snap "mask-check"
$p.Refresh(); Write-Host "  title: $($p.MainWindowTitle)"
Keys "^l" 500; Keys "www.reddit.com" 500; Keys "{ENTER}" 40000; Snap "mask-reddit"
$p.Refresh(); Write-Host "  title: $($p.MainWindowTitle)"
if ("$(Get-Content "$prof\session.json", "$prof\history*" -Raw -ErrorAction SilentlyContinue)" -match "torproject|reddit") { Write-Host "a masked tab was written down"; $bad++ }
if ($p.HasExited) { Write-Host "masked tabs closed the browser"; $bad++ }
else { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
Start-Sleep 3
if (Get-Process tor -ErrorAction SilentlyContinue) { Write-Host "Tor was left running"; $bad++ }
Get-Process lume, tor -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$cdb = "${env:ProgramFiles(x86)}\Windows Kits\10\Debuggers\x64\cdb.exe"
if ($bad -and (Test-Path $cdb)) {
  # Where it fell over.
  & $cdb -y "$((Resolve-Path build\obj).Path);$Dir" -g -G -c ".lines;.ecxr;kn 40;r;lm;q" "$Dir\lume.exe" "--profile=$([IO.Path]::GetTempPath().Replace('\','/'))glasstide-cdb" | Select-Object -Last 120
}
if ($bad) { throw "$bad problems in $($pages.Count) runs" }
