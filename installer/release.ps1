$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  & "$PSScriptRoot\build.ps1"
  $expected = Get-Content -Raw extension/manifest.json | ConvertFrom-Json
  $info = (Get-Item dist/InjexJs-Setup.exe).VersionInfo
  if ($info.ProductVersion.Trim() -ne $expected.version -or $info.ProductName.Trim() -cne $expected.name) {
    throw 'Installer metadata does not match the extension manifest.'
  }
  Compress-Archive -Path extension,README.md,example.user.js,CHANGELOG.md,DEVELOPMENT.md -DestinationPath dist/InjexJs.zip -Force
  $hashes = foreach ($file in Get-Item dist/InjexJs-Setup.exe,dist/InjexJs.zip) {
    (Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash.ToLowerInvariant() + '  ' + $file.Name
  }
  Set-Content dist/SHA256SUMS.txt -Value $hashes -Encoding Ascii
  $hashes
} finally {
  Pop-Location
}
