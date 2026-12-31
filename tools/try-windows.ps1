# Opens a built Lume on a few pages, saves a picture of each, and fails if it does not stay open.
param([string]$Dir = "build\windows", [string]$Shots = "build\shots")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
New-Item -ItemType Directory -Force $Shots | Out-Null
$Dir = (Resolve-Path $Dir).Path; $Shots = (Resolve-Path $Shots).Path
$pages = [ordered]@{ newtab = ""; web = "https://example.com/"; google = "https://www.google.com/"; gmail = "https://mail.google.com/"; terms = "https://policies.google.com/terms"; lookalike = "https://paypa1.com/"; settings = "glasstide://settings/"; shopping = "glasstide://shopping/"; monitor = "glasstide://shield/"; pdf = "glasstide://pdf/" }
$bad = 0
function Snap($name) {
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)  # no see-through black
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size)
  $b.Save("$Shots\$name.png")
}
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
# Your details: set up through the page itself, then the file must exist and give nothing away.
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-details"
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "--remote-debugging-port=9333", "glasstide://you/" -PassThru
Start-Sleep 8
function Ask($js, $where = "you") {
  $page = (Invoke-RestMethod http://127.0.0.1:9333/json) | Where-Object url -like "glasstide://$where*" | Select-Object -First 1
  $ws = New-Object Net.WebSockets.ClientWebSocket; $none = [Threading.CancellationToken]::None
  $ws.ConnectAsync($page.webSocketDebuggerUrl, $none).Wait()
  $out = [Text.Encoding]::UTF8.GetBytes((@{ id = 1; method = "Runtime.evaluate"; params = @{ expression = $js; returnByValue = $true } } | ConvertTo-Json -Compress))
  $ws.SendAsync([ArraySegment[byte]]::new($out), [Net.WebSockets.WebSocketMessageType]::Text, $true, $none).Wait()
  $in = New-Object byte[] 65536; $got = $ws.ReceiveAsync([ArraySegment[byte]]::new($in), $none)
  if (!$got.Wait(10000)) { throw "the page did not answer" }
  $n = $got.Result.Count; $ws.Dispose()
  ([Text.Encoding]::UTF8.GetString($in, 0, $n) | ConvertFrom-Json).result.result.value
}
try {
  Ask "send('you_make')" | Out-Null; Start-Sleep 3
  $code = Ask "document.querySelector('.code')?.textContent.length"
  Ask "send('you_code_done'); send('you_set', { key: 'name.first', label: 'First name', value: 'Quillfeather', old: '' })" | Out-Null; Start-Sleep 2
  $guard = Ask "document.querySelector('.guard')?.innerText"; Snap "details"
  $file = [IO.File]::ReadAllText("$prof\you.lume")
  Ask "send('you_lock')" | Out-Null; Start-Sleep 1
  $shut = Ask "!document.body.innerText.includes('Quillfeather') && [...document.querySelectorAll('input')].every((i) => i.value !== 'Quillfeather')"
  Ask "send('you_open', { code: '' })" | Out-Null; Start-Sleep 2
  $back = Ask "[...document.querySelectorAll('input')].some((i) => i.value === 'Quillfeather')"
  Write-Host "details: code=$code guard='$guard' size=$($file.Length) locked=$shut opened again=$back"
  if ($code -ne 39 -or $file.Contains("Quillfeather") -or !$shut -or !$back) { $bad++ }
} catch { Write-Host "details: $_"; $bad++ }
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
# Settings: every page has rows, a switch is kept, and a folder can be picked in the Windows dialog.
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-settings"; $pick = Join-Path (Resolve-Path build).Path "lume-picked"  # not under TEMP: SendKeys reads the ~ in RUNNER~1 as Enter
New-Item -ItemType Directory -Force $pick | Out-Null
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "--remote-debugging-port=9333", "glasstide://settings/" -PassThru
Start-Sleep 8
try {
  foreach ($n in "General", "Appearance", "Accounts", "Assistant", "Autofill", "Privacy", "Security", "Masked tabs", "Shopping", "Performance", "About Lume") {
    Ask "show('$n')" "settings" | Out-Null; Start-Sleep -Milliseconds 700
    $rows = Ask "document.querySelectorAll('main .set').length" "settings"; Snap "settings-$($n.ToLower().Replace(' ', '-'))"
    Write-Host "settings, $n`: $rows rows"; if ($rows -lt 1) { $bad++ }
  }
  Ask "show('Appearance'); document.querySelector('[data-key=`"look.home`"]').click()" "settings" | Out-Null
  Ask "show('General'); document.querySelector('[data-key=`"files.folder`"]').click()" "settings" | Out-Null; Start-Sleep 4
  $p.Refresh(); $front = $p.MainWindowTitle
  Snap "settings-folder"; [Windows.Forms.SendKeys]::SendWait($pick + "{ENTER}"); Start-Sleep 3
  $kept = Get-Content "$prof\settings.json" -Raw | ConvertFrom-Json
  Write-Host "settings: home button=$($kept.'look.home') folder=$($kept.'files.folder') window in front='$front'"
  if ($kept.'look.home' -ne "true" -or $kept.'files.folder' -notlike "*lume-picked") { $bad++ }
} catch { Write-Host "settings: $_"; $bad++ }
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
# Tabs, worked the way a person does: open, type, switch, look at them all, close.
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
Keys "{F12}" 5000; Snap "devtools"; Keys "{F12}" 900
Check "developer tools opened and closed" 6
Keys "^w" 200; Keys "^w" 200; Keys "^w" 200
Check "closed three tabs" 3
Keys "^+t" 1200; Check "brought one back" 4
for ($i = 0; $i -lt 6; $i++) { Keys "^t" 80 }; for ($i = 0; $i -lt 6; $i++) { Keys "^w" 80 }
Check "opened and closed six quickly" 4
Snap "after"
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
# Two accounts at once: separate folders and windows, and closing one leaves the other alone.
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-accounts"; $second = "$prof\accounts\a0000beef"
New-Item -ItemType Directory -Force $second | Out-Null
$root = "--profile=$($prof.Replace('\','/'))"
function Expect($what, $ok) { Write-Host "$what`: $ok"; if (!$ok) { $script:bad++ } }
$p = Start-Process "$Dir\lume.exe" -ArgumentList $root, "https://example.com/" -PassThru
$q = Start-Process "$Dir\lume.exe" -ArgumentList $root, "--account=a0000beef", "https://example.org/" -PassThru
Start-Sleep 12; $p.Refresh(); $q.Refresh()
Expect "two accounts, two windows" (!$p.HasExited -and !$q.HasExited -and $p.MainWindowHandle -ne 0 -and $q.MainWindowHandle -ne 0)
Expect "each has its own tabs" ("$(Get-Content "$prof\session.json" -Raw)" -like "*example.com*" -and "$(Get-Content "$second\session.json" -Raw)" -like "*example.org*")
Expect "each has its own cookies" ((Test-Path "$prof\engine\Default") -and (Test-Path "$second\engine\Default"))
Expect "the taskbar tells them apart" ($p.MainWindowTitle -ne $q.MainWindowTitle)
Write-Host "  titles: '$($p.MainWindowTitle)' and '$($q.MainWindowTitle)'"
Keys "^+m" 1500; Snap "accounts"; Keys "{ESC}"
$n = Start-Process "$Dir\lume.exe" -ArgumentList $root, "--account=a0000beef", "https://example.net/" -PassThru
Expect "opening an open account hands over" ($n.WaitForExit(8000)); Start-Sleep 7
Expect "and its page lands there" ("$(Get-Content "$second\session.json" -Raw)" -like "*example.net*")
$n = Start-Process "$Dir\lume.exe" -ArgumentList $root, "--account=a0000beef", "--close-account" -PassThru
Expect "one closes when asked" ($q.WaitForExit(10000)); $p.Refresh()
Expect "the other stays open" (!$p.HasExited -and $p.MainWindowHandle -ne 0)
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; Expect "and closes by itself" ($p.WaitForExit(8000)) }
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$cdb = "${env:ProgramFiles(x86)}\Windows Kits\10\Debuggers\x64\cdb.exe"
if ($bad -and (Test-Path $cdb)) {
  # Where it fell over.
  & $cdb -y "$((Resolve-Path build\obj).Path);$Dir" -g -G -c ".lines;.ecxr;kn 40;r;lm;q" "$Dir\lume.exe" "--profile=$([IO.Path]::GetTempPath().Replace('\','/'))glasstide-cdb" | Select-Object -Last 120
}
# Masked tabs on the real Tor network. Trouble on the way there is reported, not held against the build.
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-mask"
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "--remote-debugging-port=9333", "https://example.com/" -PassThru
# What a tab says, read through the engine's own port, which only this test opens.
function Page($like, $js) {
  try {
    $t = (Invoke-RestMethod http://127.0.0.1:9333/json -TimeoutSec 5) | Where-Object { $_.type -eq "page" -and $_.url -like $like } | Select-Object -First 1
    if (!$t) { return "" }
    $w = [Net.WebSockets.ClientWebSocket]::new(); $cut = [Threading.CancellationTokenSource]::new(8000).Token
    $w.ConnectAsync($t.webSocketDebuggerUrl, $cut).Wait()
    $ask = [Text.Encoding]::UTF8.GetBytes((@{ id = 1; method = "Runtime.evaluate"; params = @{ expression = $js; returnByValue = $true } } | ConvertTo-Json))
    $w.SendAsync([ArraySegment[byte]]::new($ask), [Net.WebSockets.WebSocketMessageType]::Text, $true, $cut).Wait()
    $buf = [byte[]]::new(65536); $n = 0
    do { $r = $w.ReceiveAsync([ArraySegment[byte]]::new($buf, $n, $buf.Length - $n), $cut).Result; $n += $r.Count } until ($r.EndOfMessage)
    $w.Dispose()
    ([Text.Encoding]::UTF8.GetString($buf, 0, $n) | ConvertFrom-Json).result.result.value
  } catch { "could not read: $_ ($($t.title) | $($t.url))" }
}
$say = "document.title + ' | ' + location.href + ' | ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 400)"
Start-Sleep 9
Keys "^+k" 2500; Snap "mask-new"
if (!(Get-Process tor -ErrorAction SilentlyContinue)) { Write-Host "Tor did not start"; $bad++ }
Keys "^l" 500; Keys "check.torproject.org" 500; Keys "{ENTER}" 1500; Snap "mask-connecting"
for ($i = 0; $i -lt 90 -and "$(Get-Content "$prof\tor\log.txt" -Raw -ErrorAction SilentlyContinue)" -notlike "*100%*"; $i++) { Start-Sleep 1 }
Write-Host "Tor after $i s:"; Get-Content "$prof\tor\log.txt" -ErrorAction SilentlyContinue | Select-Object -Last 8
Start-Sleep 25; Snap "mask-check"; Write-Host "  tor project: $(Page "*torproject*" $say)"
Write-Host "  machine: $(Page "*torproject*" "[navigator.userAgent, navigator.platform, navigator.hardwareConcurrency, navigator.deviceMemory, screen.width, screen.height, Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.languages].join(', ')")"
Keys "^l" 500; Keys "www.reddit.com" 500; Keys "{ENTER}" 40000; Snap "mask-reddit"; Write-Host "  reddit: $(Page "*reddit*" $say)"
if ("$(Get-Content "$prof\session.json", "$prof\history*" -Raw -ErrorAction SilentlyContinue)" -match "torproject|reddit") { Write-Host "a masked tab was written down"; $bad++ }
if ($p.HasExited) { Write-Host "masked tabs closed the browser"; $bad++ }
else { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
Start-Sleep 3
if (Get-Process tor -ErrorAction SilentlyContinue) { Write-Host "Tor was left running"; $bad++ }
Get-Process lume, tor -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($bad) { throw "$bad problems in $($pages.Count) runs" }
