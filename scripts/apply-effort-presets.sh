#!/usr/bin/env bash
# apply-effort-presets.sh — merge the YoRHa effort presets into an OpenCode config
# on macOS / Linux.
#
# Reads docs/effort-presets.json (the variants fragment) and writes it into the
# target model entry of an opencode.json. The lore names are only variant ids;
# each variant keeps its real reasoning effort, so agents / commands / --model
# can keep forcing them (e.g. provider/model#combat-mode).
#
# Usage:
#   ./scripts/apply-effort-presets.sh --dry-run
#   ./scripts/apply-effort-presets.sh
#   ./scripts/apply-effort-presets.sh --set-default
#   ./scripts/apply-effort-presets.sh --provider google --model some-model
#
# The config is backed up to <config>.bak before being written.

set -euo pipefail

CFG_BASE="${XDG_CONFIG_HOME:-$HOME/.config}"
CONFIG_PATH="$CFG_BASE/opencode/opencode.json"
PROVIDER="strata"
MODEL="qwen4-35b-a3b-ud-q8_k_xl"
SET_DEFAULT=0
DRY_RUN=0

while [ $# -gt 0 ]; do
  case "$1" in
    --config|-ConfigPath)
      CONFIG_PATH="$2"
      shift
      ;;
    --provider|-Provider)
      PROVIDER="$2"
      shift
      ;;
    --model|-Model)
      MODEL="$2"
      shift
      ;;
    --set-default|-SetDefault)
      SET_DEFAULT=1
      ;;
    --dry-run|-DryRun)
      DRY_RUN=1
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/apply-effort-presets.sh [options]

Options:
  --config <path>    Path to opencode.json (default: ~/.config/opencode/opencode.json)
  --provider <id>    Provider key in config.providers (default: strata)
  --model <id>       Model key under providers.<provider>.models (default: qwen4-35b-a3b-ud-q8_k_xl)
  --set-default      Also set top-level "model" to <provider>/<model>#berserk
  --dry-run          Preview the merged config without writing
  -h, --help         Show this help
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (try ./scripts/apply-effort-presets.sh --help)" >&2
      exit 1
      ;;
  esac
  shift
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRAG_PATH="$(cd "$SCRIPT_DIR/.." && pwd)/docs/effort-presets.json"

if [ ! -f "$FRAG_PATH" ]; then
  echo "fragment not found: $FRAG_PATH" >&2
  exit 1
fi
if [ ! -f "$CONFIG_PATH" ]; then
  echo "config not found: $CONFIG_PATH" >&2
  exit 1
fi

run_with_js_runtime() {
  local runtime="$1"
  "$runtime" - "$FRAG_PATH" "$CONFIG_PATH" "$PROVIDER" "$MODEL" "$SET_DEFAULT" "$DRY_RUN" <<'JS'
const fs = require("fs");
const [fragPath, cfgPath, provider, model, setDefRaw, dryRunRaw] = process.argv.slice(2);
const setDefault = setDefRaw === "1";
const dryRun = dryRunRaw === "1";

const frag = JSON.parse(fs.readFileSync(fragPath, "utf8"));
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));

const node = cfg.providers && cfg.providers[provider];
if (!node) {
  console.error(`provider '${provider}' not found in ${cfgPath}`);
  process.exit(1);
}
const m = node.models && node.models[model];
if (!m) {
  console.error(`model '${provider}/${model}' not found in ${cfgPath}`);
  process.exit(1);
}

m.variants = frag.variants;
if (setDefault) {
  cfg.model = `${provider}/${model}#berserk`;
}

console.log(`config : ${cfgPath}`);
console.log(`target : ${provider}/${model}`);
for (const v of m.variants) {
  let d = `  #${v.id}`;
  if (v.settings && v.settings.reasoningEffort) d += ` -> reasoningEffort=${v.settings.reasoningEffort}`;
  if (v.body && v.body.reasoning_effort) d += ` -> reasoning_effort=${v.body.reasoning_effort}`;
  if (v.body && v.body.reasoning_budget_tokens) d += ` -> budget=${v.body.reasoning_budget_tokens}`;
  console.log(d);
}
if (setDefault) console.log(`default model -> ${cfg.model}`);

const json = JSON.stringify(cfg, null, 2) + "\n";
if (dryRun) {
  console.log("\n--- dry run, merged config ---\n");
  process.stdout.write(json);
} else {
  fs.copyFileSync(cfgPath, `${cfgPath}.bak`);
  fs.writeFileSync(cfgPath, json, "utf8");
  console.log(`\nwritten ${cfgPath} (backup: ${cfgPath}.bak)`);
}
JS
}

run_with_python() {
  python3 - "$FRAG_PATH" "$CONFIG_PATH" "$PROVIDER" "$MODEL" "$SET_DEFAULT" "$DRY_RUN" <<'PY'
import json, shutil, sys

frag_path, cfg_path, provider, model, set_def_raw, dry_raw = sys.argv[1:7]
set_default = set_def_raw == "1"
dry_run = dry_raw == "1"

with open(frag_path, "r", encoding="utf-8") as f:
    frag = json.load(f)
with open(cfg_path, "r", encoding="utf-8") as f:
    cfg = json.load(f)

node = (cfg.get("providers") or {}).get(provider)
if not node:
    sys.stderr.write(f"provider '{provider}' not found in {cfg_path}\n")
    sys.exit(1)
m = (node.get("models") or {}).get(model)
if not m:
    sys.stderr.write(f"model '{provider}/{model}' not found in {cfg_path}\n")
    sys.exit(1)

m["variants"] = frag["variants"]
if set_default:
    cfg["model"] = f"{provider}/{model}#berserk"

print(f"config : {cfg_path}")
print(f"target : {provider}/{model}")
for v in m["variants"]:
    d = f"  #{v['id']}"
    s = v.get("settings") or {}
    b = v.get("body") or {}
    if s.get("reasoningEffort"):
        d += f" -> reasoningEffort={s['reasoningEffort']}"
    if b.get("reasoning_effort"):
        d += f" -> reasoning_effort={b['reasoning_effort']}"
    if b.get("reasoning_budget_tokens"):
        d += f" -> budget={b['reasoning_budget_tokens']}"
    print(d)
if set_default:
    print(f"default model -> {cfg['model']}")

out = json.dumps(cfg, indent=2, ensure_ascii=False) + "\n"
if dry_run:
    print("\n--- dry run, merged config ---\n")
    sys.stdout.write(out)
else:
    shutil.copyfile(cfg_path, cfg_path + ".bak")
    with open(cfg_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(out)
    print(f"\nwritten {cfg_path} (backup: {cfg_path}.bak)")
PY
}

run_with_osascript_jxa() {
  # Built into every macOS out of the box (no Xcode CLT, Node, or Python needed).
  osascript -l JavaScript - "$FRAG_PATH" "$CONFIG_PATH" "$PROVIDER" "$MODEL" "$SET_DEFAULT" "$DRY_RUN" <<'JXA'
ObjC.import("Foundation");
ObjC.import("stdlib");

function readUtf8(p) {
  const data = $.NSData.dataWithContentsOfFile(p);
  return ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding));
}
function writeUtf8(p, text) {
  const ns = $.NSString.alloc.initWithUTF8String(text);
  ns.writeToFileAtomicallyEncodingError(p, true, $.NSUTF8StringEncoding, null);
}
function println(s) {
  $.printf("%s\n", s);
}

function run(argv) {
  const [fragPath, cfgPath, provider, model, setDefRaw, dryRunRaw] = argv;
  const setDefault = setDefRaw === "1";
  const dryRun = dryRunRaw === "1";

  const frag = JSON.parse(readUtf8(fragPath));
  const cfg = JSON.parse(readUtf8(cfgPath));

  const node = cfg.providers && cfg.providers[provider];
  if (!node) {
    println("provider '" + provider + "' not found in " + cfgPath);
    $.exit(1);
  }
  const m = node.models && node.models[model];
  if (!m) {
    println("model '" + provider + "/" + model + "' not found in " + cfgPath);
    $.exit(1);
  }

  m.variants = frag.variants;
  if (setDefault) cfg.model = provider + "/" + model + "#berserk";

  println("config : " + cfgPath);
  println("target : " + provider + "/" + model);
  for (let i = 0; i < m.variants.length; i++) {
    const v = m.variants[i];
    let d = "  #" + v.id;
    if (v.settings && v.settings.reasoningEffort) d += " -> reasoningEffort=" + v.settings.reasoningEffort;
    if (v.body && v.body.reasoning_effort) d += " -> reasoning_effort=" + v.body.reasoning_effort;
    if (v.body && v.body.reasoning_budget_tokens) d += " -> budget=" + v.body.reasoning_budget_tokens;
    println(d);
  }
  if (setDefault) println("default model -> " + cfg.model);

  const out = JSON.stringify(cfg, null, 2) + "\n";
  if (dryRun) {
    println("\n--- dry run, merged config ---\n" + out);
  } else {
    writeUtf8(cfgPath + ".bak", readUtf8(cfgPath));
    writeUtf8(cfgPath, out);
    println("\nwritten " + cfgPath + " (backup: " + cfgPath + ".bak)");
  }
}
JXA
}

if command -v node >/dev/null 2>&1; then
  run_with_js_runtime node
elif command -v bun >/dev/null 2>&1; then
  run_with_js_runtime bun
elif [ "$(uname -s)" = "Darwin" ] && command -v osascript >/dev/null 2>&1; then
  run_with_osascript_jxa
elif command -v python3 >/dev/null 2>&1; then
  run_with_python
else
  echo "No JSON runtime found (tried node, bun, osascript, python3)." >&2
  exit 1
fi
