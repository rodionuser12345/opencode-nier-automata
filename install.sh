#!/usr/bin/env bash
# Installs the NieR: Automata theme, TUI plugin, and YoRHa Mono font for OpenCode
# on macOS (and Linux).
#
#   - Theme  -> ~/.config/opencode/themes/nier-automata.json (or $XDG_CONFIG_HOME/opencode/...)
#   - Plugin -> ~/.config/opencode/plugins/nier-extras/
#   - Font   -> ~/Library/Fonts/YoRHaMono-660.ttf on macOS (~/.local/share/fonts/ on Linux);
#               --all-users tries /Library/Fonts (macOS) or /usr/local/share/fonts (Linux)
#
# Usage:
#   ./install.sh
#   ./install.sh --set-terminal-font
#   ./install.sh --all-users --set-terminal-font
#   ./install.sh --skip-font

set -euo pipefail

ALL_USERS=0
SET_TERMINAL_FONT=0
SKIP_FONT=0

while [ $# -gt 0 ]; do
  case "$1" in
    --all-users|-AllUsers)
      ALL_USERS=1
      ;;
    --set-terminal-font|-SetTerminalFont)
      SET_TERMINAL_FONT=1
      ;;
    --skip-font|-SkipFont)
      SKIP_FONT=1
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./install.sh [options]

Options:
  --all-users          Try a machine-wide font install (/Library/Fonts on macOS)
                       before falling back to the current user
  --set-terminal-font  Configure your macOS terminal profile (Terminal.app,
                       Ghostty, or Kitty) to use "YoRHa Mono"
  --skip-font          Install theme + plugin only; skip the font
  -h, --help           Show this help
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (try ./install.sh --help)" >&2
      exit 1
      ;;
  esac
  shift
done

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CFG_BASE="${XDG_CONFIG_HOME:-$HOME/.config}"
CFG="$CFG_BASE/opencode"
OS_NAME="$(uname -s)"

step() {
  printf '  %s\n' "$1"
}

warn() {
  printf '  [warn] %s\n' "$1" >&2
}

printf '\nNieR Automata for OpenCode - installer (%s)\n\n' "$OS_NAME"

# --- 1. theme -----------------------------------------------------------------
THEME_DIR="$CFG/themes"
mkdir -p "$THEME_DIR"
cp -f "$REPO/themes/nier-automata.json" "$THEME_DIR/nier-automata.json"
step "[ok] theme    -> $THEME_DIR/nier-automata.json"

# --- 2. plugin ----------------------------------------------------------------
PLUGIN_DIR="$CFG/plugins/nier-extras"
mkdir -p "$PLUGIN_DIR/src" "$PLUGIN_DIR/assets"
cp -f "$REPO/plugins/nier-extras/package.json" "$PLUGIN_DIR/package.json"
cp -f "$REPO/plugins/nier-extras/src/"* "$PLUGIN_DIR/src/"
cp -Rf "$REPO/plugins/nier-extras/assets/." "$PLUGIN_DIR/assets/"
step "[ok] plugin   -> $PLUGIN_DIR"

# --- 3. font ------------------------------------------------------------------
FONT_SRC="$REPO/fonts/YoRHaMono-660.ttf"
if [ "$SKIP_FONT" -eq 1 ]; then
  step "[--] font     skipped (--skip-font)"
else
  FONT_DONE=0
  if [ "$OS_NAME" = "Darwin" ]; then
    if [ "$ALL_USERS" -eq 1 ]; then
      SYS_FONT_DST="/Library/Fonts/YoRHaMono-660.ttf"
      if cp -f "$FONT_SRC" "$SYS_FONT_DST" 2>/dev/null; then
        FONT_DONE=1
        step "[ok] font     installed for all users: $SYS_FONT_DST"
      elif command -v sudo >/dev/null 2>&1 && sudo -n cp -f "$FONT_SRC" "$SYS_FONT_DST" 2>/dev/null; then
        FONT_DONE=1
        step "[ok] font     installed for all users: $SYS_FONT_DST"
      else
        warn "machine-wide install to /Library/Fonts needs sudo (run 'sudo ./install.sh --all-users' or omit --all-users) - falling back to current user"
      fi
    fi

    if [ "$FONT_DONE" -eq 0 ]; then
      USER_FONT_DIR="$HOME/Library/Fonts"
      mkdir -p "$USER_FONT_DIR"
      cp -f "$FONT_SRC" "$USER_FONT_DIR/YoRHaMono-660.ttf"
      step "[ok] font     installed for current user: $USER_FONT_DIR/YoRHaMono-660.ttf"
    fi
  else
    if [ "$ALL_USERS" -eq 1 ]; then
      SYS_FONT_DIR="/usr/local/share/fonts"
      if mkdir -p "$SYS_FONT_DIR" 2>/dev/null && cp -f "$FONT_SRC" "$SYS_FONT_DIR/YoRHaMono-660.ttf" 2>/dev/null; then
        FONT_DONE=1
        step "[ok] font     installed for all users: $SYS_FONT_DIR/YoRHaMono-660.ttf"
      else
        warn "machine-wide install to $SYS_FONT_DIR failed - falling back to current user"
      fi
    fi

    if [ "$FONT_DONE" -eq 0 ]; then
      USER_FONT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/fonts"
      mkdir -p "$USER_FONT_DIR"
      cp -f "$FONT_SRC" "$USER_FONT_DIR/YoRHaMono-660.ttf"
      step "[ok] font     installed for current user: $USER_FONT_DIR/YoRHaMono-660.ttf"
    fi

    if command -v fc-cache >/dev/null 2>&1; then
      fc-cache -f >/dev/null 2>&1 || true
      step "[ok] font     refreshed fontconfig cache (fc-cache)"
    fi
  fi
fi

# --- 4. optional: terminal font face ------------------------------------------
update_kv_font() {
  # $1 = config file, $2 = key regex, $3 = replacement line, $4 = label
  local file="$1"
  local pattern="$2"
  local line="$3"
  local label="$4"

  mkdir -p "$(dirname "$file")"
  if [ -f "$file" ]; then
    cp -f "$file" "$file.bak"
    if grep -Eq "$pattern" "$file"; then
      local tmp="$file.nier.tmp"
      awk -v pat="$pattern" -v rep="$line" '
        BEGIN { done = 0 }
        $0 ~ pat && done == 0 { print rep; done = 1; next }
        { print }
      ' "$file" > "$tmp"
      mv -f "$tmp" "$file"
    else
      printf '\n%s\n' "$line" >> "$file"
    fi
  else
    printf '%s\n' "$line" > "$file"
  fi
  step "[ok] terminal -> $label font set to 'YoRHa Mono' ($file)"
}

if [ "$SET_TERMINAL_FONT" -eq 1 ]; then
  TOUCHED_TERM=0
  TERM_PROG="${TERM_PROGRAM:-}"

  # Apple Terminal.app (only invoke osascript when actually running inside Terminal.app
  # so we never pop open Terminal.app for Ghostty / iTerm2 / Kitty users).
  if [ "$OS_NAME" = "Darwin" ] && [ "$TERM_PROG" = "Apple_Terminal" ] && command -v osascript >/dev/null 2>&1; then
    if osascript <<'APPLESCRIPT' >/dev/null 2>&1
tell application "Terminal"
  set font name of default settings to "YoRHaMono-Regular"
  try
    set font name of current settings of selected tab of front window to "YoRHaMono-Regular"
  end try
end tell
APPLESCRIPT
    then
      TOUCHED_TERM=1
      step "[ok] terminal -> Apple Terminal.app font set to 'YoRHa Mono' (YoRHaMono-Regular)"
    else
      warn "could not update Terminal.app via osascript - set it in Terminal -> Settings -> Profiles -> Text -> Font -> YoRHa Mono"
    fi
  fi

  # Ghostty (macOS Application Support path or XDG config path)
  GHOSTTY_MAC="$HOME/Library/Application Support/com.mitchellh.ghostty/config"
  GHOSTTY_XDG="$CFG_BASE/ghostty/config"
  if [ "$OS_NAME" = "Darwin" ] && { [ -f "$GHOSTTY_MAC" ] || [ "$TERM_PROG" = "ghostty" ]; }; then
    target_ghostty="$GHOSTTY_MAC"
    if [ ! -f "$GHOSTTY_MAC" ] && [ -f "$GHOSTTY_XDG" ]; then
      target_ghostty="$GHOSTTY_XDG"
    fi
    update_kv_font "$target_ghostty" '^[[:space:]]*font-family[[:space:]]*=' 'font-family = "YoRHa Mono"' "Ghostty"
    TOUCHED_TERM=1
  elif [ -f "$GHOSTTY_XDG" ] || [ "$TERM_PROG" = "ghostty" ]; then
    update_kv_font "$GHOSTTY_XDG" '^[[:space:]]*font-family[[:space:]]*=' 'font-family = "YoRHa Mono"' "Ghostty"
    TOUCHED_TERM=1
  fi

  # Kitty
  KITTY_CONF="$CFG_BASE/kitty/kitty.conf"
  if [ -f "$KITTY_CONF" ] || [ "$TERM_PROG" = "kitty" ]; then
    update_kv_font "$KITTY_CONF" '^[[:space:]]*font_family[[:space:]]+' 'font_family YoRHa Mono' "Kitty"
    TOUCHED_TERM=1
  fi

  if [ "$TOUCHED_TERM" -eq 0 ]; then
    warn "did not auto-edit your terminal config (${TERM_PROG:-unknown terminal}). Set font face to 'YoRHa Mono' manually (see README: 'Set the terminal font')."
  fi
fi

# --- done ---------------------------------------------------------------------
printf '\nDone. Next steps:\n'
printf '  1. Select the theme:  open OpenCode -> Ctrl+P -> Open settings -> Theme -> nier-automata\n'
printf '     (or set "theme": { "name": "nier-automata" } in %s/cli.json)\n' "$CFG"
printf '  2. Set your terminal font face to: YoRHa Mono (then restart your terminal)\n'
printf '  3. Restart OpenCode so the plugin loads. Glory to mankind.\n'
printf '  4. (Optional) agent sign-off: ./scripts/install-signoff.sh - every agent reply\n'
printf '     then ends with -|- Glory To Mankind -|- (README: "The -|- Glory To Mankind -|- sign-off")\n\n'
