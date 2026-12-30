param([switch]$Check)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Find-BranchdeskNode {
    $command = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($command) { return $command.Source }

    $locations = @(
        (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
        (Join-Path $env:APPDATA 'nvm\current\node.exe'),
        'C:\nvm4w\nodejs\node.exe'
    )
    if ($env:NVM_SYMLINK) {
        $locations = @((Join-Path $env:NVM_SYMLINK 'node.exe')) + $locations
    }
    foreach ($location in $locations) {
        if (Test-Path -LiteralPath $location -PathType Leaf) { return $location }
    }
}

try {
    $node = Find-BranchdeskNode
    if (-not $node) {
        throw 'Node.js was not found. Install Node.js 24, then reopen Branchdesk.'
    }
    $env:PATH = (Split-Path -Parent $node) + ';' + (Join-Path $env:USERPROFILE '.cargo\bin') + ';' + $env:PATH
    $tauri = Join-Path $PSScriptRoot 'node_modules\@tauri-apps\cli\tauri.js'
    $vite = Join-Path $PSScriptRoot 'node_modules\vite\bin\vite.js'
    if (-not (Test-Path -LiteralPath $tauri -PathType Leaf) -or
        -not (Test-Path -LiteralPath $vite -PathType Leaf)) {
        throw 'Project dependencies are missing. Run pnpm install --frozen-lockfile in the Branchdesk folder.'
    }
    if ($Check) {
        Write-Output 'Branchdesk launcher is ready.'
        exit 0
    }
    & $node $tauri dev
    exit $LASTEXITCODE
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
