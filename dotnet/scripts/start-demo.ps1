param([switch]$Fresh)

$ErrorActionPreference = 'Stop'
$zone = 'Asia/Manila'
$today = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow, $zone)
$folder = $today.ToString('yyyy-MM', [Globalization.CultureInfo]::InvariantCulture)
if ($Fresh) { $folder += '-' + [Guid]::NewGuid().ToString('N') }

$local = [Environment]::GetFolderPath('LocalApplicationData')
$root = Join-Path $local "ProphetOps/Demo/$folder"
$database = Join-Path $root 'prophetops.db'
$project = Join-Path $PSScriptRoot '../ProphetOps.Api'

# Keep the demo settings in the child process. Override any inherited database connection.
Write-Host "Demo storage: $root"
dotnet run --project $project --no-launch-profile `
    -e DOTNET_ENVIRONMENT=Development -e ASPNETCORE_ENVIRONMENT=Development `
    -- --urls http://localhost:5099 --Demo:Enabled true --Business:TimeZone $zone `
    --Storage:Root $root --Database:Provider sqlite --ConnectionStrings:Default "Data Source=$database"
exit $LASTEXITCODE
