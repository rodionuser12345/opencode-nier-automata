# opencode-nier-automata

**NieR: Automata** theme, TUI plugin, and terminal font for [OpenCode](https://opencode.ai) V2.

> Glory to mankind.

A monochrome, pixel-verified recreation of the game's UI: the LOADING boot screen, the
bunker's monochrome panels, and the HP bar — now running your AI sessions inside it.

## Screenshots

Live captures from the running TUI (OpenCode 2.7.0, YoRHa Mono). The boot and sprite
recordings are dark mode; the home and chat compare light and dark side by side.

![NieR: Automata boot splash recreated inside the OpenCode TUI](docs/screenshots/splash.gif)

*The boot splash, recorded from the running TUI: the in-game LOADING screen with the
YoRHa Bunker schematic streaming its boot log while the YoRHa wordmark pulses in behind
it, then handing over to the themed home screen. `/yoha` replays it on demand.*

![OpenCode home screen in light and dark mode, side by side](docs/screenshots/compare-home.png)

*The home screen, light and dark: the same monochrome palette in both — only the background
inverts, while the Bunker orbital-base emblem, `[ YoRHa ]` badge, and `♪ Sounds` tab stay put.*

![Themed OpenCode chat session in light and dark mode, side by side](docs/screenshots/compare-chat.png)

*Chat in light and dark: rendered Markdown on both palettes — dark heading bands, crimson
emphasis anchors, the Bunker emblem clearing the scrollbar, single-line HP context bar,
and centered 2B & Pod 042 footer sprites.*

![Animated 2B, Pod 042, 9S, and Stubby Machine Lifeform sprites in the footer](docs/screenshots/sprites.gif)

*Animated footer sprites (`/sprites demo`): Pod 042 scanning, 2B's Virtuous Contract
slash combo + Pod laser against a Stubby Machine Lifeform, 9S hacking ring, alert guard,
katana sheath glint, and Logic-Virus glitch. Click the stage to switch `Full Color ↔ Mono + Red`.*

![Sounds jukebox popover anchored above the bottom bar](docs/screenshots/jukebox.png)

*The `♪ Sounds` Jukebox: floating NieR-style track selector anchored above the bottom-right
tab with recursive disc scanning (`D1`/`D2`/`D3`), auto-next or single-track loop, and
a single-line live volume bar.*

Additional single-mode captures (`home.png`, `chat.png`, `chat-dark.png`, `splash.png`)
remain in `docs/screenshots/`.

## What's inside

| Component | Path | Description |
|---|---|---|
| Theme | `themes/nier-automata.json` | Complete V2 theme, light + dark modes: monochrome palette with red accent anchors, dark heading bands, embedded dark code panels |
| TUI plugin | `plugins/nier-extras/` | Boot splash, Bunker orbital-base emblem, HP-bar context meter, animated 2B/Pod/9S footer sprites, `♪ Sounds` music jukebox, `/yoha` command, NieR attention sounds |
| Font | `fonts/YoRHaMono-660.ttf` | **YoRHa Mono** — a true monospace terminal font derived from Cezanne, the game's UI typeface |
| Effort presets | `docs/effort-presets.json`, `scripts/apply-effort-presets.{sh,ps1}` | Lore-named reasoning-effort variants that map to real effort values |
| Agent instructions | `AGENTS.md` | The <code>-&#124;- Glory To Mankind -&#124;-</code> sign-off rule and the single-commit convention, for any AI agent working in the repo |
| Sign-off installer | `scripts/install-signoff.{sh,ps1}`, `docs/signoff-AGENTS.md` | One-command setup of the <code>-&#124;- Glory To Mankind -&#124;-</code> reply sign-off for every workspace on your machine |

### Plugin features

- **Boot splash** — recreates the in-game LOADING screen: streaming boot log, pulsating
  YoRHa wordmark, and the Bunker orbital-base schematic. Plays once per TUI process; the
  chat stays fully hidden until it finishes, and **clicking anywhere skips it**.
- **YoRHa Bunker emblem** — a `17×5` architectural schematic of the Orbital Base rendered
  natively in YoRHa Mono in both the splash header and the top-right corner of the TUI
  (positioned behind chat content with clearance for the scrollbar).
- **Bunker artwork** — tone-mapped line art of the Bunker ships
  (`assets/ship-light.png`, `assets/ship-dark.png`) ships with the plugin but is
  deliberately **not** mounted as a live `<image>`: terminal raster paths (sixel /
  Unicode blocks) shred thin transparent line art into speckle, so splash and chat
  stay plain by design.
- **HP-bar footer & animated YoRHa sprites** — replaces the token counter with a
  single-line gauge (`━`/`─`) in the active theme's ink (fill shows **remaining** context,
  draining as the session grows and shifting to red at ≤ 25%), with a compact, centered
  3-row (`28×3` Quadrant-block) pixel-art diorama of **2B, Pod 042, 9S, and a Stubby
  Machine Lifeform** reacting live to OpenCode's state: calm standby & Pod hover when
  idle, Pod scanning while thinking, *Virtuous Contract* slash combo + Pod laser during
  tool/shell calls, 9S hacking ring during subagents, red `!` alert + guard on permission
  prompts, katana glint on completion, and Logic-Virus glitch on error. Defaults to
  **Full Color**; click the stage or run `/sprites` to switch live between `color`,
  `mono`, and `off` (or `/sprites demo` to preview every move).
- **`♪ Sounds` Jukebox** — an in-TUI music player modeled after *NieR: Automata*'s select
  menus. Click **`♪ Sounds`** on the right end of the bottom bar (or run `/sounds`) to
  open a floating jukebox popover anchored above it, point it at any local folder of
  `.mp3`, `.flac`, or `.wav` tracks (subfolders such as `Disc 1`/`Disc 2`/`Disc 3` are
  scanned recursively), and stream tracks natively through OpenTUI's built-in audio
  engine with automatic next-track playback (or single-track loop via `r` / clicking
  `[NEXT]`), independent live volume, instant mute, durable folder/volume persistence,
  and subtle NieR menu clicks. *(Bring your own soundtrack folder — no copyrighted music
  is bundled.)*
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

- **macOS** (Apple Silicon & Intel — Bash/Zsh, no `sudo` or Homebrew required) or
  **Windows 10/11** (PowerShell 5.1+, no admin required) for the one-command installers;
  `install.sh` and manual install also work on **Linux**.
- OpenCode V2 (tested on 2.5.x–2.7.x)
- Any TrueType-capable terminal — Ghostty, iTerm2, Kitty, WezTerm, Alacritty, or
  Terminal.app on macOS; Windows Terminal on Windows

## Install

### macOS (and Linux)

```bash
git clone https://github.com/rodionuser12345/opencode-nier-automata.git
cd opencode-nier-automata
./install.sh
```

The installer (respects `$XDG_CONFIG_HOME`, defaulting to `~/.config`):

1. Copies the theme → `~/.config/opencode/themes/`
2. Copies the plugin → `~/.config/opencode/plugins/nier-extras/`
3. Installs the font for the current user (`~/Library/Fonts/` on macOS,
   `~/.local/share/fonts/` on Linux — no `sudo` prompt)

Optional flags:

| Flag | Effect |
|---|---|
| `--all-users` | Try a machine-wide font install (`/Library/Fonts` on macOS) before falling back to current user |
| `--set-terminal-font` | Configure Terminal.app (when running inside it), Ghostty, or Kitty to use `YoRHa Mono` |
| `--skip-font` | Install theme + plugin only |

### Windows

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

### Finish the setup

1. **Select the theme** — in OpenCode press `Ctrl+P` → **Open settings** → **Theme** →
   `nier-automata`. Or set it in `~/.config/opencode/cli.json`:

   ```json
   { "theme": { "name": "nier-automata", "mode": "system" } }
   ```

   (`"mode"` can be `"light"`, `"dark"`, or `"system"` to follow your terminal.)

2. **Set the terminal font to `YoRHa Mono`**, then fully restart your terminal:
   - **Ghostty (macOS / Linux)** — `~/Library/Application Support/com.mitchellh.ghostty/config`
     (or `~/.config/ghostty/config`):
     ```ini
     font-family = "YoRHa Mono"
     ```
   - **iTerm2 (macOS)** — Settings (`Cmd+,`) → **Profiles** → **Text** → **Font**: `YoRHa Mono`
   - **Apple Terminal.app (macOS)** — Settings (`Cmd+,`) → **Profiles** → **Text** → **Font** →
     **Change…** → `YoRHa Mono`
   - **Kitty** — `~/.config/kitty/kitty.conf`: `font_family YoRHa Mono`
   - **WezTerm** — `~/.wezterm.lua`: `config.font = wezterm.font("YoRHa Mono")`
   - **Alacritty** — `~/.config/alacritty/alacritty.toml`: `[font.normal]` → `family = "YoRHa Mono"`
   - **Windows Terminal** — Settings → your profile → Appearance → **Font face: `YoRHa Mono`**
     (or `"profiles": { "defaults": { "font": { "face": "YoRHa Mono" } } }` in `settings.json`)

3. **Restart OpenCode** — plugins load at TUI startup.

### Manual install (any platform)

| Copy | From | To |
|---|---|---|
| Theme | `themes/nier-automata.json` | `~/.config/opencode/themes/` |
| Plugin | the whole `plugins/nier-extras/` directory | `~/.config/opencode/plugins/` |
| Font | `fonts/YoRHaMono-660.ttf` | `~/Library/Fonts/` (macOS), OS font installer (Windows), or `~/.local/share/fonts/` (Linux) |

Plugins under `~/.config/opencode/plugins/` are discovered automatically — no
`opencode.json` entry needed. The theme's file name (minus `.json`) is its name.

## Usage

- `/yoha` — replay the boot splash.
- Click anywhere during the splash to skip straight to the chat.
- The HP bar in the footer shows remaining context; the centered **YoRHa sprite diorama**
  animates live with OpenCode's state:
  - Click directly on 2B / Pod 042 to toggle **`Full Color ↔ Mono + Red`** live.
  - `/sprites` (aliases `/nier-sprites`, `/diorama`) — cycle `color → mono → off`, set
    explicitly (`/sprites color`, `/sprites mono`, `/sprites off`), or preview every move
    with `/sprites demo`.
- **`♪ Sounds` Jukebox** — click **`♪ Sounds`** at the bottom-right (when `debug.devtools`
  is enabled; otherwise in the home footer status) or run `/sounds` (aliases `/music`,
  `/jukebox`; pass a path like `/sounds ~/Music/NieR-OST` to set the folder directly):
  - `↑`/`↓` (`j`/`k`, `PgUp`/`PgDn`, mouse wheel) — scroll tracks
  - `Enter` or click a track — play track (click again or press `Space` to stop);
    automatically advances to the next track when finished
  - `n` / `p` — next / previous track · `r` (or click `[NEXT]` / `[LOOP 1]`) — toggle
    auto-next playlist vs. single-track loop
  - `←`/`→` or `-`/`+` (or click `[-]`/`[+]`) — live volume in 5% steps
  - `m` — mute / unmute · `f` — change music folder (on macOS you can drag a folder straight
    from Finder into the prompt) · `Esc` or click outside — close menu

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

```bash
# macOS / Linux
./scripts/install-signoff.sh --dry-run   # preview what would happen
./scripts/install-signoff.sh             # install into ~/.config/opencode/AGENTS.md
```

```powershell
# Windows
.\scripts\install-signoff.ps1 -DryRun    # preview what would happen
.\scripts\install-signoff.ps1            # install into ~/.config/opencode/AGENTS.md
```

Both scripts use the bundled `docs/signoff-AGENTS.md`. If you already have a global
`AGENTS.md`, the sign-off section is appended to it (with an `AGENTS.md.bak`
backup); `--force` / `-Force` overwrites instead. OpenCode picks instruction-file
changes up before your next prompt — no restart needed.

### Plugin options

The plugin accepts optional configuration in `opencode.json`:

| Option | Default | Effect |
|---|---|---|
| `splash` | `true` | Show the boot splash once per TUI process (`/yoha` still replays it when `false`) |
| `sounds` | `true` | Enable the `♪ Sounds` jukebox tab and `/sounds` command |
| `musicDir` | `""` | Default music folder if none has been saved in the jukebox UI yet |
| `sprites` | `"color"` | Footer pixel-art diorama palette: `"color"`, `"mono"`, or `"off"` / `false` |

```jsonc
// ~/.config/opencode/opencode.json
// (relative paths resolve from the config file's directory)
{
  "plugins": [
    {
      "package": "./plugins/nier-extras",
      "options": {
        "splash": false,
        "musicDir": "~/Music/NieR-OST"
      }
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

```bash
# macOS / Linux
./scripts/apply-effort-presets.sh --dry-run   # preview the merged config
./scripts/apply-effort-presets.sh             # merge into ~/.config/opencode/opencode.json
```

```powershell
# Windows
.\scripts\apply-effort-presets.ps1 -DryRun    # preview the merged config
.\scripts\apply-effort-presets.ps1            # merge into ~/.config/opencode/opencode.json
```

The script merges the `variants` array into your model entry (backing up to `opencode.json.bak`);
with `--set-default` / `-SetDefault` it also points the default `model` at `#berserk`. Use
`--provider` / `--model` (`-Provider` / `-Model` on Windows) for other setups — the same
name→effort mapping works on any provider.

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
Fully quit and reopen your terminal (`Cmd+Q` on macOS, or close every Windows Terminal
window on Windows). On macOS you can also verify `YoRHa Mono` in **Font Book**; on Windows,
if it's still missing after restarting the terminal, sign out and back in (Windows caches
the font list per session).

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
│       │   └── tui.tsx         # TUI part: splash, Bunker emblem, HP bar, footer sprites, Sounds jukebox, /yoha
│       └── assets/
│           ├── ship-light.png
│           ├── ship-dark.png
│           └── sounds/            # NieR key-sound slices (WAV) for the attention system
├── fonts/
│   └── YoRHaMono-660.ttf       # YoRHa Mono
├── docs/
│   ├── effort-presets.json     # YoRHa effort preset fragment (variants array)
│   ├── screenshots/            # live TUI captures: splash.gif, sprites.gif, jukebox.png, light|dark comparisons, stills
│   └── signoff-AGENTS.md       # bundled sign-off instruction for scripts/install-signoff.{sh,ps1}
├── scripts/
│   ├── apply-effort-presets.ps1 # merge the effort presets into opencode.json (Windows)
│   ├── apply-effort-presets.sh  # merge the effort presets into opencode.json (macOS / Linux)
│   ├── install-signoff.ps1      # install the -|- Glory To Mankind -|- sign-off globally (Windows)
│   └── install-signoff.sh       # install the -|- Glory To Mankind -|- sign-off globally (macOS / Linux)
├── .gitattributes              # keeps *.sh LF on checkout across platforms
├── install.ps1                 # one-command installer (Windows)
├── install.sh                  # one-command installer (macOS / Linux)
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