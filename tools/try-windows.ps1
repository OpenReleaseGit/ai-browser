# Opens a built Glasstide on a few pages, saves a picture of each, and fails if it does not stay open.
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
  $p = Start-Process "$Dir\glasstide.exe" -ArgumentList $a -PassThru
  for ($i = 0; $i -lt 10 -and !$p.HasExited; $i++) { Start-Sleep 1 }
  $p.Refresh()
  $all = @(Get-Process glasstide -ErrorAction SilentlyContinue)
  $open = !$p.HasExited -and $p.MainWindowHandle -ne 0
  $mb = [int](($all | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)
  Write-Host "$name`: open=$open processes=$($all.Count) memory=${mb}MB title='$($p.MainWindowTitle)' exit=$($p.HasExited ? $p.ExitCode : '-')"
  Write-Host "  session: $(Get-Content "$prof\session.json" -Raw -ErrorAction SilentlyContinue)"
  Get-Content "$prof\engine\chrome_debug.log", "$Dir\debug.log" -ErrorAction SilentlyContinue | Select-Object -Last 6
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size)
  $b.Save("$Shots\$name.png")
  if (!$open) { $bad++ }
  elseif (!(Test-Path "$prof\session.json")) { Write-Host "  the core did not start"; $bad++ }
  if (!$p.HasExited) { $p.CloseMainWindow() | Out-Null; if (!$p.WaitForExit(8000)) { Write-Host "  did not close by itself"; $bad++; $p.Kill($true) } }
  Get-Process glasstide -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep 1
}
$cdb = "${env:ProgramFiles(x86)}\Windows Kits\10\Debuggers\x64\cdb.exe"
if ($bad -and (Test-Path $cdb)) {
  # Where it fell over.
  & $cdb -y "$((Resolve-Path build\obj).Path);$Dir" -g -G -c ".lines;.ecxr;kn 40;r;lm;q" "$Dir\glasstide.exe" "--profile=$([IO.Path]::GetTempPath().Replace('\','/'))glasstide-cdb" | Select-Object -Last 120
}
if ($bad) { throw "$bad problems in $($pages.Count) runs" }
