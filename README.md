# opencode-nier-automata

**NieR: Automata** theme, TUI plugin, and terminal font for [OpenCode](https://opencode.ai) V2.

> Glory to mankind.

A monochrome, pixel-verified recreation of the game's UI: the LOADING boot screen, the
bunker's monochrome panels, and the HP bar — now running your AI sessions inside it.

## Screenshots

Live captures from the running TUI. The boot recording is dark mode; the home and the
chat both compare light and dark side by side.

![NieR: Automata boot splash recreated inside the OpenCode TUI](docs/screenshots/splash.gif)

*The boot splash, recorded from the running TUI: the in-game LOADING screen streaming its
boot log while the YoRHa wordmark pulses in behind it, then handing over to the themed home
screen. `/yoha` replays it on demand.*

![OpenCode home screen in light and dark mode, side by side](docs/screenshots/compare-home.png)

*The home screen, light and dark: the same monochrome palette in both — only the background
inverts, and the pod-style status footer stays put.*

![Themed OpenCode chat session in light and dark mode, side by side](docs/screenshots/compare-chat.png)

*Chat in light and dark: the same rendered Markdown on both palettes — heading bands,
the red accent on inline markup, and the pod-style footer replacing the token counter.
Sessions stay fully monochrome until the game does not.*

Additional single-mode captures (`home.png`, `chat.png`, `chat-dark.png`, `splash.png`)
remain in `docs/screenshots/`.

## What's inside

| Component | Path | Description |
|---|---|---|
| Theme | `themes/nier-automata.json` | Complete V2 theme, light + dark modes: monochrome palette with red accent anchors, dark heading bands, embedded dark code panels |
| TUI plugin | `plugins/nier-extras/` | Boot splash, HP-bar context meter, corner roundel, `/yoha` command, NieR attention sounds |
| Font | `fonts/YoRHaMono-660.ttf` | **YoRHa Mono** — a true monospace terminal font derived from Cezanne, the game's UI typeface |
| Effort presets | `docs/effort-presets.json`, `scripts/apply-effort-presets.ps1` | Lore-named reasoning-effort variants that map to real effort values |
| Agent instructions | `AGENTS.md` | The `-|- Glory To Mankind -|-` sign-off rule and the single-commit convention, for any AI agent working in the repo |
| Sign-off installer | `scripts/install-signoff.ps1`, `docs/signoff-AGENTS.md` | One-command setup of the `-|- Glory To Mankind -|-` reply sign-off for every workspace on your machine |

### Plugin features

- **Boot splash** — recreates the in-game LOADING screen: streaming boot log, pulsating
  YoRHa wordmark, corner roundel. The chat stays fully hidden until the splash finishes;
  **click anywhere to skip it**.
- **Bunker artwork** — tone-mapped line art of the Bunker ships
  (`assets/ship-light.png`, `assets/ship-dark.png`) ships with the plugin but is
  deliberately **not** mounted as a live `<image>`: terminal raster paths (sixel /
  Unicode blocks) shred thin transparent line art into speckle, so splash and chat
  stay plain by design.
- **HP-bar footer** — replaces the token counter with the game's HP-bar styling; the fill
  shows **remaining** context and drains as the session grows. Monochrome by design.
- **`/yoha`** — replays the boot splash at any time (alias: `/nier-splash`).
- **Attention sounds** — every notification sound is a re-cut NieR key sound.
  See [Attention sounds](#attention-sounds).

### Attention sounds

The built-in attention sounds and the plugin's two custom cues are re-cut slices of
the in-game key sounds from the Mechvibes **"NieR Automata"** keyboard pack
(g3nsvrv): trimmed at the source waveform, faded, and normalized to -1 dBFS, then
shipped as WAV under `plugins/nier-extras/assets/sounds/`.

| Slot | Sound | Fires when (verified against the v2.5.1 binary) |
|---|---|---|
| `default` | key click | fallback only — any attention emitter that names no valid slot; the built-in emitters below always name one, so this catches plugin emitters |
| `question` | arrow keys | the agent asks a question (a form is created); deduped per form, cleared when it is replied to or cancelled |
| `permission` | Esc | a permission is requested; deduped per request, cleared when it is answered |
| `error` | Backspace | a session fails (plus an error toast); stays silent for provider rate-limit failures by design |
| `done` | Enter | a top-level session succeeds or is interrupted; a parent whose subagents are still running stays silent — the subagents ring individually |
| `subagent_done` | F2 | a subagent session succeeds or is interrupted (sound only, never a desktop notification) |
| boot splash complete (plugin) | F1 | the boot splash finishes its animation |
| `/yoha` (plugin) | lock keys | `/yoha` (alias `/nier-splash`) is invoked |

All six built-in sounds play regardless of window focus; desktop notifications
only fire while the TUI is blurred. These six slots are the complete set the host
knows — there are no hidden extra slots to map.

The six built-in slots are remapped through `cli.json` — add an `attention.sounds`
block (paths resolve relative to the config directory):

```json
{
  "attention": {
    "sound": true,
    "volume": 0.5,
    "sounds": {
      "default": "plugins/nier-extras/assets/sounds/mechvibes_keyclick.wav",
      "question": "plugins/nier-extras/assets/sounds/mechvibes_arrows.wav",
      "permission": "plugins/nier-extras/assets/sounds/mechvibes_escape.wav",
      "error": "plugins/nier-extras/assets/sounds/mechvibes_backspace.wav",
      "done": "plugins/nier-extras/assets/sounds/mechvibes_enter.wav",
      "subagent_done": "plugins/nier-extras/assets/sounds/mechvibes_f2.wav"
    }
  }
}
```

`cli.json` hot-reloads, so the six built-in sounds apply without a restart. The two
custom cues play through the plugin's own audio instance: they load at TUI startup
(fully restart OpenCode after installing), follow your `attention.sound` and
`attention.volume` settings, and degrade to silence if a file fails to load.

### The font

- Latin outlines based on **Cezanne** (the NieR UI face), re-spaced to a uniform
  660/1000 em advance width → true monospace in any terminal.
- CJK and kana at double width (2× advance), so mixed-script text stays aligned.
- 256 braille-cell glyphs for box-drawing and graphics fidelity.
- Missing glyphs grafted from DejaVu Sans Mono.

## Requirements

- **Windows 10/11** for the one-command installer (PowerShell 5.1+, no admin required).
  The theme, plugin, and font work anywhere OpenCode runs.
- OpenCode V2 (tested on 2.5.x)
- Windows Terminal recommended; any TrueType-capable terminal works

## Install (Windows)

```powershell
git clone https://github.com/rodionuser12345/opencode-nier-automata.git
cd opencode-nier-automata
.\install.ps1
```

The installer:

1. Copies the theme → `%USERPROFILE%\.config\opencode\themes\`
2. Copies the plugin → `%USERPROFILE%\.config\opencode\plugins\nier-extras\`
3. Installs the font for the current user (no UAC prompt)

Optional flags:

| Flag | Effect |
|---|---|
| `-AllUsers` | Try a machine-wide font install instead (needs elevation) |
| `-SetTerminalFont` | Point Windows Terminal's default profile at YoRHa Mono |
| `-SkipFont` | Install theme + plugin only |

Then finish the setup:

1. **Select the theme** — in OpenCode press `Ctrl+P` → **Open settings** → **Theme** →
   `nier-automata`. Or set it in `~/.config/opencode/cli.json`:

   ```json
   { "theme": { "name": "nier-automata", "mode": "system" } }
   ```

   (`"mode"` can be `"light"`, `"dark"`, or `"system"` to follow your terminal.)

2. **Set the terminal font** — Windows Terminal → Settings → your profile → Appearance →
   **Font face: `YoRHa Mono`**, then fully restart Windows Terminal. Equivalent JSON:

   ```json
   "profiles": {
     "defaults": {
       "font": { "face": "YoRHa Mono" }
     }
   }
   ```

3. **Restart OpenCode** — plugins load at TUI startup.

### Manual install (any platform)

| Copy | From | To |
|---|---|---|
| Theme | `themes/nier-automata.json` | `~/.config/opencode/themes/` |
| Plugin | the whole `plugins/nier-extras/` directory | `~/.config/opencode/plugins/` |
| Font | `fonts/YoRHaMono-660.ttf` | your OS font installer, then set it as your terminal font |

Plugins under `~/.config/opencode/plugins/` are discovered automatically — no
`opencode.json` entry needed. The theme's file name (minus `.json`) is its name.

## Usage

- `/yoha` — replay the boot splash.
- Click anywhere during the splash to skip straight to the chat.
- The HP bar in the footer shows remaining context.

### The `-|- Glory To Mankind -|-` sign-off

This repo ships an [`AGENTS.md`](AGENTS.md), so **every agent working inside it ends
every reply with the YoRHa sign-off** — this exact string as the final line, on its
own line, with nothing after it:

```text
-|- Glory To Mankind -|-
```

It is a hard rule in `AGENTS.md`, not a suggestion: exact capitalization, no
translation, no decoration, every single turn.

Want it in **every workspace**, not just this repo? Install the bundled instruction
into OpenCode's global `AGENTS.md`:

```powershell
.\scripts\install-signoff.ps1 -DryRun   # preview what would happen
.\scripts\install-signoff.ps1           # install into ~/.config/opencode/AGENTS.md
```

The script uses the bundled `docs/signoff-AGENTS.md`. If you already have a global
`AGENTS.md`, the sign-off section is appended to it (with an `AGENTS.md.bak`
backup); `-Force` overwrites instead. OpenCode picks instruction-file changes up
before your next prompt — no restart needed.

### Plugin option

The plugin accepts one option, `splash` (default `true`). Set it to `false` to boot
straight into the chat — `/yoha` still replays the splash on demand:

```jsonc
// ~/.config/opencode/opencode.json
// (relative paths resolve from the config file's directory)
{
  "plugins": [
    {
      "package": "./plugins/nier-extras",
      "options": { "splash": false }
    }
  ]
}
```

### Optional: full immersion

Rename your provider and models to match the theme. In `opencode.json`, add a `name`
to any provider and model:

```jsonc
{
  "providers": {
    "your-provider": {
      "name": "YoRHa No. 2 Type E",
      "models": {
        "some-model": { "name": "2B" }
      }
    }
  }
}
```

### YoRHa effort presets

Reasoning-effort presets dressed in YoRHa uniforms. The lore names are only variant **ids** —
each one still maps to a real effort value, so the engine, agents, commands and `--model` can
force them exactly as before:

| Preset (`#suffix`) | Real effort sent to the engine |
|---|---|
| `#sealed` | reasoning off |
| `#salvage` | budget-only (4096 tokens) |
| `#pod-support` | `low` |
| `#combat-mode` | `medium` |
| `#glory-to-mankind` | `high` |
| `#berserk` | `xhigh` |

Pin a tier anywhere a model string is accepted — agent frontmatter, a command, or one run:

```text
strata/qwen4-35b-a3b-ud-q8_k_xl#combat-mode
```

The fragment lives in `docs/effort-presets.json`. Merge it into your global config with:

```powershell
.\scripts\apply-effort-presets.ps1 -DryRun   # preview the merged config
.\scripts\apply-effort-presets.ps1           # merge into ~/.config/opencode/opencode.json
```

The script merges the `variants` array into your model entry (backing up to `opencode.json.bak`);
with `-SetDefault` it also points the default `model` at `#berserk`. Use `-Provider` / `-Model`
for other setups — the same name→effort mapping works on any provider.

## Troubleshooting

**Windows Terminal warns "Unable to find the following fonts: YoRHa Mono"** even though
the font is installed and renders fine.
Windows Terminal's per-process font lookup can go stale — commonly after an input-language
switch or a font update. **Fix: re-run the font install** — double-click
`fonts\YoRHaMono-660.ttf` and click **Install** (or right-click → *Install*), then fully
restart Windows Terminal. This is verified to clear the warning. If you have admin rights,
prefer **Install for all users**: some Terminal builds handle per-user font registrations
less reliably.

**The font doesn't show up in the terminal's font list after installing.**
Restart the terminal; if it's still missing, sign out and back in — Windows caches the
font list per session.

**No splash or HP bar.**
Plugins load at TUI startup only — quit OpenCode completely (every window) and reopen.

## Repository layout

```
opencode-nier-automata/
├── AGENTS.md                       # agent instructions: -|- Glory To Mankind -|- sign-off, single-commit rule
├── themes/
│   └── nier-automata.json      # V2 theme (complete base tree, light + dark)
├── plugins/
│   └── nier-extras/
│       ├── package.json
│       ├── src/
│       │   ├── index.ts        # server part (placeholder)
│       │   └── tui.tsx         # TUI part: splash, HP bar, /yoha
│       └── assets/
│           ├── ship-light.png
│           ├── ship-dark.png
│           └── sounds/            # NieR key-sound slices (WAV) for the attention system
├── fonts/
│   └── YoRHaMono-660.ttf       # YoRHa Mono
├── docs/
│   ├── effort-presets.json     # YoRHa effort preset fragment (variants array)
│   ├── screenshots/            # live TUI captures: splash.gif, light|dark comparisons, stills
│   └── signoff-AGENTS.md       # bundled sign-off instruction for scripts/install-signoff.ps1
├── scripts/
│   ├── apply-effort-presets.ps1 # merge the effort presets into opencode.json
│   └── install-signoff.ps1      # install the -|- Glory To Mankind -|- sign-off globally
├── install.ps1
├── README.md
└── LICENSE
```

## About the font

"YoRHa Mono" is a derived work: Latin outlines based on **Cezanne** (Fontworks), re-spaced
to a uniform advance width for true monospace rendering; CJK/kana doubled to 2× width;
256 braille cells synthesized for graphics; missing glyphs grafted from DejaVu Sans Mono.
Cezanne's outlines are © Fontworks — the TTF is provided as-is for personal use; check
Fontworks' licensing terms before redistributing or commercial use.

## Built in OpenCode

Everything in this repository — the theme JSON, the TUI plugin, the sound re-cuts, the
font build, the installer, this README, and the screenshots above — was created entirely
inside OpenCode,
by the current Qwen model (`strata/qwen4-35b-a3b-ud-q8_k_xl`, running as the agent
"2B" / "YoRHa No. 2 Type E"). No IDE and no hand-editing outside the TUI: the colors were
pixel-sampled from in-game screenshots by the same agent, and the screenshots above were
captured from the live TUI itself.

## Credits

- NieR: Automata — Square Enix / PlatinumGames / YoRHa project (dir. Yoko Taro)
- NieR key sounds — g3nsvrv, via the Mechvibes library (personal use; the original
  author can claim the pack and change its license)
- Cezanne — Fontworks
- DejaVu Sans Mono — DejaVu project
- [OpenCode](https://opencode.ai) — the harness this all lives in

Colors and layout were sampled and verified pixel-by-pixel against in-game screenshots.

## License

[MIT](LICENSE) — except the font (see *About the font*) and the key-sound slices
(personal use; see *Credits* above).