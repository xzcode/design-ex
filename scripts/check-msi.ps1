# GitHub hosted Windows runner only. Verify the real previously built MSI,
# then the candidate's major upgrade, recovery retention and uninstall.
param([Parameter(Mandatory=$true)][string]$BundleDir,
      [Parameter(Mandatory=$true)][string]$OutputDir,
      [string]$PreviousBundleDir)
$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") {
  throw "MSI smoke requires an isolated GitHub-hosted runner"
}
function Find-Msi([string]$path) {
  $files = @(Get-ChildItem -LiteralPath $path -Recurse -File -Filter "*.msi")
  if ($files.Count -ne 1) { throw "Expected exactly one MSI in $path" }
  return $files[0].FullName
}
$msi = Find-Msi $BundleDir
$previous = if ($PreviousBundleDir) { Find-Msi $PreviousBundleDir } else { $null }
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$out = (Resolve-Path $OutputDir).Path
$report = [ordered]@{ installer=(Split-Path -Leaf $msi); previousInstaller=$null; previousInstalled=$false; previousLaunched=$false; upgraded=$false; recoveryPreserved=$false; installed=$false; executableFound=$false; processAlive=$false; uninstalled=$false; limitation="Runner MSI upgrade/install and process liveness; not an interactive Windows editing, NSIS upgrade or signature test" }
$locations = @("HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*")
function Find-Installation {
  @(Get-ItemProperty -Path $locations -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq "EX Design" })
}
function Find-LegacyInstallation {
  @(Get-ItemProperty -Path $locations -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq "Design EX" })
}
function Invoke-Msi([string]$operation,[string]$package,[string]$label) {
  $log = Join-Path $out "$label.log"
  $arguments = "$operation `"$package`" /qn /norestart /l*v `"$log`""
  $p = Start-Process -FilePath "msiexec.exe" -ArgumentList $arguments -PassThru
  if (-not $p.WaitForExit(240000)) { throw "MSI operation exceeded four minutes" }
  if ($p.ExitCode -notin @(0,3010)) { throw "MSI $label exit code $($p.ExitCode)" }
}
function Find-Executable($entries) {
  $dirs = @($entries | ForEach-Object { $_.InstallLocation } | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
  $dirs += @(Join-Path $env:ProgramFiles "EX Design")
  $candidates = @($dirs | Select-Object -Unique | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object {
    Get-ChildItem -LiteralPath $_ -File -Filter "*.exe" | Where-Object { $_.BaseName -in @("design-ex-desktop","EX Design","design-ex") }
  })
  if ($candidates.Count -lt 1) { throw "Installed EX Design executable not found" }
  return $candidates[0].FullName
}
function Observe-Application([string]$exe) {
  $owned = Start-Process -FilePath $exe -PassThru
  try {
    Start-Sleep -Seconds 15
    $owned.Refresh()
    if ($owned.HasExited) { throw "Installed application exited during startup observation" }
  } finally {
    if (-not $owned.HasExited) { Stop-Process -Id $owned.Id -Force -ErrorAction SilentlyContinue; if (-not $owned.WaitForExit(10000)) { throw "Test process did not terminate" } }
  }
}
$recovery = Join-Path $env:LOCALAPPDATA "com.ex-zone.design-ex\recovery\recovery.exdesign"
$fixture = Join-Path $PSScriptRoot "../tests/fixtures/m0-native-recovery.exdesign"
$seeded = $false
$ownsInstall = $false
try {
  if ((Find-Installation).Count -ne 0 -or (Find-LegacyInstallation).Count -ne 0) { throw "EX Design already installed; refusing to alter it" }
  if (Test-Path -LiteralPath $recovery) { throw "Unexpected existing recovery; refusing to alter it" }
  $ownsInstall = $true
  if ($previous) {
    $report.previousInstaller = Split-Path -Leaf $previous
    Invoke-Msi "/i" $previous "previous-install"
    $entries = @(Find-Installation)
    if ($entries.Count -ne 1 -or $entries[0].DisplayVersion -notmatch '^0\.16\.0(\.2)?$') { throw "Unexpected RC2 MSI registration" }
    $oldCode = $entries[0].PSChildName
    $report.previousVersion = $entries[0].DisplayVersion
    $report.previousInstalled = $true
    Observe-Application (Find-Executable $entries)
    $report.previousLaunched = $true
    if (Test-Path -LiteralPath $recovery) { throw "Unexpected pre-existing recovery after clean launch" }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $recovery) | Out-Null
    Copy-Item -LiteralPath $fixture -Destination $recovery
    $seeded = $true
    $hash = (Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash
  }
  Invoke-Msi "/i" $msi "candidate-install"
  $entries = @(Find-Installation)
  if ($entries.Count -ne 1 -or (Find-LegacyInstallation).Count -ne 0) { throw "Duplicate or missing product registration" }
  $report.candidateVersion = $entries[0].DisplayVersion
  if ($report.candidateVersion -ne "0.16.1") { throw "Unexpected candidate MSI ProductVersion" }
  $report.installed = $true
  if ($previous) {
    if ($entries[0].PSChildName -eq $oldCode) { throw "Expected a replacement product code" }
    $report.upgraded = $true
    if (-not (Test-Path -LiteralPath $recovery) -or (Get-FileHash -LiteralPath $recovery -Algorithm SHA256).Hash -ne $hash) {
      throw "Upgrade modified or removed the recovery archive"
    }
  }
  $exe = Find-Executable $entries
  $report.executableFound = $true
  Observe-Application $exe
  $report.processAlive = $true
  if ($previous) {
    if (-not (Test-Path -LiteralPath $recovery) -or (Get-FileHash -LiteralPath $recovery -Algorithm SHA256).Hash -ne $hash) {
      throw "Candidate startup modified or removed the recovery archive"
    }
    $report.recoveryPreserved = $true
  }
} catch {
  $report.error = $_.Exception.Message
  throw
} finally {
  try {
    if ($ownsInstall) {
      foreach ($entry in @(Find-Installation)) {
        if ($entry.PSChildName -notmatch '^\{[0-9A-Fa-f-]{36}\}$') { throw "Unexpected uninstall registration key" }
        Invoke-Msi "/x" $entry.PSChildName ("uninstall-" + $entry.PSChildName.Trim('{}'))
      }
      $report.uninstalled = ((Find-Installation).Count -eq 0)
      if (-not $report.uninstalled) { throw "MSI uninstall registration remains" }
    }
  } finally {
    if ($seeded -and (Test-Path -LiteralPath $recovery)) { Remove-Item -LiteralPath $recovery -Force }
    $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $out "msi-smoke.json")
  }
}
