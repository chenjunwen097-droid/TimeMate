$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$env:UV_CACHE_DIR = Join-Path $repoRoot '.uv-cache'
$env:UV_PROJECT_ENVIRONMENT = Join-Path $env:TEMP 'timemate-api-venv'
$pytestBaseTemp = Join-Path $env:UV_CACHE_DIR 'pytest-basetemp'
New-Item -ItemType Directory -Force -Path $pytestBaseTemp | Out-Null

function Invoke-Checked {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Label,
        [Parameter(Mandatory = $true)]
        [scriptblock]$Command
    )

    Write-Host "`n==> $Label" -ForegroundColor Cyan
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE"
    }
}

Push-Location $repoRoot
try {
    Invoke-Checked 'IPI red-team regression (offline)' {
        uv run pytest apps/api/tests/eval/test_ipi_red_team_suite.py -q --basetemp $pytestBaseTemp -p no:cacheprovider
    }
    Invoke-Checked 'Backend tests' {
        uv run pytest apps/api/tests -q --basetemp $pytestBaseTemp -p no:cacheprovider
    }
    Invoke-Checked 'Backend Ruff check' { uv run ruff check apps/api }
    Invoke-Checked 'Backend Ruff format check' { uv run ruff format --check apps/api }
    Invoke-Checked 'Mobile tests' {
        npm --prefix apps/mobile test -- --runInBand
    }
    Invoke-Checked 'Mobile TypeScript' { npm --prefix apps/mobile run typecheck }
    Invoke-Checked 'Mobile Expo lint' { npm --prefix apps/mobile run lint -- --no-cache }

    Push-Location (Join-Path $repoRoot 'apps/mobile')
    try {
        Invoke-Checked 'Expo web production export' {
            npx expo export --platform web --output-dir dist
        }
    }
    finally {
        Pop-Location
    }

    Write-Host "`nAll TimeMate verification checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
