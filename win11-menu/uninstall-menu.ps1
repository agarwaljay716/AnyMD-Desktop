# Removes the Windows 11 main menu entry. AnyMD and its normal entry stay.
$ErrorActionPreference = 'Stop'
Get-AppxPackage -Name AnyMD.Desktop.ContextMenu | Remove-AppxPackage
Remove-Item "$env:LOCALAPPDATA\Programs\AnyMD\AnyMDMenu.dll" -Force -ErrorAction SilentlyContinue
Write-Host 'The Windows 11 main menu entry was removed.'
