$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$proj = Join-Path $root "studio/Link.Cloud/Link.Cloud.csproj"
$out = Join-Path $root "dist/Link-Cloud-win-x64"
& msbuild.exe $proj /restore /t:Publish /p:Configuration=Release /p:Platform=x64 /p:RuntimeIdentifier=win-x64 "/p:PublishDir=$out/"
if ($LASTEXITCODE -ne 0) { throw "Link Cloud build failed ($LASTEXITCODE)" }
if (!(Test-Path (Join-Path $out "Link.Cloud.exe"))) { throw "Publish output is missing Link.Cloud.exe" }
& (Join-Path $PSScriptRoot "Complete-WindowsPublish.ps1") -OutputDirectory $out -App "Link.Cloud"
Write-Host "Published to $out"
