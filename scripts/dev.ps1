Set-Location "$PSScriptRoot\..\frontend"
npm.cmd run build
if ($LASTEXITCODE) { throw "Build failed" }
Set-Location ..
.\Nexora.cmd