; Installs Kinglet for the current person, without administrator rights.
#define Root ".."
[Setup]
AppId={{6B0E5A0C-6E0E-4C55-9C1E-3F4B7C0A9D21}
AppName=Kinglet
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Kinglet
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Root}\build
OutputBaseFilename=KingletSetup
SetupIconFile={#Root}\assets\kinglet.ico
UninstallDisplayIcon={app}\kinglet.ico
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
[Files]
Source: "{#Root}\build\windows\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{autoprograms}\Kinglet"; Filename: "{app}\kinglet.exe"; IconFilename: "{app}\kinglet.ico"
Name: "{autodesktop}\Kinglet"; Filename: "{app}\kinglet.exe"; IconFilename: "{app}\kinglet.ico"
[Run]
Filename: "{app}\kinglet.exe"; Description: "Open Kinglet"; Flags: nowait postinstall skipifsilent
