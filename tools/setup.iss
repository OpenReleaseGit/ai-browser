; Installs Glasstide for the current person, without administrator rights.
#define Root ".."
[Setup]
AppId={{6B0E5A0C-6E0E-4C55-9C1E-3F4B7C0A9D21}
AppName=Glasstide
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Glasstide
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Root}\build
OutputBaseFilename=GlasstideSetup
SetupIconFile={#Root}\assets\glasstide.ico
UninstallDisplayIcon={app}\glasstide.ico
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
UsePreviousAppDir=no
UsePreviousGroup=no
[InstallDelete]
; The first builds were called Kinglet and lived in their own folder.
Type: filesandordirs; Name: "{localappdata}\Programs\Kinglet"
Type: files; Name: "{autoprograms}\Kinglet.lnk"
Type: files; Name: "{autodesktop}\Kinglet.lnk"
[Files]
Source: "{#Root}\build\windows\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{autoprograms}\Glasstide"; Filename: "{app}\glasstide.exe"; IconFilename: "{app}\glasstide.ico"
Name: "{autodesktop}\Glasstide"; Filename: "{app}\glasstide.exe"; IconFilename: "{app}\glasstide.ico"; Check: not Updating
[Run]
Filename: "{app}\glasstide.exe"; Description: "Open Glasstide"; Flags: nowait postinstall skipifsilent
Filename: "{app}\glasstide.exe"; Flags: nowait; Check: Reopen
[Code]
function Updating: Boolean;
begin
  Result := ExpandConstant('{param:UPDATE|0}') = '1';
end;
function Reopen: Boolean;
begin
  Result := ExpandConstant('{param:REOPEN|0}') = '1';
end;
{ The browser starts this on its way out. Give it time to finish closing. }
function InitializeSetup: Boolean;
var I: Integer;
begin
  I := 0;
  while Updating and CheckForMutexes('GlasstideRunning') and (I < 120) do begin
    Sleep(250);
    I := I + 1;
  end;
  { Still open after half a minute: leave it alone and try again next time. }
  Result := not (Updating and CheckForMutexes('GlasstideRunning'));
end;
