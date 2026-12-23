; Inno Setup script for AnyMD Desktop. build.bat calls it with /DAppVersion=x.y.z

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#define AppExe "AnyMD.exe"

[Setup]
AppId={{93E69C31-AE72-4853-BCA4-12CDA6CF5122}
AppName=AnyMD Desktop
AppVersion={#AppVersion}
AppVerName=AnyMD Desktop {#AppVersion}
AppPublisher=AnyMD
VersionInfoVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\AnyMD
DisableProgramGroupPage=yes
DisableDirPage=yes
; Everything is installed for the current user, so no admin rights are needed.
PrivilegesRequired=lowest
MinVersion=10.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\release
OutputBaseFilename=AnyMD-Setup-{#AppVersion}
SetupIconFile=..\assets\icon.ico
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName=AnyMD Desktop
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
; Tells Explorer to reload its menus after installing and uninstalling.
ChangesAssociations=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\dist\AnyMD\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LICENSE"; DestDir: "{app}\licenses"; DestName: "AnyMD-LICENSE.txt"; Flags: ignoreversion
Source: "..\THIRD_PARTY_LICENSES.md"; DestDir: "{app}\licenses"; Flags: ignoreversion
Source: "..\licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; Remove libraries of an older version before copying the new ones.
Type: filesandordirs; Name: "{app}\_internal"

[Icons]
Name: "{userprograms}\AnyMD Settings"; Filename: "{app}\{#AppExe}"; Parameters: "--settings"

[Registry]
; One menu entry per supported file type. SystemFileAssociations adds the entry
; no matter which program opens the file type. "Player" keeps the entry visible
; when more than 15 files are selected.

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.docx"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pptx"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.txt"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.png"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.png\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpg"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpeg"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\AnyMD"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to Markdown with AnyMD"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\AnyMD"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\AnyMD"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\AnyMD\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

[Run]
Filename: "{app}\{#AppExe}"; Parameters: "--settings"; Description: "Open AnyMD Settings"; Flags: nowait postinstall skipifsilent unchecked

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM {#AppExe}"; Flags: runhidden; RunOnceId: "StopAnyMD"
; Removes the optional Windows 11 main menu entry. Does nothing if it is absent.
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -Command ""Get-AppxPackage -Name AnyMD.Desktop.ContextMenu | Remove-AppxPackage"""; Flags: runhidden; RunOnceId: "RemoveMainMenuEntry"

[UninstallDelete]
; Settings and logs. Converted files are never touched.
Type: files; Name: "{app}\AnyMDMenu.dll"
Type: dirifempty; Name: "{app}"
Type: filesandordirs; Name: "{userappdata}\AnyMD"
Type: filesandordirs; Name: "{localappdata}\AnyMD"
