# Adds AnyMD to the main context menu of Windows 11. Needs the signed package.
$ErrorActionPreference = 'Stop'
$app = "$env:LOCALAPPDATA\Programs\AnyMD"
$out = Join-Path $PSScriptRoot 'out'

if ([Environment]::OSVersion.Version.Build -lt 22000) { throw 'This menu entry needs Windows 11.' }
if (-not (Test-Path "$app\AnyMD.exe")) { throw 'Install AnyMD with AnyMD-Setup first.' }
foreach ($file in 'AnyMDMenu.dll', 'AnyMDMenu.msix') {
    if (-not (Test-Path "$out\$file")) { throw "$file is missing. Run build-menu.ps1 first." }
}
$signature = Get-AuthenticodeSignature "$out\AnyMDMenu.msix"
if ($signature.Status -ne 'Valid') {
    throw "Windows does not trust the signature of the package ($($signature.Status)). See README.md."
}

# Remove an older version first, because it can keep the DLL in use.
Get-AppxPackage -Name AnyMD.Desktop.ContextMenu | Remove-AppxPackage
Copy-Item "$out\AnyMDMenu.dll" $app -Force
Add-AppxPackage -Path "$out\AnyMDMenu.msix" -ExternalLocation $app
Write-Host 'Done. If the entry does not appear, restart Windows Explorer or sign out and in again.'
