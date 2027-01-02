#Requires -Version 5.1
<#
.SYNOPSIS
Installs goldeneye-tracert on Windows x64.

.EXAMPLE
irm https://github.com/LarssonOskar/goldeneye-tracert/releases/latest/download/install.ps1 | iex

.EXAMPLE
pwsh -File install.ps1 -Version v0.8.3
#>
[CmdletBinding()]
param(
    [string]$Version = $env:GOLDENEYE_VERSION,
    [string]$InstallDir = $env:GOLDENEYE_INSTALL_DIR
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$Repo = 'LarssonOskar/goldeneye-tracert'
$ReleasesUrl = if ($env:GOLDENEYE_RELEASES_URL) {
    $env:GOLDENEYE_RELEASES_URL.TrimEnd('/')
} else {
    "https://github.com/$Repo/releases"
}

if ($env:OS -ne 'Windows_NT') {
    throw 'install.ps1 is for Windows; use install.sh on macOS or Linux.'
}
if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
    throw "No native Windows build for $env:PROCESSOR_ARCHITECTURE yet; the current Windows build is x64 only."
}

if (-not $Version) {
    $headers = @{
        'User-Agent' = 'goldeneye-tracert-installer'
        'Accept'     = 'application/vnd.github+json'
    }
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers $headers
    $Version = $release.tag_name
}
$Version = $Version.Trim()
if ($Version.StartsWith('v')) {
    $tag = $Version
} else {
    $tag = "v$Version"
}
if ($tag -notmatch '^v[0-9A-Za-z._-]+$' -or $tag.Contains('..')) {
    throw "Invalid release version: $Version"
}
$ver = $tag.Substring(1)

$asset = "goldeneye-tracert-$ver-windows-x64.zip"
if (-not $InstallDir) {
    $InstallDir = Join-Path $env:LOCALAPPDATA 'Programs\goldeneye-tracert'
}
$InstallDir = [System.IO.Path]::GetFullPath($InstallDir)

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("goldeneye-tracert-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    Write-Host "Installing goldeneye-tracert $tag (native windows-x64 build)..."

    $checksumsPath = Join-Path $tmp 'SHA256SUMS.txt'
    Invoke-WebRequest -UseBasicParsing -Uri "$ReleasesUrl/download/$tag/SHA256SUMS.txt" -OutFile $checksumsPath
    $assetPath = Join-Path $tmp $asset
    Invoke-WebRequest -UseBasicParsing -Uri "$ReleasesUrl/download/$tag/$asset" -OutFile $assetPath

    $expected = $null
    foreach ($line in Get-Content -Path $checksumsPath) {
        $parts = $line.Trim() -split '\s+', 2
        if ($parts.Length -eq 2 -and $parts[1].Trim() -eq $asset) {
            $expected = $parts[0].Trim().ToLowerInvariant()
            break
        }
    }
    if (-not $expected) {
        throw "Release checksums do not list $asset"
    }
    $actual = (Get-FileHash -Algorithm SHA256 -Path $assetPath).Hash.ToLowerInvariant()
    if ($actual -ne $expected) {
        throw "Checksum mismatch for $asset"
    }

    $extractDir = Join-Path $tmp 'unpack'
    Expand-Archive -Path $assetPath -DestinationPath $extractDir -Force
    $exe = Join-Path $extractDir 'goldeneye-tracert.exe'
    if (-not (Test-Path -LiteralPath $exe)) {
        throw 'Archive did not contain goldeneye-tracert.exe'
    }

    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
    $target = Join-Path $InstallDir 'goldeneye-tracert.exe'
    Copy-Item -LiteralPath $exe -Destination $target -Force

    $versionOutput = & $target --version
    if ($LASTEXITCODE -ne 0) {
        throw "Installed binary failed to run: $target"
    }
    Write-Host "Installed goldeneye-tracert $tag to $target"
    Write-Host $versionOutput

    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not $userPath) {
        $userPath = ''
    }
    $entries = @($userPath -split ';' | Where-Object { $_ -ne '' })
    if ($entries -notcontains $InstallDir) {
        $newPath = (@($entries) + $InstallDir) -join ';'
        [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
        Write-Host "Added $InstallDir to your user PATH. Open a new terminal to use goldeneye-tracert."
    }
    Write-Host 'Run: goldeneye-tracert --demo'
} finally {
    Remove-Item -Recurse -Force -Path $tmp -ErrorAction SilentlyContinue
}
