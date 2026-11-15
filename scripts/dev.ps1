param(
    [ValidateSet("config", "up", "down", "reset", "logs")]
    [string]$Action = "up"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$composeFile = Join-Path $repoRoot "compose.yaml"
$envFile = Join-Path $repoRoot "apps\api\.env.example"

$compose = @(
    "compose",
    "--file", $composeFile,
    "--env-file", $envFile
)

switch ($Action) {
    "config" {
        & docker @compose config --quiet
    }
    "up" {
        & docker @compose up -d
    }
    "down" {
        & docker @compose down
    }
    "reset" {
        & docker @compose down --volumes
    }
    "logs" {
        & docker @compose logs --follow
    }
}

if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
