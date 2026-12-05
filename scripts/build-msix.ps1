# Builds a signed MSIX package for the unpacked Electron app.
# ASCII-only on purpose: PowerShell 5.1 reads .ps1 as ANSI, so localized text
# lives in scripts/AppxManifest.template.xml (UTF-8) instead.
param(
  [string]$Version = '',
  [string]$OutputDir = '',
  [string]$Publisher = 'CN=Panhui Local Todo',
  [string]$PackageName = 'Panhui.LocalTodo'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)

if (-not $Version) {
  $pkgJson = [System.IO.File]::ReadAllText((Join-Path $root 'package.json'), [System.Text.Encoding]::UTF8)
  $Version = ($pkgJson | ConvertFrom-Json).version
}
if (-not $OutputDir) { $OutputDir = $root }
$msixVersion = "$Version.0"

$sdkRoot = 'C:\Program Files (x86)\Windows Kits\10\bin'
$makeappx = Get-ChildItem (Join-Path $sdkRoot '*\x64\makeappx.exe') -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
$signtool = Get-ChildItem (Join-Path $sdkRoot '*\x64\signtool.exe') -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
if (-not $makeappx) { throw 'makeappx.exe not found (install Windows SDK).' }
if (-not $signtool) { throw 'signtool.exe not found (install Windows SDK).' }

$source = Join-Path $root 'release\win-unpacked'
if (-not (Test-Path $source)) { throw "Missing $source - run 'npm run pack:win' first." }

$work = Join-Path $root 'build-msix'
$payload = Join-Path $work 'payload'
if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Path $payload -Force | Out-Null

Write-Host 'Copying app payload...'
Copy-Item -Path (Join-Path $source '*') -Destination $payload -Recurse -Force

$exe = Get-ChildItem $payload -Filter '*.exe' | Select-Object -First 1
if (-not $exe) { throw 'No .exe found in payload.' }

# --- Assets -------------------------------------------------------------
$assetsDir = Join-Path $payload 'Assets'
New-Item -ItemType Directory -Path $assetsDir -Force | Out-Null
$iconPng = Join-Path $root 'electron\icon.png'
$py = @"
from PIL import Image
import os
src = Image.open(os.environ['TODO_ICON']).convert('RGBA')
target = os.environ['TODO_ASSETS']
for name, size in [('Square44x44Logo.png', 44), ('Square150x150Logo.png', 150), ('StoreLogo.png', 50)]:
    src.resize((size, size), Image.LANCZOS).save(os.path.join(target, name))
print('assets written')
"@
$pyFile = Join-Path $work 'make-assets.py'
[System.IO.File]::WriteAllText($pyFile, $py, $utf8)
$env:TODO_ICON = $iconPng
$env:TODO_ASSETS = $assetsDir
python $pyFile | Out-Null

# --- Manifest -----------------------------------------------------------
$template = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'AppxManifest.template.xml'), [System.Text.Encoding]::UTF8)
$manifest = $template.Replace('{{VERSION}}', $msixVersion).
  Replace('{{PACKAGE_NAME}}', $PackageName).
  Replace('{{PUBLISHER}}', $Publisher).
  Replace('{{EXE_NAME}}', $exe.Name)
[System.IO.File]::WriteAllText((Join-Path $payload 'AppxManifest.xml'), $manifest, $utf8)

# --- Pack ---------------------------------------------------------------
$msixName = "Todo v$Version-x64.msix"
$msixPath = Join-Path $work $msixName
Write-Host 'Packing MSIX...'
& $makeappx.FullName pack /d $payload /p $msixPath /o
if ($LASTEXITCODE -ne 0) { throw "makeappx failed ($LASTEXITCODE)" }

# --- Certificate --------------------------------------------------------
$cert = Get-ChildItem Cert:\CurrentUser\My |
  Where-Object { $_.Subject -eq $Publisher -and $_.HasPrivateKey } |
  Sort-Object NotAfter -Descending | Select-Object -First 1
if (-not $cert) {
  Write-Host "Creating self-signed certificate for '$Publisher'..."
  $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $Publisher `
    -CertStoreLocation Cert:\CurrentUser\My -HashAlgorithm SHA256 -NotAfter (Get-Date).AddYears(10)
}
$cerPath = Join-Path $work 'Todo-Local-Publisher.cer'
Export-Certificate -Cert $cert -FilePath $cerPath -Type CERT | Out-Null

# --- Sign ---------------------------------------------------------------
Write-Host 'Signing MSIX...'
& $signtool.FullName sign /fd SHA256 /sha1 $cert.Thumbprint /a $msixPath
if ($LASTEXITCODE -ne 0) { throw "signtool failed ($LASTEXITCODE)" }

# --- Output -------------------------------------------------------------
$finalMsix = Join-Path $OutputDir $msixName
$finalCer = Join-Path $OutputDir 'Todo-Local-Publisher.cer'
Copy-Item $msixPath $finalMsix -Force
Copy-Item $cerPath $finalCer -Force

$sizeMb = [math]::Round((Get-Item $finalMsix).Length / 1MB, 1)
Write-Host ''
Write-Host "MSIX : $finalMsix ($sizeMb MB)"
Write-Host "CERT : $finalCer"
Write-Host 'Install (admin PowerShell required for the cert):'
Write-Host "  certutil -addstore -f Root `"$finalCer`""
Write-Host "  Add-AppxPackage `"$finalMsix`""
Write-Host 'The root cert MUST go to LocalMachine\Root: the AppX deployment service validates as SYSTEM.'
