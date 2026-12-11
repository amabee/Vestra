[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$PreviousInstaller,
  [Parameter(Mandatory)][string]$CandidateInstaller,
  [Parameter(Mandatory)][string]$PreviousVersion,
  [Parameter(Mandatory)][string]$CandidateVersion,
  [Parameter(Mandatory)][string]$Scratch
)
$ErrorActionPreference = 'Stop'

$installRoot = Join-Path $env:LOCALAPPDATA 'Programs/Vestra Nova'
$profileRoot = Join-Path $Scratch 'profile'
$installerRegistry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$running = Get-Process -Name 'Vestra Nova' -ErrorAction SilentlyContinue
$existing = Get-ItemProperty -Path $installerRegistry -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like 'Vestra Nova*' }
if ($running -or $existing -or (Test-Path -LiteralPath $installRoot) -or (Test-Path -LiteralPath $profileRoot)) {
  throw 'The upgrade smoke test requires a fresh Windows runner without a Vestra installation.'
}

$executable = Join-Path $installRoot 'Vestra Nova.exe'
function Install-Nova([string]$Installer, [string]$Version) {
  $installerPath = (Resolve-Path -LiteralPath $Installer).Path
  $install = Start-Process -FilePath $installerPath -ArgumentList '/S', '/currentuser' -PassThru -WindowStyle Hidden
  if (-not $install.WaitForExit(240000)) { throw "Installer timed out for $Version." }
  if ($install.ExitCode -ne 0) { throw "Installer failed for ${Version} with exit code $($install.ExitCode)." }
  $registered = Get-ItemProperty -Path $installerRegistry -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -like 'Vestra Nova*' }
  if ($registered.DisplayVersion -ne $Version) {
    throw "Expected Windows to register Vestra Nova $Version. Found $($registered.DisplayVersion)."
  }
  $installedFile = Get-Item -LiteralPath $executable
  if ($installedFile.VersionInfo.ProductVersion -ne $Version) {
    throw "Expected installed executable version $Version. Found $($installedFile.VersionInfo.ProductVersion)."
  }
  Write-Output "Installed Windows version $Version."
}

function Start-Nova([string]$Version) {
  $nova = Start-Process -FilePath $executable -ArgumentList ('--user-data-dir="' + $profileRoot + '"') -PassThru -WindowStyle Hidden
  $deadline = [datetime]::UtcNow.AddSeconds(55)
  try {
    do {
      Start-Sleep -Milliseconds 250
      $nova.Refresh()
      if ($nova.HasExited) { throw "Vestra Nova $Version exited during startup ($($nova.ExitCode))." }
      if ($nova.MainWindowTitle -eq 'Vestra') {
        Write-Output "Vestra Nova $Version reached the main window."
        return
      }
    } while ([datetime]::UtcNow -lt $deadline)
    throw "Vestra Nova $Version did not reach the main window. Last title: $($nova.MainWindowTitle)"
  } finally {
    if (-not $nova.HasExited) {
      # The smoke test owns this exact process and its private profile.
      $nova.Kill()
      $nova.WaitForExit()
    }
  }
}

Install-Nova $PreviousInstaller $PreviousVersion
Start-Nova $PreviousVersion
$dataPath = Join-Path $profileRoot 'data'
New-Item -ItemType Directory -Force -Path $dataPath | Out-Null
$settings = Join-Path $dataPath 'settings.json'
$profileSettings = @{
  version = 1
  appearance = @{ theme = 'dark'; reducedMotion = $true }
  app = @{ showStatusBar = $false }
}
ConvertTo-Json -InputObject $profileSettings -Depth 6 | Set-Content -Encoding utf8 -LiteralPath $settings
$settingsHash = (Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash

Install-Nova $CandidateInstaller $CandidateVersion
Start-Nova $CandidateVersion
if ((Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash -ne $settingsHash) {
  throw 'The upgrade changed the existing settings fixture.'
}
Write-Output "PASS Windows upgrade from $PreviousVersion to $CandidateVersion retained the existing profile settings."
