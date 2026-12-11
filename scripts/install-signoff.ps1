<#
.SYNOPSIS
    Installs the -|- Glory To Mankind -|- response sign-off into OpenCode's global
    instructions file, so every OpenCode session on your machine ends every
    reply with the YoRHa sign-off.
.DESCRIPTION
    Uses the bundled docs\signoff-AGENTS.md and writes to
    ~/.config/opencode/AGENTS.md (or $XDG_CONFIG_HOME/opencode/AGENTS.md).

    - Target missing             -> created from the bundled file.
    - Target already has it      -> no-op.
    - Target exists, no sign-off -> the sign-off section is appended
                                    (backup written to AGENTS.md.bak).
    -Force                       -> overwrite the target with the bundled file.
    -DryRun                      -> print what would happen, change nothing.
    -Target <path>               -> install into an arbitrary file instead of
                                    the default global location (for testing).
.EXAMPLE
    .\scripts\install-signoff.ps1 -DryRun
.EXAMPLE
    .\scripts\install-signoff.ps1
#>
param(
    [switch]$DryRun,
    [switch]$Force,
    [string]$Target
)

$ErrorActionPreference = "Stop"

$repo = Split-Path $PSScriptRoot -Parent
$src = Join-Path $repo "docs\signoff-AGENTS.md"
if (-not (Test-Path -LiteralPath $src)) {
    throw "bundled instruction file not found: expected docs\signoff-AGENTS.md next to this script (repo root: $repo)"
}

if ($Target) {
    $dst = $Target
    $cfgDir = Split-Path $dst -Parent
} else {
    if ($env:XDG_CONFIG_HOME) { $cfgDir = Join-Path $env:XDG_CONFIG_HOME "opencode" }
    else { $cfgDir = Join-Path $HOME ".config\opencode" }
    $dst = Join-Path $cfgDir "AGENTS.md"
}

$marker = "-|- Glory To Mankind -|-"
$srcLines = [System.IO.File]::ReadAllLines($src)

# The sign-off section = from the first '## ' header to end of file.
$startIdx = -1
for ($i = 0; $i -lt $srcLines.Length; $i++) {
    if ($srcLines[$i] -match '^##\s') { $startIdx = $i; break }
}
if ($startIdx -lt 0) { throw "no '## ' section found in $src - cannot extract the sign-off section" }
$section = ($srcLines[$startIdx..($srcLines.Length - 1)] -join [Environment]::NewLine)

$exists = Test-Path -LiteralPath $dst
$hasMarker = $false
if ($exists) { $hasMarker = ([System.IO.File]::ReadAllText($dst)).Contains($marker) }

if ($DryRun) {
    Write-Host "[dry-run] source : $src"
    Write-Host "[dry-run] target : $dst"
    if (-not $exists)                     { Write-Host "[dry-run] action : create the target from the bundled file" }
    elseif ($Force)                       { Write-Host "[dry-run] action : overwrite the target with the bundled file" }
    elseif ($hasMarker)                   { Write-Host "[dry-run] action : none - the sign-off is already installed" }
    else                                  { Write-Host "[dry-run] action : append the sign-off section (backup: $dst.bak)" }
    Write-Host "DRYRUN DONE"
    return
}

if ($exists -and $hasMarker -and -not $Force) {
    Write-Host "[ok] sign-off already installed in $dst - nothing to do"
    Write-Host "SIGNOFF DONE"
    return
}

if (-not (Test-Path -LiteralPath $cfgDir)) { New-Item -ItemType Directory -Path $cfgDir -Force | Out-Null }

if ($exists -and -not $Force) {
    Copy-Item -LiteralPath $dst -Destination "$dst.bak" -Force
    [System.IO.File]::AppendAllText($dst, [Environment]::NewLine + $section + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "[ok] appended the sign-off section to $dst (backup: $dst.bak)"
} else {
    Copy-Item -LiteralPath $src -Destination $dst -Force
    if ($Force -and $exists) { Write-Host "[ok] overwritten $dst with the bundled file (-Force)" }
    else { Write-Host "[ok] installed $dst from docs\signoff-AGENTS.md" }
}

Write-Host "OpenCode notices instruction-file changes and applies them before the next prompt - no restart needed."
Write-Host "SIGNOFF DONE"
