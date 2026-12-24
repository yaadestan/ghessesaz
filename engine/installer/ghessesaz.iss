; The Windows installer; package.py runs it. Installs for one user, so it asks for no administrator password.
#ifndef Version
  #error Run it through package.py, which gives the version
#endif

[Setup]
AppId={{8E0B7C5D-52B4-4C0E-9A55-6B0A3C8E7F21}
AppName={cm:Name}
AppVersion={#Version}
AppVerName={cm:Name} {#Version}
AppPublisher=Sajjad Servatjoo
AppPublisherURL=https://github.com/yaadestan/ghessesaz
AppSupportURL=https://github.com/yaadestan/ghessesaz/issues
VersionInfoVersion={#Version}
DefaultDirName={autopf}\Ghessesaz
DefaultGroupName={cm:Name}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern dynamic
SetupIconFile=ghessesaz.ico
UninstallDisplayIcon={app}\ghessesaz.exe
OutputDir=..\dist
OutputBaseFilename=ghessesaz-windows-setup
Compression=lzma2/max
SolidCompression=yes
CloseApplications=force
RestartApplications=no
; Persian whatever the language of Windows; /LANG=en gives English.
ShowLanguageDialog=no
LanguageDetectionMethod=none

[Languages]
Name: "fa"; MessagesFile: "Farsi.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
fa.Name=قصه‌ساز
en.Name=Ghessesaz
fa.DeleteModels=مدل‌های دانلودشده هم پاک شوند؟%n%n%1%n%nاگر دوباره قصه‌ساز را نصب کنی، بدون آن‌ها باید از نو دانلود شوند. قصه‌هایت در مرورگر می‌مانند و پاک نمی‌شوند.
en.DeleteModels=Delete the downloaded models too?%n%n%1%n%nWithout them they are downloaded again if you reinstall Ghessesaz. Your stories stay in the browser and are not deleted.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[InstallDelete]
; Files of an older version would stay beside the new ones.
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\dist\ghessesaz\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{cm:Name}"; Filename: "{app}\ghessesaz.exe"
Name: "{autodesktop}\{cm:Name}"; Filename: "{app}\ghessesaz.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\ghessesaz.exe"; Description: "{cm:LaunchProgram,{cm:Name}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; The log of the program. Stories are in the browser, models are asked about below.
Type: filesandordirs; Name: "{localappdata}\Ghessesaz"

[Code]
// A running program holds its files. It has no window to close, so it is asked to through --quit.
procedure CloseProgram();
var
  Exe: String;
  Code: Integer;
begin
  Exe := ExpandConstant('{app}\ghessesaz.exe');
  if FileExists(Exe) then
    Exec(Exe, '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  CloseProgram();
  Result := '';
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Models: String;
begin
  if Step = usUninstall then
    CloseProgram();
  Models := ExpandConstant('{%USERPROFILE}\.ghessesaz\models');
  if (Step = usPostUninstall) and DirExists(Models) and not UninstallSilent then
    if MsgBox(FmtMessage(CustomMessage('DeleteModels'), [Models]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(Models, True, True, True);
end;
