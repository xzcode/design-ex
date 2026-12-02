# GitHub hosted Windows runner only; never run against an existing installation.
param([Parameter(Mandatory=$true)][string]$BundleDir,
      [Parameter(Mandatory=$true)][string]$OutputDir)
$ErrorActionPreference = "Stop"
$bundle = @(Get-ChildItem -LiteralPath $BundleDir -Recurse -File -Filter "*.msi")
if ($bundle.Count -ne 1) { throw "Expected exactly one MSI" }
$msi = $bundle[0].FullName
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$out = (Resolve-Path $OutputDir).Path
$report = [ordered]@{ installer=$bundle[0].Name; installed=$false; executableFound=$false; processAlive=$false; uninstalled=$false; limitation="Runner install and process liveness only; not an interactive Windows editing or signature test" }
$locations = @("HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*")
function Find-Installation {
  @(Get-ItemProperty -Path $locations -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq "EX Design" })
}
function Find-LegacyInstallation {
  @(Get-ItemProperty -Path $locations -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq "Design EX" })
}
function Invoke-Msi([string]$operation) {
  $args = "$operation `"$msi`" /qn /norestart"
  $p = Start-Process -FilePath "msiexec.exe" -ArgumentList $args -PassThru
  if (-not $p.WaitForExit(240000)) { throw "MSI operation exceeded four minutes" }
  if ($p.ExitCode -notin @(0,3010)) { throw "MSI $operation exit code $($p.ExitCode)" }
}
$owned = $null
try {
  if ((Find-Installation).Count -ne 0 -or (Find-LegacyInstallation).Count -ne 0) { throw "EX Design already installed; refusing to alter it" }
  Invoke-Msi "/i"
  $report.installed = $true
  $entries = @(Find-Installation)
  if ($entries.Count -lt 1) { throw "No installed product entry" }
  $dirs = @($entries | ForEach-Object { $_.InstallLocation } | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
  $dirs += @(Join-Path $env:ProgramFiles "EX Design")
  $candidates = @($dirs | Select-Object -Unique | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object {
    Get-ChildItem -LiteralPath $_ -File -Filter "*.exe" | Where-Object { $_.BaseName -in @("design-ex-desktop","EX Design","design-ex") }
  })
  if ($candidates.Count -lt 1) { throw "Installed EX Design executable not found" }
  $exe = $candidates[0].FullName
  $report.executableFound = $true
  $owned = Start-Process -FilePath $exe -PassThru
  Start-Sleep -Seconds 15
  $owned.Refresh()
  if ($owned.HasExited) { throw "Installed application exited during startup observation" }
  $report.processAlive = $true
} catch {
  $report.error = $_.Exception.Message
  throw
} finally {
  if ($owned -and -not $owned.HasExited) { Stop-Process -Id $owned.Id -Force -ErrorAction SilentlyContinue }
  try {
    if ($report.installed) {
      Invoke-Msi "/x"
      $report.uninstalled = ((Find-Installation).Count -eq 0)
      if (-not $report.uninstalled) { throw "MSI uninstall registration remains" }
    }
  } finally {
    $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $out "msi-smoke.json")
  }
}
