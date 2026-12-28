param(
    [Parameter(Mandatory=$true)][string]$Executable
)
$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path -LiteralPath $Executable).Path
$name = [System.IO.Path]::GetFileNameWithoutExtension($exe)
$log = Join-Path $env:LOCALAPPDATA "WoodsStudio\Link\Logs\$name-startup.log"
$started = Get-Date
$p = Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -PassThru
try {
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 500
        $p.Refresh()
        if ($p.HasExited) { throw "$name exited before showing a window (exit code: $($p.ExitCode))." }
        if ($p.MainWindowHandle -ne [IntPtr]::Zero -and (Test-Path $log)) {
            $trace = Get-Content -LiteralPath $log -Raw
            if ($trace -match 'Startup failure:') { throw "$name reported a startup exception." }
            if ($trace -match 'Main window activated') { $ready = $true; break }
        }
    }
    if (!$ready) { throw "$name failed to create and activate a main window in 30 seconds." }
    Start-Sleep -Seconds 2
    $p.Refresh()
    if ($p.HasExited) { throw "$name exited just after activation." }
    $trace = Get-Content -LiteralPath $log -Raw
    if ($trace -match 'Startup failure:') { throw "$name reported a startup exception." }
    Write-Host "PASS: $name started, activated its window, and stayed running."
}
catch {
    if (Test-Path $log) { Get-Content -LiteralPath $log | Write-Host }
    Get-WinEvent -FilterHashtable @{ LogName='Application'; StartTime=$started } -ErrorAction SilentlyContinue |
        Where-Object { $_.Message -like "*$name.exe*" } | Select-Object -First 5 -ExpandProperty Message | Write-Host
    throw
}
finally {
    $p.Refresh()
    if (!$p.HasExited) {
        [void]$p.CloseMainWindow()
        if (!$p.WaitForExit(4000)) { $p.Kill(); $p.WaitForExit() }
    }
}
