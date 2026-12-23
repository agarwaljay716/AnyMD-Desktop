# Windows 11 main menu entry (optional)

The normal AnyMD entry is under **Show more options** on Windows 11. Microsoft
only allows programs with a signed package identity in the first menu. This
folder contains everything for that entry, except the signing certificate.

| File | Purpose |
| --- | --- |
| `src/AnyMDMenu.cpp` | The menu command (`IExplorerCommand`) |
| `AppxManifest.xml` | The sparse package that registers the command |
| `build-menu.ps1` | Builds and signs the DLL and `AnyMDMenu.msix` |
| `install-menu.ps1` | Adds the entry for the current user |
| `uninstall-menu.ps1` | Removes the entry |

## What you need

- Windows 11 with AnyMD already installed by `AnyMD-Setup`
- [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
  with the workload **Desktop development with C++**, which includes CMake and
  the Windows 11 SDK
- A code signing certificate

To share the entry with other people, the certificate must come from a public
provider, such as Azure Artifact Signing or a certificate authority. To try the
entry on your own PC, a free test certificate is enough.

## Make a test certificate (your own PC only)

Open PowerShell **as administrator**:

```powershell
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=AnyMD Test" -CertStoreLocation Cert:\CurrentUser\My
Export-Certificate -Cert $cert -FilePath "$env:TEMP\anymd-test.cer"
Import-Certificate -FilePath "$env:TEMP\anymd-test.cer" -CertStoreLocation Cert:\LocalMachine\Root
$cert.Thumbprint
```

This makes your PC trust everything signed with that certificate. Do not ask
other people to do this. When you finish testing, delete the certificate in
`certmgr.msc` (Personal) and `certlm.msc` (Trusted Root Certification
Authorities).

## Build and install

In a normal PowerShell window in this folder:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\build-menu.ps1 -Thumbprint YOUR_THUMBPRINT
.\install-menu.ps1
```

With a certificate file, use `-PfxPath` and `-PfxPassword (Read-Host -AsSecureString)`.
The script copies the publisher name from the certificate into the package.

## Good to know

- The normal entry stays under **Show more options**. Both do the same thing.
- All selected files are passed to one AnyMD process.
- Uninstalling AnyMD removes this entry as well.
- Raise `Version` in `AppxManifest.xml` for each new release.
