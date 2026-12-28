# Use a Visual Studio Developer PowerShell with the WinUI/.NET desktop tools installed.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$proj = Join-Path $root "studio/Link.Studio/Link.Studio.csproj"
$out = Join-Path $root "dist/Link-Studio-win-x64"
& msbuild.exe $proj /restore /t:Publish /p:Configuration=Release /p:Platform=x64 /p:RuntimeIdentifier=win-x64 "/p:PublishDir=$out/"
if ($LASTEXITCODE -ne 0) { throw "Link Studio build failed ($LASTEXITCODE)" }
if (!(Test-Path (Join-Path $out "Link.Studio.exe"))) { throw "Publish output is missing Link.Studio.exe" }
& (Join-Path $PSScriptRoot "Complete-WindowsPublish.ps1") -OutputDirectory $out -App "Link.Studio"
Write-Host "Published to $out"
