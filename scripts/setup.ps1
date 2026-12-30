$ErrorActionPreference = "Stop"
Set-Location "$PSScriptRoot\.."
if (!(Test-Path .venv\Scripts\python.exe)) { python -m venv .venv }
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install --dry-run -r backend/requirements.txt
if ($LASTEXITCODE) { throw "Python compatibility check failed" }
& $python -m pip install -r backend/requirements.txt
if ($LASTEXITCODE) { throw "Python install failed" }
& $python -m pip check
if ($LASTEXITCODE) { throw "Python dependency conflict" }
Set-Location frontend
npm.cmd ci --engine-strict
if ($LASTEXITCODE) { throw "Frontend install failed" }
npm.cmd run build
if ($LASTEXITCODE) { throw "Build failed" }
Set-Location ..
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut("$([Environment]::GetFolderPath('Desktop'))\Nexora AI.lnk")
$shortcut.TargetPath = "$PWD\Nexora.cmd"
$shortcut.WorkingDirectory = "$PWD"
$shortcut.Save()