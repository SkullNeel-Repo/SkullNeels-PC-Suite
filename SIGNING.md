# Windows Code Signing & Antivirus False-Positive Guide

**SkullNeel's PC Suite** uses a multi-binary Windows signing pipeline ([`scripts/sign-windows.js`](scripts/sign-windows.js)) so every shipped executable (`SkullNeel's PC Suite.exe`, `sn_telemetry.exe`, and the NSIS Setup installer) is Authenticode-signed with SHA-256 + RFC 3161 timestamps, while keeping `sn_telemetry.sha256` synchronized to the **post-signing** binary digest.

---

## 1. Environment Variables & Supported Providers

| Variable | Purpose |
| --- | --- |
| `AZURE_TRUSTED_SIGNING_ENDPOINT` | Azure Trusted Signing endpoint URL (e.g. `https://eus.codesigning.azure.net`) |
| `AZURE_TRUSTED_SIGNING_ACCOUNT` | Azure Trusted Signing account name |
| `AZURE_TRUSTED_SIGNING_CERT_PROFILE` | Azure Trusted Signing certificate profile name |
| `AZURE_TRUSTED_SIGNING_DLIB` | Optional path to `Azure.CodeSigning.Dlib.dll` (defaults to PATH lookup) |
| `WIN_CERT_SHA1` | Certificate thumbprint (SHA-1) in Windows Cert Store (`CurrentUser\My`), e.g. **Certum SimplySign / Cloud HSM** |
| `CSC_LINK` | Path (or base64 PFX) to a `.pfx` / `.p12` code-signing certificate |
| `CSC_KEY_PASSWORD` | Password for the `CSC_LINK` `.pfx` certificate |
| `WIN_TIMESTAMP_URL` | Optional RFC 3161 timestamp URL override (defaults to `http://timestamp.acs.microsoft.com` for Azure Trusted Signing, `http://time.certum.pl` for `WIN_CERT_SHA1`, `http://timestamp.digicert.com` for PFX) |
| `SIGNTOOL_PATH` | Optional explicit path to Windows SDK `signtool.exe` |

When none of Azure Trusted Signing, `WIN_CERT_SHA1`, or `CSC_LINK` are set, local builds skip signing cleanly without failing.

---

## 2. Automated Multi-Binary Signing & Post-Sign SHA-256 Sync

1. **`afterPack` (`scripts/sign-windows.js`)**: Signs `resources/app.asar.unpacked/electron/native/sn_telemetry.exe` and immediately rewrites `sn_telemetry.sha256` with the **post-signing** 64-character SHA-256 digest so runtime `verifyBinaryIntegrity()` passes on signed builds.
2. **`win.signtoolOptions.sign` (`scripts/sign-windows.js`)**: Signs `SkullNeel's PC Suite.exe`, the NSIS uninstaller, and `SkullNeels-PC-Suite-Setup-<ver>-x64.exe` with `/fd SHA256 /tr <RFC3161> /td SHA256` (avoiding redundant double-signing of `sn_telemetry.exe`).
3. **ARM64 Build**: Run `npm run dist:arm64` on Windows ARM64 (or cross-package via Electron Builder) to emit an ARM64 NSIS installer.
4. **WinGet Submission**: Update `InstallerSha256` in `packaging/winget/SkullNeel.PCSuite.installer.yaml` with the signed installer SHA-256 and submit via `wingetcreate submit`.
5. **Verification (`scripts/verify-signatures.ps1`)**: Run after packaging to confirm `Get-AuthenticodeSignature` returns `Valid` on all 3 binaries and `sn_telemetry.sha256` matches:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify-signatures.ps1
   ```

---

## 3. Obtaining an Open-Source Code Signing Certificate

- **Azure Trusted Signing (Recommended for Individual & Org Publishers)**:
  1. Provision an Azure Trusted Signing account and public trust certificate profile.
  2. Set `AZURE_TRUSTED_SIGNING_ENDPOINT`, `AZURE_TRUSTED_SIGNING_ACCOUNT`, `AZURE_TRUSTED_SIGNING_CERT_PROFILE`, and authenticate via Azure CLI (`az login`) or GitHub OIDC.
- **Certum Open Source Code Signing (SimplySign Cloud HSM)**:
  1. Apply via Certum's Open Source program with your public repository URL and identity verification.
  2. Sign in to the **Certum SimplySign Desktop** client so the certificate appears in `Cert:\CurrentUser\My`.
  3. Copy the certificate thumbprint and build:
     ```powershell
     $env:WIN_CERT_SHA1 = "<YOUR_CERT_THUMBPRINT>"
     .\windows_setup_builder.bat
     ```
- **SignPath Foundation (Automated CI Signing)**:
  1. Register the public GitHub repository with [SignPath Foundation](https://signpath.org/) for free OSS signing from protected GitHub Actions releases.
  2. Configure a SignPath GitHub Actions job on tagged releases to sign `win-unpacked` artifacts (`SkullNeel's PC Suite.exe` + `sn_telemetry.exe`), refresh `sn_telemetry.sha256`, then build/sign the final NSIS installer.

---

## 4. Microsoft WDSI False-Positive Submission Workflow

After cutting a signed release, submit the signed NSIS installer (and/or `sn_telemetry.exe`) to Microsoft Security Intelligence if Windows Defender SmartScreen or heuristic ML flags an unfamiliar publisher:

1. Verify local signatures pass (`scripts/verify-signatures.ps1`).
2. Visit **Microsoft Security Intelligence (WDSI)**: `https://www.microsoft.com/en-us/wdsi/filesubmission`.
3. Select **Software developer** -> sign in -> upload the signed `.exe` -> choose **"Incorrectly detected as malware/PUA"**.
4. Note the user-mode architecture (zero kernel drivers, ETW + NVML + WMI only, 100% open-source) and monitor the submission portal until the definition update clears the detection, then instruct affected users to run `MpCmdRun.exe -SignatureUpdate`.
