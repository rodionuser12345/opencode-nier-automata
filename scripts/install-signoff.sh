#!/usr/bin/env bash
# Installs the -|- Glory To Mankind -|- response sign-off into OpenCode's global
# instructions file, so every OpenCode session on your machine ends every reply
# with the YoRHa sign-off.
#
# Uses the bundled docs/signoff-AGENTS.md and writes to
# ~/.config/opencode/AGENTS.md (or $XDG_CONFIG_HOME/opencode/AGENTS.md).
#
#   - Target missing             -> created from the bundled file.
#   - Target already has it      -> no-op.
#   - Target exists, no sign-off -> the sign-off section is appended
#                                   (backup written to AGENTS.md.bak).
#   --force                      -> overwrite the target with the bundled file.
#   --dry-run                    -> print what would happen, change nothing.
#   --target <path>              -> install into an arbitrary file instead of
#                                   the default global location (for testing).
#
# Usage:
#   ./scripts/install-signoff.sh --dry-run
#   ./scripts/install-signoff.sh

set -euo pipefail

DRY_RUN=0
FORCE=0
TARGET=""

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run|-DryRun)
      DRY_RUN=1
      ;;
    --force|-Force)
      FORCE=1
      ;;
    --target|-Target)
      if [ $# -lt 2 ]; then
        echo "Missing argument for $1" >&2
        exit 1
      fi
      TARGET="$2"
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/install-signoff.sh [--dry-run] [--force] [--target <path>]
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (try ./scripts/install-signoff.sh --help)" >&2
      exit 1
      ;;
  esac
  shift
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/.." && pwd)"
SRC="$REPO/docs/signoff-AGENTS.md"

if [ ! -f "$SRC" ]; then
  echo "bundled instruction file not found: expected docs/signoff-AGENTS.md (repo root: $REPO)" >&2
  exit 1
fi

if [ -n "$TARGET" ]; then
  DST="$TARGET"
  CFG_DIR="$(dirname "$DST")"
else
  CFG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
  DST="$CFG_DIR/AGENTS.md"
fi

MARKER="-|- Glory To Mankind -|-"

# Extract the sign-off section: from the first '## ' heading to end of file.
SECTION="$(awk 'found || /^## / { found = 1; print }' "$SRC")"
if [ -z "$SECTION" ]; then
  echo "no '## ' section found in $SRC - cannot extract the sign-off section" >&2
  exit 1
fi

EXISTS=0
HAS_MARKER=0
if [ -f "$DST" ]; then
  EXISTS=1
  if grep -Fq -- "$MARKER" "$DST"; then
    HAS_MARKER=1
  fi
fi

if [ "$DRY_RUN" -eq 1 ]; then
  printf '[dry-run] source : %s\n' "$SRC"
  printf '[dry-run] target : %s\n' "$DST"
  if [ "$EXISTS" -eq 0 ]; then
    printf '[dry-run] action : create the target from the bundled file\n'
  elif [ "$FORCE" -eq 1 ]; then
    printf '[dry-run] action : overwrite the target with the bundled file\n'
  elif [ "$HAS_MARKER" -eq 1 ]; then
    printf '[dry-run] action : none - the sign-off is already installed\n'
  else
    printf '[dry-run] action : append the sign-off section (backup: %s.bak)\n' "$DST"
  fi
  printf 'DRYRUN DONE\n'
  exit 0
fi

if [ "$EXISTS" -eq 1 ] && [ "$HAS_MARKER" -eq 1 ] && [ "$FORCE" -eq 0 ]; then
  printf '[ok] sign-off already installed in %s - nothing to do\n' "$DST"
  printf 'SIGNOFF DONE\n'
  exit 0
fi

mkdir -p "$CFG_DIR"

if [ "$EXISTS" -eq 1 ] && [ "$FORCE" -eq 0 ]; then
  cp -f "$DST" "$DST.bak"
  printf '\n%s\n' "$SECTION" >> "$DST"
  printf '[ok] appended the sign-off section to %s (backup: %s.bak)\n' "$DST" "$DST"
else
  cp -f "$SRC" "$DST"
  if [ "$FORCE" -eq 1 ] && [ "$EXISTS" -eq 1 ]; then
    printf '[ok] overwritten %s with the bundled file (--force)\n' "$DST"
  else
    printf '[ok] installed %s from docs/signoff-AGENTS.md\n' "$DST"
  fi
fi

printf 'OpenCode notices instruction-file changes and applies them before the next prompt - no restart needed.\n'
printf 'SIGNOFF DONE\n'
