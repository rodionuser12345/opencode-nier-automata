#Requires -Version 5.1
<#
.SYNOPSIS
    Installs the NieR Automata theme, TUI plugin, and YoRHa Mono font for OpenCode.

.DESCRIPTION
    - Theme  -> %USERPROFILE%\.config\opencode\themes\nier-automata.json
    - Plugin -> %USERPROFILE%\.config\opencode\plugins\nier-extras\
    - Font   -> current user by default (no admin required); -AllUsers tries machine-wide

    After installing, select the theme in OpenCode (Ctrl+P -> Open settings -> Theme)
    and set your terminal's font face to "YoRHa Mono". See README.md for details.

.EXAMPLE
    .\install.ps1

.EXAMPLE
    .\install.ps1 -AllUsers -SetTerminalFont
#>
[CmdletBinding()]
param(
    # Try a machine-wide font install (C:\Windows\Fonts + HKLM) before falling back to per-user.
    [switch]$AllUsers,

    # Point Windows Terminal's default profile at "YoRHa Mono" (rewrites settings.json).
    [switch]$SetTerminalFont,

    # Install theme + plugin only; skip the font.
    [switch]$SkipFont
)

$ErrorActionPreference = "Stop"
$repo = $PSScriptRoot
$cfg  = Join-Path $env:USERPROFILE ".config\opencode"

function Step([string]$message) { Write-Host "  $message" }

Write-Host ""
Write-Host "NieR Automata for OpenCode - installer" -ForegroundColor Gray
Write-Host ""

# --- 1. theme ----------------------------------------------------------------
$themeDir = Join-Path $cfg "themes"
New-Item -ItemType Directory -Force -Path $themeDir | Out-Null
Copy-Item (Join-Path $repo "themes\nier-automata.json") -Destination $themeDir -Force
Step "[ok] theme    -> $themeDir\nier-automata.json"

# --- 2. plugin ---------------------------------------------------------------
$pluginDir = Join-Path $cfg "plugins\nier-extras"
New-Item -ItemType Directory -Force -Path (Join-Path $pluginDir "src") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $pluginDir "assets") | Out-Null
Copy-Item (Join-Path $repo "plugins\nier-extras\package.json") -Destination $pluginDir -Force
Copy-Item (Join-Path $repo "plugins\nier-extras\src\*")        -Destination (Join-Path $pluginDir "src") -Force
Copy-Item (Join-Path $repo "plugins\nier-extras\assets\*")     -Destination (Join-Path $pluginDir "assets") -Recurse -Force
Step "[ok] plugin   -> $pluginDir"

# --- 3. font -----------------------------------------------------------------
if ($SkipFont) {
    Step "[--] font     skipped (-SkipFont)"
} else {
    $fontSrc  = Join-Path $repo "fonts\YoRHaMono-660.ttf"
    $regName  = "YoRHa Mono (TrueType)"
    $done     = $false

    if ($AllUsers) {
        try {
            $dst = Join-Path $env:windir "Fonts\YoRHaMono-660.ttf"
            Copy-Item $fontSrc $dst -Force
            $reg = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts"
            if (-not (Test-Path $reg)) { New-Item -Path $reg -Force | Out-Null }
            Set-ItemProperty -Path $reg -Name $regName -Value "YoRHaMono-660.ttf"
            $done = $true
            Step "[ok] font     installed for all users: $dst"
        } catch {
            Write-Warning "machine-wide install failed ($($_.Exception.Message)) - falling back to current user"
        }
    }

    if (-not $done) {
        $dst = Join-Path $env:LOCALAPPDATA "Microsoft\Windows\Fonts\YoRHaMono-660.ttf"
        New-Item -ItemType Directory -Force -Path (Split-Path $dst) | Out-Null
        Copy-Item $fontSrc $dst -Force
        $reg = "HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts"
        if (-not (Test-Path $reg)) { New-Item -Path $reg -Force | Out-Null }
        Set-ItemProperty -Path $reg -Name $regName -Value $dst
        # Broadcast the font-set change so running apps can pick it up.
        if (-not ("NieRFontNotify" -as [type])) {
            Add-Type -Name NieRFontNotify -Namespace Native -MemberDefinition @'
[DllImport("shell32.dll")]
public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);
'@
        }
        [Native.NieRFontNotify]::SHChangeNotify(0x1000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero) # SHCNE_UPDATEDIR | SHCNF_FLUSH
        Step "[ok] font     installed for current user: $dst"
    }

    # Sanity check: does the family resolve?
    try {
        Add-Type -AssemblyName System.Drawing
        $found = (New-Object System.Drawing.Text.InstalledFontCollection).Families |
            Where-Object { $_.Name -eq "YoRHa Mono" }
        if ($found) {
            Step "[ok] font     family 'YoRHa Mono' resolves"
        } else {
            Write-Warning "'YoRHa Mono' is not visible to this process yet. Restart your terminal - if it still does not appear, sign out and back in (Windows caches the font list per session)."
        }
    } catch {
        Write-Warning "could not verify the font family: $($_.Exception.Message)"
    }
}

# --- 4. optional: Windows Terminal font face ----------------------------------
if ($SetTerminalFont) {
    $wtSettings = Join-Path $env:LOCALAPPDATA "Packages\Microsoft.WindowsTerminal_8wekyb3d8bbwe\LocalState\settings.json"
    if (-not (Test-Path $wtSettings)) {
        Write-Warning "Windows Terminal settings not found at $wtSettings - set the font face manually (README: 'Set the terminal font')."
    } else {
        try {
            $json = Get-Content $wtSettings -Raw | ConvertFrom-Json
            if (-not $json.profiles)          { $json | Add-Member -NotePropertyName profiles -NotePropertyValue ([pscustomobject]@{}) -Force }
            if (-not $json.profiles.defaults) { $json.profiles | Add-Member -NotePropertyName defaults -NotePropertyValue ([pscustomobject]@{}) -Force }
            if (-not $json.profiles.defaults.font) { $json.profiles.defaults | Add-Member -NotePropertyName font -NotePropertyValue ([pscustomobject]@{}) -Force }
            $json.profiles.defaults.font.face = "YoRHa Mono"
            # Write back as UTF-8 without BOM so strict JSON parsers stay happy.
            [System.IO.File]::WriteAllText($wtSettings, ($json | ConvertTo-Json -Depth 30), (New-Object System.Text.UTF8Encoding($false)))
            Step "[ok] terminal -> default profile font face set to 'YoRHa Mono' (restart Windows Terminal)"
        } catch {
            Write-Warning "could not update Windows Terminal settings ($($_.Exception.Message)). Set it manually: Settings -> profile -> Appearance -> Font face: 'YoRHa Mono'"
        }
    }
}

# --- done ---------------------------------------------------------------------
Write-Host ""
Write-Host "Done. Next steps:" -ForegroundColor Green
Write-Host "  1. Select the theme:  open OpenCode -> Ctrl+P -> Open settings -> Theme -> nier-automata"
Write-Host "     (or set ""theme"": { ""name"": ""nier-automata"" } in ~/.config/opencode/cli.json)"
Write-Host "  2. Set your terminal font face to: YoRHa Mono"
Write-Host "  3. Restart OpenCode so the plugin loads. Glory to mankind."
Write-Host "  4. (Optional) agent sign-off: .\scripts\install-signoff.ps1 - every agent reply"
Write-Host "     then ends with -|- Glory To Mankind -|- (README: 'The -|- Glory To Mankind -|- sign-off')"
Write-Host ""