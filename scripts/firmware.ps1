param(
    [ValidateSet("check", "build", "upload", "monitor", "test")]
    [string]$Action = "build",
    [ValidateSet("presence")]
    [string]$Product = "presence",
    [ValidateSet("doll-a", "doll-b")]
    [string]$BuildEnv = "doll-a",
    [string]$Port = ""
)

# Local firmware verification entry point.
# Wraps the PlatformIO CLI shipped with the VS Code extension (not on PATH).
# NOTE: keep this file ASCII-only. Windows PowerShell 5.1 reads BOM-less UTF-8
# as ANSI, which corrupts non-ASCII comments and can swallow code lines.
#
# Examples:
#   .\scripts\firmware.ps1 -Action build  -Product presence
#   .\scripts\firmware.ps1 -Action build  -Product presence -BuildEnv doll-b
#   .\scripts\firmware.ps1 -Action upload -Product presence -BuildEnv doll-a -Port COM5
#   .\scripts\firmware.ps1 -Action monitor -Product presence -Port COM5
#   .\scripts\firmware.ps1 -Action test

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot

$pioCli = Join-Path $env:USERPROFILE ".platformio\penv\Scripts\platformio.exe"
if (-not (Test-Path $pioCli)) {
    $inPath = Get-Command pio -ErrorAction SilentlyContinue
    if ($inPath) {
        $pioCli = $inPath.Source
    } else {
        throw "PlatformIO CLI not found. Install the VS Code PlatformIO IDE extension, or add 'pio' to PATH."
    }
}

function Get-ProjectDir {
    param([string]$Which)
    switch ($Which) {
        "presence" { return Join-Path $repoRoot "firmware\products\presence" }
    }
}

function Invoke-Pio {
    param(
        [Parameter(Mandatory = $true)][string]$ProjectDir,
        [Parameter(Mandatory = $true)][string[]]$PioArgs,
        [Parameter(Mandatory = $true)][string]$Label
    )
    Write-Host "`n==> $Label" -ForegroundColor Cyan
    Push-Location $ProjectDir
    try {
        & $pioCli @PioArgs
        if ($LASTEXITCODE -ne 0) {
            throw "$Label failed with exit code $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
}

switch ($Action) {
    "check" {
        & $pioCli system info
    }
    "build" {
        foreach ($e in @("doll-a", "doll-b")) {
            Invoke-Pio -ProjectDir (Get-ProjectDir $Product) -PioArgs @("run", "-e", $e) -Label "build $Product / $e"
        }
    }
    "upload" {
        if (-not $Port) { throw "-Port is required for upload (e.g. COM5)." }
        $projectDir = Get-ProjectDir $Product
        Invoke-Pio -ProjectDir $projectDir -PioArgs @("run", "-e", $BuildEnv, "-t", "upload", "--upload-port", $Port) -Label "upload $Product / $BuildEnv -> $Port"
    }
    "monitor" {
        if (-not $Port) { throw "-Port is required for monitor (e.g. COM5)." }
        $projectDir = Get-ProjectDir $Product
        Invoke-Pio -ProjectDir $projectDir -PioArgs @("device", "monitor", "--port", $Port, "--baud", "115200") -Label "monitor $Port"
    }
    "test" {
        $testDir = Join-Path $repoRoot "firmware\test"
        $bin = Join-Path $testDir "test_peek.exe"
        Write-Host "`n==> host test: peek envelope" -ForegroundColor Cyan
        Push-Location $testDir
        try {
            & g++ -std=c++17 -I../.. test_peek.cpp -o $bin
            if ($LASTEXITCODE -ne 0) { throw "g++ compile failed" }
            & $bin
            if ($LASTEXITCODE -ne 0) { throw "peek test failed" }
        } finally {
            Remove-Item -Force $bin -ErrorAction SilentlyContinue
            Pop-Location
        }
    }
}
