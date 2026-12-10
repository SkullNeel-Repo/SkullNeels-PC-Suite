param(
  [string]$ReleaseDir = (Join-Path (Split-Path -Parent $PSScriptRoot) "release")
)

$ErrorActionPreference = "Stop"

if (!(Test-Path -LiteralPath $ReleaseDir)) {
  Write-Error "Release directory not found: $ReleaseDir"
  exit 1
}

$appExe = Join-Path $ReleaseDir "win-unpacked\SkullNeel's PC Suite.exe"
$telemetryExe = Join-Path $ReleaseDir "win-unpacked\resources\app.asar.unpacked\electron\native\sn_telemetry.exe"
$telemetryShaFile = Join-Path $ReleaseDir "win-unpacked\resources\app.asar.unpacked\electron\native\sn_telemetry.sha256"
$setupExeObjs = @(Get-ChildItem -Path $ReleaseDir -Filter "*Setup*.exe" -File | Sort-Object Name)

$targets = @(
  @{ Label = "Main Electron App"; Path = $appExe },
  @{ Label = "Telemetry Helper"; Path = $telemetryExe }
)
if ($setupExeObjs.Count -eq 0) {
  $targets += @{ Label = "NSIS Setup Installer"; Path = "" }
} else {
  foreach ($exeObj in $setupExeObjs) {
    $targets += @{ Label = "NSIS Setup Installer ($($exeObj.Name))"; Path = $exeObj.FullName }
  }
}

$failures = 0

foreach ($item in $targets) {
  $label = $item.Label
  $targetPath = $item.Path

  if ([string]::IsNullOrWhiteSpace($targetPath) -or !(Test-Path -LiteralPath $targetPath)) {
    Write-Host "[FAIL] $label missing: $targetPath" -ForegroundColor Red
    $failures++
    continue
  }

  $sig = Get-AuthenticodeSignature -FilePath $targetPath
  $subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { "None" }
  $tsSubject = if ($sig.TimeStamperCertificate) { $sig.TimeStamperCertificate.Subject } else { "None" }

  if ($sig.Status -ne "Valid") {
    Write-Host "[FAIL] $label signature status is '$($sig.Status)' ($($sig.StatusMessage)) -> $targetPath" -ForegroundColor Red
    $failures++
  } else {
    Write-Host "[PASS] $label Valid | Signer: $subject | Timestamp: $tsSubject" -ForegroundColor Green
  }
}

if ((Test-Path -LiteralPath $telemetryExe) -and (Test-Path -LiteralPath $telemetryShaFile)) {
  $actualSha = (Get-FileHash -LiteralPath $telemetryExe -Algorithm SHA256).Hash.ToLowerInvariant()
  $recordedSha = (Get-Content -LiteralPath $telemetryShaFile -Raw).Trim()
  if ($recordedSha -notmatch '^[0-9a-f]{64}$' -or $actualSha -ne $recordedSha) {
    Write-Host "[FAIL] Post-sign sn_telemetry.sha256 mismatch! actual=$actualSha recorded=$recordedSha" -ForegroundColor Red
    $failures++
  } else {
    Write-Host "[PASS] Post-sign sn_telemetry.sha256 matches signed binary ($actualSha)" -ForegroundColor Green
  }
} else {
  Write-Host "[FAIL] Missing sn_telemetry.exe or sn_telemetry.sha256 for digest verification." -ForegroundColor Red
  $failures++
}

if ($failures -gt 0) {
  Write-Host "Signature verification failed ($failures error(s))." -ForegroundColor Red
  exit 1
}

Write-Host "All Authenticode signatures and post-sign SHA-256 digests verified." -ForegroundColor Green
exit 0
