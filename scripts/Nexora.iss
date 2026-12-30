[Setup]
AppName=Nexora AI Preview
AppVersion=0.1.0
DefaultDirName={localappdata}\Programs\NexoraAI
PrivilegesRequired=lowest
OutputBaseFilename=Nexora-Setup
Compression=lzma2

[Files]
Source: "..\backend\app\*.py"; DestDir: "{app}\backend\app"
Source: "..\backend\start.py"; DestDir: "{app}\backend"
Source: "..\backend\requirements.txt"; DestDir: "{app}\backend"
Source: "..\frontend\dist\*"; DestDir: "{app}\frontend\dist"; Flags: recursesubdirs
Source: "..\Nexora.cmd"; DestDir: "{app}"

[Icons]
Name: "{userdesktop}\Nexora AI"; Filename: "{app}\Nexora.cmd"; WorkingDir: "{app}"
Name: "{userprograms}\Nexora AI"; Filename: "{app}\Nexora.cmd"; WorkingDir: "{app}"

[Run]
Filename: "python.exe"; Parameters: "-m venv ""{app}\.venv"""; Flags: waituntilterminated
Filename: "{app}\.venv\Scripts\python.exe"; Parameters: "-m pip install -r ""{app}\backend\requirements.txt"""; Flags: waituntilterminated