# Inspect existing verified RC3 installer signatures. Do not sign or execute.
param([Parameter(Mandatory=$true)][string]$BundleDir,
      [Parameter(Mandatory=$true)][string]$Manifest,
      [Parameter(Mandatory=$true)][string]$Output)
$ErrorActionPreference = "Stop"
$m = Get-Content -Raw -LiteralPath $Manifest | ConvertFrom-Json
if ($m.commit -ne "6a6592d1284b33230646104f63082c867db7d46b" -or $m.target -ne "x86_64-pc-windows-msvc" -or $m.version -ne "0.16.0-rc.3") { throw "Unexpected candidate manifest" }
$entries = @()
foreach ($f in $m.files) {
  $leaf = Split-Path -Leaf ($f.path -replace "/", "\")
  $matches = @(Get-ChildItem -Recurse -File -LiteralPath $BundleDir | Where-Object { $_.Name -ceq $leaf })
  if ($matches.Count -ne 1 -or $matches[0].Length -ne $f.bytes) { throw "Missing or wrong installer" }
  $file = $matches[0]
  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash.ToLowerInvariant()
  if ($hash -ne $f.sha256) { throw "Installer SHA256 mismatch" }
  $s = Get-AuthenticodeSignature -LiteralPath $file.FullName
  $entries += [ordered]@{ file=$file.Name; sha256=$hash; status=[string]$s.Status; statusMessage=$s.StatusMessage; signerSubject=$s.SignerCertificate.Subject; signerThumbprint=$s.SignerCertificate.Thumbprint; timeStamperSubject=$s.TimeStamperCertificate.Subject; valid=($s.Status -eq "Valid") }
}
if ($entries.Count -ne 2) { throw "Expected MSI and NSIS installer" }
$report = [ordered]@{ commit=$m.commit; target=$m.target; files=$entries; allAuthenticodeValid=(@($entries | Where-Object {-not $_.valid}).Count -eq 0); scope="Outer installer Authenticode only; installed binary trust and signing identity ownership require separate verification"; publicationAuthorized=$false }
$report | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 $Output
$report | ConvertTo-Json -Depth 6
