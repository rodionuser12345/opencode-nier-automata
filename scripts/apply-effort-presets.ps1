# apply-effort-presets.ps1 — merge the YoRHa effort presets into an OpenCode config.
#
# Reads docs/effort-presets.json (the variants fragment) and writes it into the
# target model entry of an opencode.json. The lore names are only variant ids;
# each variant keeps its real reasoning effort, so agents / commands / --model
# can keep forcing them (e.g. provider/model#combat-mode).
#
# Usage:
#   .\scripts\apply-effort-presets.ps1 -DryRun            # preview the merged config
#   .\scripts\apply-effort-presets.ps1                    # merge into ~/.config/opencode/opencode.json
#   .\scripts\apply-effort-presets.ps1 -SetDefault        # also point the default model at the top preset
#   .\scripts\apply-effort-presets.ps1 -Provider google -Model some-model
#
# The config is backed up to <config>.bak before being written.

param(
  [string]$ConfigPath = (Join-Path $env:USERPROFILE ".config\opencode\opencode.json"),
  [string]$Provider = "strata",
  [string]$Model = "qwen4-35b-a3b-ud-q8_k_xl",
  [switch]$SetDefault,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$fragPath = Join-Path $PSScriptRoot "..\docs\effort-presets.json"
if (-not (Test-Path $fragPath)) { Write-Error "fragment not found: $fragPath"; exit 1 }
if (-not (Test-Path $ConfigPath)) { Write-Error "config not found: $ConfigPath"; exit 1 }

$frag = Get-Content $fragPath -Raw | ConvertFrom-Json
$cfg = Get-Content $ConfigPath -Raw | ConvertFrom-Json

$node = $cfg.providers.$Provider
if (-not $node) { Write-Error "provider '$Provider' not found in $ConfigPath"; exit 1 }
$m = $node.models.$Model
if (-not $m) { Write-Error "model '$Provider/$Model' not found in $ConfigPath"; exit 1 }

$m.variants = $frag.variants
if ($SetDefault) { $cfg.model = $frag.model }

Write-Host ("config : " + $ConfigPath)
Write-Host ("target : " + $Provider + "/" + $Model)
foreach ($v in $m.variants) {
  $d = "  #" + $v.id
  if ($v.settings -and $v.settings.reasoningEffort) { $d += " -> reasoningEffort=" + $v.settings.reasoningEffort }
  if ($v.body -and $v.body.reasoning_effort) { $d += " -> reasoning_effort=" + $v.body.reasoning_effort }
  if ($v.body -and $v.body.reasoning_budget_tokens) { $d += " -> budget=" + $v.body.reasoning_budget_tokens }
  Write-Host $d
}
if ($SetDefault) { Write-Host ("default model -> " + $cfg.model) }

$json = $cfg | ConvertTo-Json -Depth 50

if ($DryRun) {
  Write-Host "`n--- dry run, merged config ---`n"
  Write-Host $json
} else {
  Copy-Item $ConfigPath ($ConfigPath + ".bak") -Force
  [System.IO.File]::WriteAllText($ConfigPath, $json, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host ("`nwritten " + $ConfigPath + " (backup: " + $ConfigPath + ".bak)")
}
