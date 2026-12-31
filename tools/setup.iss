; Installs Lume for the current person, without administrator rights.
#define Root ".."
[Setup]
AppId={{6B0E5A0C-6E0E-4C55-9C1E-3F4B7C0A9D21}
AppName=Lume
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Lume
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Root}\build
OutputBaseFilename=LumeSetup
SetupIconFile={#Root}\assets\lume.ico
UninstallDisplayIcon={app}\lume.ico
Compression=lzma2/normal
SolidCompression=yes
SetupLogging=yes
WizardStyle=modern
CloseApplications=yes
UsePreviousAppDir=no
UsePreviousGroup=no
ChangesAssociations=yes
[InstallDelete]
; Earlier builds were called Glasstide, and Kinglet before that, and lived in their own folders.
Type: files; Name: "{autoprograms}\Glasstide.lnk"
Type: files; Name: "{autodesktop}\Glasstide.lnk"
Type: filesandordirs; Name: "{localappdata}\Programs\Kinglet"
Type: files; Name: "{autoprograms}\Kinglet.lnk"
Type: files; Name: "{autodesktop}\Kinglet.lnk"
[Files]
Source: "{#Root}\build\windows\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{autoprograms}\Lume"; Filename: "{app}\lume.exe"; IconFilename: "{app}\lume.ico"
Name: "{autodesktop}\Lume"; Filename: "{app}\lume.exe"; IconFilename: "{app}\lume.ico"; Check: OnDesktop
[Registry]
; Lets Windows offer Lume as the default browser. Only the person can choose it, in Windows' own settings.
; Everything after --single-argument is one address, whatever it holds, so a link cannot pass options.
Root: HKCU; Subkey: "Software\Classes\LumeHTML"; ValueType: string; ValueData: "Lume web page"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\LumeHTML\Application"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Lume"
Root: HKCU; Subkey: "Software\Classes\LumeHTML\Application"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\lume.ico"
Root: HKCU; Subkey: "Software\Classes\LumeHTML\DefaultIcon"; ValueType: string; ValueData: "{app}\lume.ico"
Root: HKCU; Subkey: "Software\Classes\LumeHTML\shell\open\command"; ValueType: string; ValueData: """{app}\lume.exe"" --single-argument %1"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume"; ValueType: string; ValueData: "Lume"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\DefaultIcon"; ValueType: string; ValueData: "{app}\lume.ico"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\shell\open\command"; ValueType: string; ValueData: """{app}\lume.exe"""
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Lume"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "A lightweight browser that watches out for you."
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\lume.ico"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities\StartMenu"; ValueType: string; ValueName: "StartMenuInternet"; ValueData: "Lume"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "LumeHTML"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "LumeHTML"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities\FileAssociations"; ValueType: string; ValueName: ".htm"; ValueData: "LumeHTML"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Lume\Capabilities\FileAssociations"; ValueType: string; ValueName: ".html"; ValueData: "LumeHTML"
Root: HKCU; Subkey: "Software\Classes\.htm\OpenWithProgids"; ValueType: string; ValueName: "LumeHTML"; ValueData: ""; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\.html\OpenWithProgids"; ValueType: string; ValueName: "LumeHTML"; ValueData: ""; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Lume"; ValueData: "Software\Clients\StartMenuInternet\Lume\Capabilities"; Flags: uninsdeletevalue
[Run]
Filename: "{app}\lume.exe"; Description: "Open Lume"; Flags: nowait postinstall skipifsilent
Filename: "{app}\lume.exe"; Flags: nowait; Check: Reopen
[Code]
var HadOldLink: Boolean;
function Updating: Boolean;
begin
  Result := ExpandConstant('{param:UPDATE|0}') = '1';
end;
function Reopen: Boolean;
begin
  Result := ExpandConstant('{param:REOPEN|0}') = '1';
end;
{ An update leaves the desktop as it is, but swaps a link with the old name for the new one. }
function OnDesktop: Boolean;
begin
  Result := HadOldLink or not Updating;
end;
{ The browser starts this on its way out. Give it time to finish closing. }
function InitializeSetup: Boolean;
var I: Integer;
begin
  I := 0;
  HadOldLink := FileExists(ExpandConstant('{autodesktop}\Glasstide.lnk'));
  while Updating and CheckForMutexes('LumeRunning,GlasstideRunning') and (I < 120) do begin
    Sleep(250);
    I := I + 1;
  end;
  { Still open after half a minute: leave it alone and try again next time. }
  Result := not (Updating and CheckForMutexes('LumeRunning,GlasstideRunning'));
end;
{ The old browser's last helper processes can hold its files a moment longer than the browser itself.
  An empty folder may stay behind; Lume removes that when it starts. }
procedure CurStepChanged(CurStep: TSetupStep);
var I: Integer; Old: String;
begin
  if CurStep <> ssPostInstall then Exit;
  Old := ExpandConstant('{localappdata}\Programs\Glasstide');
  I := 0;
  while DirExists(Old) and (I < 12) do begin
    if DelTree(Old, True, True, True) then Log('Removed the old program folder');
    if DirExists(Old) then Sleep(250);
    I := I + 1;
  end;
end;
