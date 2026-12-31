[Setup]
AppName=InjexJs
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
AppVerName=InjexJs {#AppVersion}
DefaultDirName={localappdata}\InjexJs
DefaultGroupName=InjexJs
UsePreviousGroup=no
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
SetupIconFile=..\dist\setup.ico
UninstallDisplayIcon={app}\setup.ico
UninstallDisplayName=InjexJs
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir=..\dist
CloseApplications=no
#ifdef TestBuild
AppId=InjexJsTestOnly
CreateUninstallRegKey=no
OutputBaseFilename=InjexJs-Test
#else
AppId={{E3C0AD84-F4ED-4C1D-9B84-297B91FF981A}
OutputBaseFilename=InjexJs-Setup
#endif

[Files]
Source: "..\extension\*.js"; DestDir: "{app}\extension"; Flags: ignoreversion
Source: "..\extension\*.html"; DestDir: "{app}\extension"; Flags: ignoreversion
Source: "..\extension\style.css"; DestDir: "{app}\extension"; Flags: ignoreversion
Source: "..\extension\manifest.json"; DestDir: "{app}\extension"; Flags: ignoreversion
Source: "..\extension\ace\*.js"; DestDir: "{app}\extension\ace"; Flags: ignoreversion
Source: "..\extension\ace\LICENSE"; DestDir: "{app}\extension\ace"; Flags: ignoreversion
Source: "..\extension\icons\*.png"; DestDir: "{app}\extension\icons"; Flags: ignoreversion
Source: "..\extension\icons\LICENSE"; DestDir: "{app}\extension\icons"; Flags: ignoreversion
Source: "..\README.md"; DestDir: "{app}"; DestName: "Guide.txt"; Flags: ignoreversion
Source: "..\dist\setup.ico"; DestDir: "{app}"; Flags: ignoreversion

#ifndef TestBuild
[Icons]
Name: "{group}\Extension folder"; Filename: "{app}\extension"; IconFilename: "{app}\setup.ico"
Name: "{group}\Setup guide"; Filename: "{app}\Guide.txt"
Name: "{group}\Uninstall InjexJs"; Filename: "{uninstallexe}"
#endif

[Run]
Filename: "chrome.exe"; Parameters: "chrome://extensions"; Description: "Open Chrome's extensions page"; Flags: postinstall shellexec nowait skipifsilent

[Code]
var
  Previous: String;
  Folder: TNewEdit;

function InitializeSetup: Boolean;
var
  OldVersion, NewVersion: Int64;
  PreviousName: String;
begin
  Result := True;
  Previous := ''; PreviousName := '';
#ifndef TestBuild
  RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{E3C0AD84-F4ED-4C1D-9B84-297B91FF981A}_is1', 'DisplayVersion', Previous);
#endif
  // Earlier development packages used higher version numbers before release 1.0.0.
  if (Previous = '1.1.1') or (Previous = '1.1.0') or (Previous = '1.0.1') then begin
    RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{E3C0AD84-F4ED-4C1D-9B84-297B91FF981A}_is1', 'DisplayName', PreviousName);
    if ((PreviousName = 'ScriptDeck') and (Previous = '1.1.1')) or
       ((PreviousName = 'Script Injector Lite') and (Previous <> '1.1.1')) then Exit;
  end;
  if (Previous <> '') and StrToVersion(Previous, OldVersion) and StrToVersion('{#AppVersion}', NewVersion) then
    if ComparePackedVersion(OldVersion, NewVersion) > 0 then begin
      SuppressibleMsgBox('A newer version of InjexJs is installed. Use the latest installer.', mbError, MB_OK, IDOK);
      Result := False;
    end;
end;

procedure InitializeWizard;
begin
  Folder := TNewEdit.Create(WizardForm);
  Folder.Parent := WizardForm.FinishedPage;
  Folder.ReadOnly := True;
  Folder.Left := WizardForm.FinishedLabel.Left;
  Folder.Width := WizardForm.FinishedLabel.Width;
  Folder.Top := WizardForm.FinishedLabel.Top + ScaleY(116);
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpReady then begin
    if Previous = '{#AppVersion}' then WizardForm.NextButton.Caption := 'Repair'
    else if Previous <> '' then WizardForm.NextButton.Caption := 'Update';
    if Previous <> '' then
      WizardForm.ReadyLabel.Caption := 'Installed version ' + Previous + '. Setup will refresh the files in place. Reload the extension in Chrome when done.'
    else
      WizardForm.ReadyLabel.Caption := 'Setup installs InjexJs for your Windows account. If you already loaded InjexJs from a different folder, this copy will have a separate Chrome library.';
  end;
  if CurPageID <> wpFinished then Exit;
  Folder.Text := ExpandConstant('{app}\extension');
  WizardForm.RunList.Top := Folder.Top + Folder.Height + ScaleY(10);
  WizardForm.RunList.Height := WizardForm.FinishedPage.Height - WizardForm.RunList.Top - ScaleY(4);
  if Previous <> '' then
    WizardForm.FinishedLabel.Caption := 'Open chrome://extensions and click Reload on InjexJs. Keep the same folder to retain your Chrome library.'
  else begin
    WizardForm.FinishedLabel.Caption := '1. Open chrome://extensions and enable Developer mode.' + #13#10 +
      '2. Click Load unpacked and select the folder below.' + #13#10 +
      '3. Under Details, enable Allow User Scripts.';
    if not WizardSilent then
      try
        Folder.SelectAll;
        SendMessage(Folder.Handle, $0301, 0, 0);  // WM_COPY
        WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10#13#10 + 'Folder copied. Press Ctrl+V to paste it.';
      except
        Log('Clipboard unavailable. Copy the folder manually.');
      end;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    SuppressibleMsgBox('Setup files removed. To remove InjexJs from Chrome, open chrome://extensions and choose Remove. Removing the extension deletes its local library and vault.', mbInformation, MB_OK, IDOK);
end;

