<#
Builds AnyMDMenu.dll and the package AnyMDMenu.msix in the "out" folder.

Examples:
  .\build-menu.ps1 -SkipSigning
  .\build-menu.ps1 -Thumbprint 0123456789ABCDEF0123456789ABCDEF01234567
  .\build-menu.ps1 -PfxPath C:\keys\anymd.pfx -PfxPassword (Read-Host -AsSecureString)
#>
param(
    [string]$Thumbprint,
    [string]$PfxPath,
    [securestring]$PfxPassword,
    [string]$TimestampUrl = 'http://timestamp.digicert.com',
    [switch]$SkipSigning
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$out = Join-Path $root 'out'
$work = Join-Path $out 'work'

if (-not $SkipSigning -and -not $Thumbprint -and -not $PfxPath) {
    throw 'Windows only accepts a signed package. Use -Thumbprint or -PfxPath, or -SkipSigning to build without a signature.'
}

function Find-SdkTool([string]$Name) {
    $bin = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
    $tool = Get-ChildItem "$bin\10.*\x64\$Name" -ErrorAction SilentlyContinue |
        Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
    if (-not $tool) { throw "$Name was not found. Install the Windows 11 SDK." }
    $tool.FullName
}

function Find-CMake {
    $command = Get-Command cmake -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    if (Test-Path $vswhere) {
        $found = & $vswhere -latest -products * -find 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
        if ($found) { return @($found)[0] }
    }
    throw 'CMake was not found. Install Visual Studio Build Tools with "Desktop development with C++".'
}

function Invoke-Tool([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool failed with exit code $LASTEXITCODE" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item $work -ItemType Directory | Out-Null

# 1. Build the DLL.
$cmake = Find-CMake
Invoke-Tool $cmake @('-S', $root, '-B', "$work\cmake", '-A', 'x64')
Invoke-Tool $cmake @('--build', "$work\cmake", '--config', 'Release')
Copy-Item "$work\cmake\Release\AnyMDMenu.dll" $out

# 2. The publisher in the manifest must equal the subject of the certificate.
$package = Join-Path $work 'package'
New-Item $package -ItemType Directory | Out-Null
Copy-Item "$root\Assets" $package -Recurse
[xml]$manifest = Get-Content "$root\AppxManifest.xml" -Raw -Encoding UTF8
if (-not $SkipSigning) {
    if ($PfxPath) {
        $PfxPath = (Resolve-Path $PfxPath).Path
        $password = if ($PfxPassword) { [Net.NetworkCredential]::new('', $PfxPassword).Password } else { '' }
        $certificate = [Security.Cryptography.X509Certificates.X509Certificate2]::new($PfxPath, $password)
    } else {
        $certificate = Get-Item "Cert:\CurrentUser\My\$Thumbprint"
    }
    $manifest.Package.Identity.Publisher = $certificate.Subject
}
$manifest.Save("$package\AppxManifest.xml")

# 3. Pack. /nv is needed because the program files are outside the package.
$msix = Join-Path $out 'AnyMDMenu.msix'
Invoke-Tool (Find-SdkTool 'makeappx.exe') @('pack', '/o', '/nv', '/d', $package, '/p', $msix)

# 4. Sign the DLL and the package.
if (-not $SkipSigning) {
    $sign = @('sign', '/fd', 'SHA256')
    if ($TimestampUrl) { $sign += @('/tr', $TimestampUrl, '/td', 'SHA256') }
    if ($PfxPath) {
        $sign += @('/f', $PfxPath)
        if ($password) { $sign += @('/p', $password) }
    } else {
        $sign += @('/sha1', $Thumbprint)
    }
    Invoke-Tool (Find-SdkTool 'signtool.exe') ($sign + @("$out\AnyMDMenu.dll", $msix))
}

Remove-Item $work -Recurse -Force
Write-Host "Finished: $msix"
if ($SkipSigning) { Write-Host 'This package is not signed. Windows will not install it until it is.' }
