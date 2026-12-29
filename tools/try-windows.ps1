# Opens a built Kinglet on a few pages, saves a picture of each, and fails if it does not stay open.
param([string]$Dir = "build\windows", [string]$Shots = "build\shots")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
New-Item -ItemType Directory -Force $Shots | Out-Null
$Dir = (Resolve-Path $Dir).Path; $Shots = (Resolve-Path $Shots).Path
$pages = [ordered]@{ newtab = ""; web = "https://example.com/"; google = "https://www.google.com/"; lookalike = "https://paypa1.com/"; settings = "kinglet://settings/"; monitor = "kinglet://shield/" }
$bad = 0
foreach ($name in $pages.Keys) {
  $prof = Join-Path ([IO.Path]::GetTempPath()) "kinglet-$name"
  $a = @("--profile=$($prof.Replace('\','/'))"); if ($pages[$name]) { $a += $pages[$name] }
  $p = Start-Process "$Dir\kinglet.exe" -ArgumentList $a -PassThru
  Start-Sleep 12
  $p.Refresh()
  $n = @(Get-Process kinglet -ErrorAction SilentlyContinue).Count
  $open = !$p.HasExited -and $p.MainWindowHandle -ne 0
  Write-Host "$name`: open=$open processes=$n title='$($p.MainWindowTitle)' exit=$($p.HasExited ? $p.ExitCode : '-')"
  Write-Host "  session: $(Get-Content "$prof\session.json" -Raw -ErrorAction SilentlyContinue)"
  Get-Content "$prof\engine\chrome_debug.log", "$Dir\debug.log" -ErrorAction SilentlyContinue | Select-Object -Last 8
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size)
  $b.Save("$Shots\$name.png")
  if (!$open) { $bad++ }
  elseif (!(Test-Path "$prof\session.json")) { Write-Host "  the core did not start"; $bad++ }
  if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $p.Kill($true) } }
  Get-Process kinglet -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep 1
}
if ($bad) { throw "$bad of $($pages.Count) runs failed" }
