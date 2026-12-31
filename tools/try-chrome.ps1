# Moves in from a real Chrome that is open at the time. With -Installed it instead checks what the installer
# told Windows, and opens links the way other programs do. Only for a throwaway machine.
param([Parameter(Mandatory)][string]$Exe, [string]$Shots = "build\shots", [switch]$Installed)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
New-Item -ItemType Directory -Force $Shots | Out-Null
$Exe = (Resolve-Path $Exe).Path; $Shots = (Resolve-Path $Shots).Path; $bad = 0
function Snap($name) {
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $b.Save("$Shots\$name.png")
}
function Expect($what, $ok) { Write-Host "$what`: $ok"; if (!$ok) { $script:bad++ } }
function Until([int]$seconds, [scriptblock]$test) { for ($i = 0; $i -lt $seconds * 4; $i++) { if (& $test) { return $true }; Start-Sleep -Milliseconds 250 }; $false }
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
  } catch { "could not read: $_" }
}
$say = "document.querySelector('main').innerText"
function Read-Saved($file) { "$(Get-Content $file -Raw -Encoding utf8 -ErrorAction SilentlyContinue)" }

if (!$Installed) {
  $from = Join-Path ([IO.Path]::GetTempPath()) "chrome from"
  New-Item -ItemType Directory -Force "$from\Default" | Out-Null
  $mark = { param($name, $url) @{ type = "url"; name = $name; url = $url; id = "9"; date_added = "13370000000000000" } }
  $folder = { param($name, $id, $kids) @{ type = "folder"; name = $name; id = "$id"; children = @($kids); date_added = "13370000000000000" } }
  $roots = @{ bookmark_bar = & $folder "Bookmarks bar" 1 @((& $mark "Plain" "https://plain.example/"), (& $folder "Work" 5 @(& $mark "Zoë" "https://work.example/"))); other = & $folder "Other bookmarks" 2 @(); synced = & $folder "Mobile bookmarks" 3 @() }
  @{ roots = $roots; version = 1 } | ConvertTo-Json -Depth 12 | Set-Content "$from\Default\Bookmarks" -Encoding utf8NoBOM
  $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
  Write-Host "Chrome $((Get-Item $chrome).VersionInfo.ProductVersion)"
  $c = Start-Process $chrome "--user-data-dir=`"$from`"", "--no-first-run", "--no-default-browser-check", "https://example.com/", "https://example.org/" -PassThru
  # Chrome keeps the newest pages in memory and writes them down some seconds later.
  function Names($file) {
    try { $f = [IO.File]::Open($file, "Open", "Read", "ReadWrite, Delete"); $b = [byte[]]::new($f.Length); $f.Read($b, 0, $b.Length) | Out-Null; $f.Dispose(); [Text.Encoding]::Latin1.GetString($b).Contains("example.org") } catch { $false }
  }
  Expect "Chrome wrote its history down" (Until 60 { (Names "$from\Default\History") -or (Names "$from\Default\History-wal") })
  Expect "Chrome is open" (!$c.HasExited)
  $env:LUME_CHROME_DIR = $from
  function Bring($name, $open) {
    $prof = Join-Path ([IO.Path]::GetTempPath()) "lume-$name"
    $p = Start-Process $Exe "--profile=$($prof.Replace('\','/'))", "--remote-debugging-port=9333", "glasstide://switch/" -PassThru
    Expect "$name`: the page offers Chrome" (Until 25 { (Page "glasstide://switch*" $say) -like "*Bring them over*" })
    Snap "$name-before"
    Page "glasstide://switch*" "[...document.querySelectorAll('button')].find((b) => b.textContent === 'Bring them over').click()" | Out-Null
    Expect "it finished" (Until 20 { (Page "glasstide://switch*" $say) -like $(if ($open) { "*Close every Chrome window and try again*" } else { "*Done. Chrome*" }) })
    Start-Sleep 6; Snap "$name-after"
    Write-Host (Page "glasstide://switch*" $say)
    $marks = @(Read-Saved "$prof\bookmarks.json" | ConvertFrom-Json); $seen = Read-Saved "$prof\history.json"; $tabs = Read-Saved "$prof\session.json"
    Expect "bookmarks and their folders" ($marks.Count -eq 2 -and $marks[0].folder -eq "" -and $marks[1].title -eq "Zoë" -and $marks[1].folder -eq "Work")
    Expect "history" ($seen -like "*example.com*" -and $seen -like "*example.org*" -and $seen -like "*Example Domain*")
    # Chrome locks its open tabs while it runs, and the page says so.
    if (!$open) { Expect "open tabs" ($tabs -like "*example.com*" -and $tabs -like "*example.org*") }
    Expect "the copies are gone" (!(Test-Path "$prof\moving"))
    $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Expect "it closes by itself" $false }
    Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  }
  Bring "chrome-open" $true
  Expect "Chrome is still open" (!$c.HasExited)
  $c.CloseMainWindow() | Out-Null; $c.WaitForExit(8000) | Out-Null
  Bring "chrome-closed" $false
  Stop-Process $c.Id -Force -ErrorAction SilentlyContinue
} else {
  Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 2
  $caps = (Get-ItemProperty HKCU:\Software\RegisteredApplications).Lume
  Expect "Windows knows Lume" ((Get-ItemProperty "HKCU:\$caps\URLAssociations").https -eq "LumeHTML")
  $line = (Get-ItemProperty HKCU:\Software\Classes\LumeHTML\shell\open\command).'(default)'
  Write-Host "  $line"
  Expect "links open this copy" ($line -eq "`"$Exe`" --single-argument %1")
  # Windows puts the address in and starts the line as it is.
  Add-Type -Name Raw -Namespace Win -MemberDefinition @"
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct SI { public int cb; public string a, b, c; public int d, e, f, g, h, i, j, k; public short l, m; public IntPtr n, o, p, q; }
[StructLayout(LayoutKind.Sequential)] public struct PI { public IntPtr p, t; public int pid, tid; }
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CreateProcessW(string app, System.Text.StringBuilder line, IntPtr a, IntPtr b, bool c, int d, IntPtr e, string f, ref SI si, out PI pi);
public static int Go(string line) { var si = new SI(); si.cb = Marshal.SizeOf(si); PI pi; return CreateProcessW(null, new System.Text.StringBuilder(line), IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref si, out pi) ? 0 : Marshal.GetLastWin32Error(); }
"@
  function Open-With($what) {
    # In C#, because PowerShell hands over an empty text where Windows wants nothing at all.
    $e = [Win.Raw]::Go($line.Replace("%1", $what)); if ($e) { throw "could not start: error $e" }
  }
  # A link goes to the account used last, which need not be the first one.
  function Read-Tabs { "$(Get-ChildItem "$env:LOCALAPPDATA\Lume\session.json", "$env:LOCALAPPDATA\Lume\accounts\*\session.json" -ErrorAction SilentlyContinue | ForEach-Object { "$($_.FullName) $(Read-Saved $_.FullName)" })" }
  Open-With 'https://example.com/first'
  Expect "a link starts Lume" (Until 25 { (Read-Tabs) -like "*example.com/first*" })
  # An address that tries to smuggle in options must stay an address.
  Open-With 'https://example.org/second" --remote-debugging-port=9444 --close-account --account=main "x'
  Expect "a second link lands in the open window" (Until 15 { (Read-Tabs) -like "*example.org/second*" })
  Expect "and cannot pass options" ($null -ne (Get-Process lume -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0))
  $file = Join-Path ([IO.Path]::GetTempPath()) "my page #1.html"; Set-Content $file "<title>From a file</title><h1>From a file</h1>"
  Open-With $file
  Expect "a file opens" (Until 15 { (Read-Tabs) -like "*From a file*" })
  if ($bad) { Write-Host (Read-Tabs); Get-Process lume -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $($_.Id) $($_.MainWindowTitle) $($_.CommandLine)" } }
  Snap "opened-from-outside"
  Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 2
  $p = Start-Process $Exe "--remote-debugging-port=9333", "glasstide://switch/" -PassThru
  Expect "the page can make it the default" (Until 25 { (Page "glasstide://switch*" $say) -like "*Make Lume the default*" })
  Page "glasstide://switch*" "send('move_default')" | Out-Null; Start-Sleep 6; Snap "windows-default-apps"
  Get-Process lume, SystemSettings -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
if ($bad) { throw "$bad problems" }
