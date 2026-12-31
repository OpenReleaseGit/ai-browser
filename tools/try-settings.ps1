# Settings in a built Lume: every page has rows, a switch is kept, and a download folder can be picked
# in the Windows dialog.
param([string]$Dir = "build\windows", [string]$Shots = "build\shots")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Win {
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr w, uint m, IntPtr a, string b, uint how, uint ms, out IntPtr r);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr d, int id);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
  static string Name(IntPtr w) { var s = new StringBuilder(256); GetWindowText(w, s, 256); return s.ToString(); }
  static string Kind(IntPtr w) { var s = new StringBuilder(256); GetClassName(w, s, 256); return s.ToString(); }
  public static string[] Top() { var l = new List<string>(); EnumWindows((w, x) => { if (IsWindowVisible(w) && Name(w) != "") l.Add(Kind(w) + " '" + Name(w) + "'"); return true; }, IntPtr.Zero); return l.ToArray(); }
  public static IntPtr Dialog(string title) { var r = IntPtr.Zero; EnumWindows((w, x) => { if (IsWindowVisible(w) && Kind(w) == "#32770" && Name(w) == title) { r = w; return false; } return true; }, IntPtr.Zero); return r; }
  // Types into the dialog's folder box and presses its button.
  public static string Choose(IntPtr d, string path) {
    var box = IntPtr.Zero; var seen = "";
    EnumChildWindows(d, (w, x) => { if (Kind(w) == "Edit") { seen += GetDlgCtrlID(w) + " "; if (GetDlgCtrlID(w) == 1152) box = w; } return true; }, IntPtr.Zero);
    IntPtr r; if (box != IntPtr.Zero) SendMessageTimeout(box, 0x000C, IntPtr.Zero, path, 2, 3000, out r);
    var ok = GetDlgItem(d, 1); SetForegroundWindow(d); System.Threading.Thread.Sleep(500);
    PostMessage(ok, 0x00F5, IntPtr.Zero, IntPtr.Zero);  // BM_CLICK
    return "boxes: " + seen + "button: " + (ok == IntPtr.Zero ? "none" : Kind(ok) + " '" + Name(ok) + "'");
  }
}
"@
New-Item -ItemType Directory -Force $Shots | Out-Null
$Dir = (Resolve-Path $Dir).Path; $Shots = (Resolve-Path $Shots).Path; $bad = 0
function Snap($name) {
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $b.Save("$Shots\$name.png")
}
function Ask($js) {
  $page = (Invoke-RestMethod http://127.0.0.1:9333/json -TimeoutSec 5) | Where-Object url -like "glasstide://settings*" | Select-Object -First 1
  $ws = [Net.WebSockets.ClientWebSocket]::new(); $cut = [Threading.CancellationTokenSource]::new(8000).Token
  $ws.ConnectAsync($page.webSocketDebuggerUrl, $cut).Wait()
  $out = [Text.Encoding]::UTF8.GetBytes((@{ id = 1; method = "Runtime.evaluate"; params = @{ expression = $js; returnByValue = $true } } | ConvertTo-Json -Compress))
  $ws.SendAsync([ArraySegment[byte]]::new($out), [Net.WebSockets.WebSocketMessageType]::Text, $true, $cut).Wait()
  $in = [byte[]]::new(65536); $n = $ws.ReceiveAsync([ArraySegment[byte]]::new($in), $cut).Result.Count; $ws.Dispose()
  $r = [Text.Encoding]::UTF8.GetString($in, 0, $n) | ConvertFrom-Json
  if ($r.result.exceptionDetails) { throw "the page says: $($r.result.exceptionDetails.exception.description)" }
  $r.result.result.value
}
$prof = Join-Path ([IO.Path]::GetTempPath()) "lume-settings"
$pick = Join-Path (Resolve-Path build).Path "lume-picked"; New-Item -ItemType Directory -Force $pick | Out-Null
$p = Start-Process "$Dir\lume.exe" -ArgumentList "--profile=$($prof.Replace('\','/'))", "--remote-debugging-port=9333", "glasstide://settings/" -PassThru
Start-Sleep 9
try {
  foreach ($n in "General", "Appearance", "Accounts", "Assistant", "Passwords", "Autofill", "Privacy", "Security", "Masked tabs", "Shopping", "Performance", "About Lume") {
    Ask "show('$n')" | Out-Null; Start-Sleep -Milliseconds 700
    $rows = Ask "document.querySelectorAll('main .set').length"; Snap "settings-$($n.ToLower().Replace(' ', '-'))"
    Write-Host "$n`: $rows rows"; if ($rows -lt 1) { $bad++ }
  }
  Ask "show('Appearance'); document.querySelector('[data-key=`"look.home`"]').click()" | Out-Null
  Ask "show('General'); document.querySelector('[data-key=`"files.folder`"]').click()" | Out-Null
  $d = [IntPtr]::Zero
  for ($i = 0; $i -lt 20 -and $d -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 500; $d = [Win]::Dialog("Choose where to save files") }
  Snap "settings-folder"
  if ($d -eq [IntPtr]::Zero) { Write-Host "no folder dialog. Windows: $([Win]::Top() -join '; ')"; $bad++ }
  else { Start-Sleep 2; $said = [Win]::Choose($d, $pick); Write-Host "folder dialog open, $said"; Start-Sleep 3
    if ([Win]::Dialog("Choose where to save files") -ne [IntPtr]::Zero) { Write-Host "  one more press"; [Win]::Choose($d, $pick) | Out-Null; Start-Sleep 3 }
    if ([Win]::Dialog("Choose where to save files") -ne [IntPtr]::Zero) { Write-Host "  it is still open"; $bad++ } }
  if ($said -notlike "*Select Folder*") { Write-Host "the button has the wrong words"; $bad++ }
  $kept = Get-Content "$prof\settings.json" -Raw | ConvertFrom-Json
  Write-Host "home button=$($kept.'look.home') folder=$($kept.'files.folder')"
  if ($kept.'look.home' -ne "true" -or $kept.'files.folder' -notlike "*lume-picked") { $bad++; Write-Host "windows: $([Win]::Top() -join '; ')" }
} catch { Write-Host "settings: $_"; $bad++ }
if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "did not close by itself"; $bad++; $p.Kill($true) } }
Get-Process lume -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($bad) { throw "$bad problems in settings" }
