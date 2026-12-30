$ErrorActionPreference="Stop"
Set-Location "$PSScriptRoot\..\src-tauri"
$env:Path="$env:USERPROFILE\.cargo\bin;$env:Path"
cargo build --locked -j 2
if ($LASTEXITCODE) { throw "Native build failed" }
.\target\debug\nexora.exe
