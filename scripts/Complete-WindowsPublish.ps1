param(
    [Parameter(Mandatory=$true)][string]$OutputDirectory,
    [Parameter(Mandatory=$true)][ValidateSet('Link.Studio','Link.Cloud')][string]$App
)
$ErrorActionPreference = 'Stop'
# These files must be deployed together: .NET host/runtime and app-local WinUI.
$required = @("$App.exe", "$App.dll", "$App.runtimeconfig.json", "$App.deps.json", 'hostfxr.dll','coreclr.dll','Microsoft.UI.Xaml.dll', "$App.pri", 'App.xbf', 'MainWindow.xbf')
foreach ($file in $required) {
    if (!(Test-Path -LiteralPath (Join-Path $OutputDirectory $file) -PathType Leaf)) {
        throw "Incomplete self-contained publish: missing $file"
    }
}
$name = $App.Replace('.', '-')
$launcher = @'
@echo off
setlocal
cd /d "%~dp0"
if not exist "__APP__.exe" goto incomplete
if not exist "Microsoft.UI.Xaml.dll" goto incomplete
if not exist "coreclr.dll" goto incomplete
if not exist "__APP__.pri" goto incomplete
if not exist "App.xbf" goto incomplete
if not exist "MainWindow.xbf" goto incomplete
echo Starting __APP__ ...
start "" /wait "%~dp0__APP__.exe"
set "RESULT=%ERRORLEVEL%"
if "%RESULT%"=="0" exit /b 0
echo.
echo Startup or runtime exit code: %RESULT%
echo Look for a startup log in "%LOCALAPPDATA%\WoodsStudio\Link\Logs"
echo If the Windows native runtime is missing, install or repair Microsoft Visual C++ x64:
echo https://aka.ms/vc14/vc_redist.x64.exe
pause
exit /b %RESULT%
:incomplete
echo Link is missing required files. Extract the entire ZIP into a new folder.
pause
exit /b 1
'@
$launcher.Replace('__APP__', $App) | Set-Content -LiteralPath (Join-Path $OutputDirectory "Start-$name.cmd") -Encoding ascii
@"
Woods Studio Link - Windows startup
1. Extract the entire ZIP into its own folder. Keep all files and subfolders together.
2. Run Start-$name.cmd. Do not run directly from a compressed ZIP or move only the EXE.
3. On a launch error install or repair Microsoft's Visual C++ x64 Redistributable:
   https://aka.ms/vc14/vc_redist.x64.exe
4. The app includes its own .NET and Windows App SDK framework binaries. Node and Arduino CLI are only needed for local developer features, not launch.
5. If the app still fails, read %LOCALAPPDATA%\WoodsStudio\Link\Logs\$App-startup.log and report the exit code shown by the launcher. Logs are local and can be reviewed before sharing.
"@ | Set-Content -LiteralPath (Join-Path $OutputDirectory 'START-HERE.txt') -Encoding utf8
Write-Host "Validated self-contained $App publish; startup launcher generated."
