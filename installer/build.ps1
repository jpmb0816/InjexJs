param([switch]$TestBuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compiler = @(
  "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (!$compiler) { throw 'Install Inno Setup 6 to build InjexJs.' }
$version = (Get-Content -Raw -LiteralPath "$root\extension\manifest.json" | ConvertFrom-Json).version
if ($version -notmatch '^\d+(\.\d+){2,3}$') { throw 'Invalid version' }
New-Item -ItemType Directory -Force -Path "$root\dist" | Out-Null
& "$PSScriptRoot\make-ico.ps1" "$root\extension\icons" "$root\dist\setup.ico"
$flags = @('/Q', "/DAppVersion=$version")
if ($TestBuild) { $flags += '/DTestBuild=1' }
& $compiler @flags "$PSScriptRoot\setup.iss"
if ($LASTEXITCODE) { throw "ISCC exited with $LASTEXITCODE" }
