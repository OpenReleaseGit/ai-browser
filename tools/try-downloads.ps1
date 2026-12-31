# Clicks every kind of download on a small local site and fails unless each file arrives whole, under its own name.
param([string]$Dir = "build\windows")
$ErrorActionPreference = "Stop"
$Dir = (Resolve-Path $Dir).Path; $bad = 0
$site = Start-Process python -ArgumentList "$PSScriptRoot\download-server.py", "8399" -PassThru -NoNewWindow
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-downloads"
$to = Join-Path ([Environment]::GetFolderPath("UserProfile")) "Downloads"
Write-Host "Downloads folder: $to exists=$(Test-Path $to)"
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "--remote-debugging-port=9333", "http://127.0.0.1:8399/" -PassThru
Start-Sleep 9
function Run($js) {
  $t = (Invoke-RestMethod http://127.0.0.1:9333/json -TimeoutSec 5) | Where-Object { $_.type -eq "page" -and $_.url -eq "http://127.0.0.1:8399/" } | Select-Object -First 1
  if (!$t) { return "no page" }
  $cut = [Threading.CancellationTokenSource]::new(8000).Token
  $w = [Net.WebSockets.ClientWebSocket]::new(); $w.ConnectAsync($t.webSocketDebuggerUrl, $cut).Wait()
  $ask = [Text.Encoding]::UTF8.GetBytes((@{ id = 1; method = "Runtime.evaluate"; params = @{ expression = $js; userGesture = $true; returnByValue = $true } } | ConvertTo-Json))
  $w.SendAsync([ArraySegment[byte]]::new($ask), [Net.WebSockets.WebSocketMessageType]::Text, $true, $cut).Wait()
  $buf = [byte[]]::new(65536); $n = $w.ReceiveAsync([ArraySegment[byte]]::new($buf), $cut).Result.Count; $w.Dispose()
  [Text.Encoding]::UTF8.GetString($buf, 0, $n)
}
$want = [ordered]@{ plain = "plain.zip"; blank = "blank.zip"; noopener = "noopener.zip"; attr = "attr.txt"; moved = "moved.zip"; exe = "setup.exe"; pdf = "paper.pdf"; post = "posted.zip"; blob = "blob.txt"; late = "late.zip"; win = "win.zip"; frame = "frame.zip"; slow = "slow.zip" }
foreach ($id in $want.Keys) {
  $file = Join-Path $to $want[$id]
  Remove-Item "$file*" -Force -ErrorAction SilentlyContinue
  $said = try { Run "document.getElementById('$id').click()" } catch { "$_" }
  for ($i = 0; $i -lt 24 -and !(Test-Path $file); $i++) { Start-Sleep -Milliseconds 500 }
  $ok = Test-Path $file
  $mark = if ($ok) { "$(Get-Content -LiteralPath $file -Stream Zone.Identifier -Raw -ErrorAction SilentlyContinue)" -replace "\s+", " " }
  Write-Host "$(if ($ok) { 'ok  ' } else { 'FAIL' }) $id -> $($want[$id]) mark='$mark' $(if (!$ok) { $said })"
  if (!$ok) { $bad++ } elseif ($mark -notlike "*ZoneId=3*") { Write-Host "  lost its mark from the web"; $bad++ }
}
# Real sites, for the record: their trouble is not held against the build.
foreach ($u in "https://github.com/OpenReleaseGit/ai-browser/releases/latest/download/latest.json", "https://www.7-zip.org/a/7z2409-x64.exe", "https://github.com/OpenReleaseGit/ai-browser/archive/refs/heads/main.zip") {
  Run "(() => { const a = document.createElement('a'); a.href = '$u'; a.target = '_blank'; document.body.append(a); a.click() })()" | Out-Null; Start-Sleep 12
}
Write-Host "--- folder"; Get-ChildItem $to -Force | Format-Table Name, Length | Out-String | Write-Host
Write-Host "--- list"; Get-Content "$prof\downloads.json" -Raw -ErrorAction SilentlyContinue | Write-Host
Write-Host "--- alerts"; Get-Content "$prof\alerts.json" -Raw -ErrorAction SilentlyContinue | Write-Host
Get-Content "$prof\engine\chrome_debug.log" -ErrorAction SilentlyContinue | Select-Object -Last 15
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { $p.Kill($true) } }
$site.Kill()
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($bad) { throw "$bad downloads went wrong" }
