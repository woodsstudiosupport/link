# Run as your normal user. Install Arduino CLI and Node.js >=20 first.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (!(Test-Path (Join-Path $root "runtime"))) { $root = Split-Path $root -Parent }
$cli = if ($env:LINK_ARDUINO_CLI) { $env:LINK_ARDUINO_CLI } else { "arduino-cli.exe" }
$node = if ($env:LINK_NODE) { $env:LINK_NODE } else { "node.exe" }
function Invoke-Checked {
    param([string]$Exe, [string[]]$CommandArguments)
    & $Exe @CommandArguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed ($LASTEXITCODE)" }
}
Invoke-Checked $cli @("version")
Invoke-Checked $node @("--version")
Invoke-Checked $cli @("core","update-index")
Invoke-Checked $cli @("core","install","arduino:avr")
Push-Location (Join-Path $root "runtime")
try {
    Invoke-Checked "npm.cmd" @("install","--include=optional")
    Invoke-Checked $node @("--input-type=module","-e","await import('serialport'); console.log('Serial driver ready');")
} finally { Pop-Location }
Write-Host "Link toolchain ready. Reopen Link Studio after installing any new PATH tools."
