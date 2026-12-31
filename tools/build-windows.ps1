# Builds Lume for Windows into build\windows. Needs cl, lld-link, cmake and ninja in a Visual Studio
# x64 developer prompt, and Blood on PATH. -Cef is an unpacked CEF binary distribution, -Tor an unpacked Tor
# Expert Bundle; without it masked tabs need a proxy or a VPN.
param([Parameter(Mandatory)][string]$Cef, [string]$Out = "build\windows", [string]$Version = "", [string]$Tor = "")
$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $true
Set-Location "$PSScriptRoot\.."
$Cef = (Resolve-Path $Cef).Path
New-Item -ItemType Directory -Force $Out, build\obj | Out-Null
$Out = (Resolve-Path $Out).Path

$flags = "/nologo", "/std:c++20", "/O2", "/Z7", "/MT", "/EHsc", "/W3", "/DNDEBUG", "/DNOMINMAX", "/DUNICODE", "/D_UNICODE", "/D_WIN32_WINNT=0x0A00", "/I$Cef"
# The same compiler as the CEF wrapper below: clang passes CefRefPtr in a register and cl does not.
cl @flags /c host\host.cc /Fobuild\obj\host.obj
cl @flags /c host\platform_win.cc /Fobuild\obj\platform.obj
cl @flags /c host\opinion_win.cc /Fobuild\obj\opinion.obj
cl @flags /c host\vault_win.cc /Fobuild\obj\vault.obj

# Any 64-bit processor, not only those with AVX2.
$env:BLOOD_CPU = "x86-64"
Push-Location core
blood build glasstide --emit cdylib -o "$Out\lume_core.dll"
Pop-Location

if (!(Test-Path build\cef\libcef_dll_wrapper\libcef_dll_wrapper.lib)) {
  cmake -S $Cef -B build\cef -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_COMPILER=cl -DCMAKE_CXX_COMPILER=cl
  cmake --build build\cef --target libcef_dll_wrapper
}

lld-link /nologo /dll /debug /opt:ref /opt:icf /pdb:build\obj\lume.pdb "/out:$Out\lume.dll" build\obj\host.obj build\obj\platform.obj build\obj\opinion.obj build\obj\vault.obj `
  build\cef\libcef_dll_wrapper\libcef_dll_wrapper.lib "$Cef\Release\libcef.lib" `
  /DELAYLOAD:libcef.dll delayimp.lib user32.lib shell32.lib ole32.lib oleaut32.lib crypt32.lib advapi32.lib gdi32.lib comdlg32.lib wintrust.lib bcrypt.lib ncrypt.lib runtimeobject.lib

cl @flags host\opinion_test.cc build\obj\opinion.obj /Fobuild\obj\opinion_test.obj /Febuild\obj\opinion_test.exe /link user32.lib ole32.lib crypt32.lib wintrust.lib

# The vault guards people's details, so it proves itself on every build.
cl @flags host\vault_test.cc build\obj\vault.obj /Fobuild\obj\vault_test.obj /Febuild\obj\vault_test.exe /link user32.lib ole32.lib oleaut32.lib crypt32.lib advapi32.lib bcrypt.lib ncrypt.lib runtimeobject.lib
& build\obj\vault_test.exe build\obj\test.lume

Copy-Item "$Cef\Release\*" $Out -Recurse -Force -Exclude *.lib, bootstrapc.exe, bootstrap.exe
Copy-Item "$Cef\Release\bootstrap.exe" "$Out\lume.exe" -Force
Copy-Item "$Cef\Resources\*" $Out -Recurse -Force
Copy-Item ui $Out -Recurse -Force
if ($Version) { Set-Content "$Out\ui\version.txt" $Version -NoNewline }
Copy-Item assets\lume.ico $Out -Force
Copy-Item "$Cef\LICENSE.txt" "$Out\LICENSE.chromium-embedded.txt" -Force
if (Test-Path "$Cef\CREDITS.html") { Copy-Item "$Cef\CREDITS.html" $Out -Force }
if ($Tor) {
  New-Item -ItemType Directory -Force "$Out\tor" | Out-Null
  Copy-Item "$Tor\tor\tor.exe", "$Tor\data\geoip", "$Tor\data\geoip6" "$Out\tor" -Force
  Get-ChildItem "$Tor\docs" -Filter *.txt -ErrorAction SilentlyContinue | Copy-Item -Destination "$Out\tor" -Force
}
Get-ChildItem $Out | Format-Table Name, Length
