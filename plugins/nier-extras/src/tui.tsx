import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { Portal, useTerminalDimensions } from "@opentui/solid"
import { Plugin } from "@opencode/plugin/tui"
import { setupAudio } from "@opentui/core"
import { closeSync, createReadStream, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { basename, extname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

// Colors pixel-sampled from the in-game LOADING screen (nieRAutomata-loading.jpg):
//   field  #110c09..#1c1914   boot log  #f7f2de   header #f8f7f5
//   roundel #a8a596           watermark #312e27 / #2e2b26
// Share Tech Mono (WT default) is ASCII-only, so all art below is pure ASCII.
const INK = "#16120e"
const CREAM = "#f7f2de"
const WHITE = "#f8f7f5"
const GRAY = "#a8a596"
const MARK = "#312e27"
const COLS = 84
const BAR = 24

const BOOT = [
  "Commencing System Check",
  "Memory Unit: Green",
  "Initializing Tactics Log",
  "Verifying Bunker Access Codes",
  "Loading Geographic Data",
  "Syncing Tower Uplink",
  "Vitals: Green",
  "Remaining MP: 100%",
  "Black Box Temperature: Normal",
  "Black Box Internal Pressure: Normal",
  "Activating IFF",
  "Activating FCS",
  "Initializing Pod Connection",
  "Pod 042: Program Verified",
  "Launching DBU Setup",
  "Activating Inertia Control System",
  "Activating Environmental Sensors",
  "Cargo Bay: Sealed",
  "Detecting Machine Life Forms: None",
  "Equipment Authentication: Complete",
  "Equipment Status: Green",
  "Amnesia Protocol: Standby",
  "All Systems Green",
  "Combat Preparations Complete",
]

// YoRHa Orbital Base ("The Bunker") schematic — outer solar wing, segmented
// orbital ring, central citadel tower, horizontal docking arm, and floating
// pods. Every row is 17 cells wide; all glyphs verified in YoRHaMono-660.ttf.
const BUNKER = [
  "  ╭─── ╭══╤══╮ ∘ ",
  " ╱    ╱ ╭─┴─╮ ╲  ",
  "═══╤══┤ │▐█▌│ ├─═",
  "  ∘·  ╲ ╰─┬─╯ ╱  ",
  "       ╰══╧══╯   ",
]

// Bunker artwork tone-mapped to per-mode RGBA (luminance -> alpha, tinted
// ink/cream). Transparent pixels let the terminal's own page background show
// through, so the backdrop can never clash with a brightness-adjusted fill.
// The plugin ships beside its assets; resolve against this module's URL.
// NOTE: relative to this file (src/), so assets sit one directory up — the
// installer places assets/ beside src/, never inside it.
const SHIP = {
  light: new URL("../assets/ship-light.png", import.meta.url),
  dark: new URL("../assets/ship-dark.png", import.meta.url),
}

// Custom attention sounds. The six built-in events are remapped through
// cli.json attention.sounds instead (see README → Sounds); these two have no
// schema slot, so the plugin plays them itself. Slices re-cut from the
// Mechvibes "NieR Automata" keyboard pack (g3nsvrv), faded and normalized to
// -1 dBFS at asset-prep time; shipped as-is.
const SOUNDS = {
  bootDone: new URL("../assets/sounds/mechvibes_f1.wav", import.meta.url),
  yoha: new URL("../assets/sounds/mechvibes_lockkeys.wav", import.meta.url),
  menuMove: new URL("../assets/sounds/mechvibes_arrows.wav", import.meta.url),
  menuSelect: new URL("../assets/sounds/mechvibes_enter.wav", import.meta.url),
  menuClose: new URL("../assets/sounds/mechvibes_escape.wav", import.meta.url),
}

const MARK_ART = [
  " __   __    ____  _   _       ",
  " \\ \\ / /__ |  _ \\| | | | __ _ ",
  "  \\ V / _ \\| |_) | |_| |/ _` |",
  "   | | (_) |  _ <|  _  | (_| |",
  "   |_|\\___/|_| \\_\\_| |_|\\__,_|",
]
const MARK_SUB = "For the Glory of Mankind"

const TICK = 60
const REVEAL_START = 5
const REVEAL_EVERY = 2
const REVEAL_END = REVEAL_START + BOOT.length * REVEAL_EVERY
const MARK_START = 34 // wordmark starts surfacing from the field while the log is still streaming
const MARK_FADE = 14
const PULSE_PERIOD = 28 // wordmark "breathing" brightness cycle, in frames
const PULSE_HI = "#8d8570"
const HOLD = 26 // pulsating-logo hold after the last boot line
const FADE_START = REVEAL_END + HOLD
const FADE_STEPS = 10
const END = FADE_START + FADE_STEPS + 10

// Dark code panels: the theme's dark-mode syntax literals (base.syntax) lifted
// onto a dark gray.800 field, so fenced code reads like an embedded game screen
// in both light and dark mode. Red stays the sole chromatic accent (keywords).
const PANEL_BG = "#1d1b14"
const PANEL_FG = "#e9e2cb"
const DARK_SYNTAX: Record<string, Record<string, unknown>> = {
  default: { fg: PANEL_FG },
  comment: { fg: "#8d8570", italic: true },
  string: { fg: "#cfc7ae" },
  symbol: { fg: "#cfc7ae" },
  character: { fg: "#cfc7ae" },
  number: { fg: "#b6ae94" },
  boolean: { fg: "#b6ae94" },
  constant: { fg: "#b6ae94" },
  float: { fg: "#b6ae94" },
  keyword: { fg: "#d3653c", italic: true },
  function: { fg: "#a89f85" },
  constructor: { fg: "#a89f85" },
  variable: { fg: "#8d8570" },
  property: { fg: "#8d8570" },
  parameter: { fg: "#8d8570" },
  field: { fg: "#8d8570" },
  type: { fg: "#bcb49a" },
  module: { fg: "#bcb49a" },
  class: { fg: "#bcb49a" },
  namespace: { fg: "#bcb49a" },
  operator: { fg: "#8d8570" },
  punctuation: { fg: "#767059" },
  tag: { fg: "#d3653c" },
  attribute: { fg: "#b6ae94" },
  annotation: { fg: "#b6ae94" },
  "markup.heading": { fg: "#cbc4ae", bg: "#3b372b", bold: true },
  "markup.bold": { fg: "#d3653c", bold: true },
  "markup.strong": { fg: "#d3653c", bold: true },
  "markup.italic": { fg: "#b6ae94", italic: true },
  "markup.raw": { fg: "#cfc7ae" },
  "markup.link": { fg: "#a89f85", underline: true },
  label: { fg: "#8d8570", underline: true },
  "diff.plus": { fg: "#b6ae94", bg: "#26231b" },
  "diff.minus": { fg: "#d69a7d", bg: "#301d14" },
  "diff.delta": { fg: "#8d8570" },
  error: { fg: "#d3653c", bold: true },
  warning: { fg: "#b6ae94", bold: true },
  info: { fg: "#9f997f" },
}

// Heading band: light text on a dark bar, the SETTINGS selected-row style,
// painted over agent-produced markdown headings on the beige page.
const HEAD_BAND = { fg: "#cbc4ae", bg: "#3b372b", bold: true }

// Inline code carries no style of its own. The engine merges the scope stack
// outer-to-inner per property and lets undefined values show through, so
// clearing the code scopes does two things at once: inside a heading band the
// band's own colors pass straight onto code spans, so file paths in headings
// read exactly like the heading text (the old theme code color, #474234, sank
// into the band and made them nearly invisible); in body text code spans fall
// back to the plain default color — no chips, no highlighting, the text is
// meant to be read as-is.
const CODE_PLAIN_SCOPES = ["markup.raw", "markup.raw.inline"]

// Emphasis carries no color of its own either. The theme's emphasis fg sinks
// into a heading band -- about 1.3:1 on the light olive bar, about 1.5:1 on
// the dark one (the dim "NieR: Automata" span inside "Brief: ...") -- so the
// emphasis scopes are cleared the same way: only italic survives, and fg/bg/bold
// pass through from whatever wraps the span (band colors inside bands, plain
// default in body text). The theme keeps its emphasis entries standalone.
const EMPHASIS_PLAIN = { italic: true }


// Canonical filetypes = values of opentui's extensionToFiletype map; fence
// languages are normalized through infoStringToFiletype before lookup.
const FILETYPES = [
  "astro", "bash", "c", "clojure", "cpp", "csharp", "css", "dart", "diff",
  "dockerfile", "elixir", "elm", "erlang", "fsharp", "go", "groovy",
  "handlebars", "haskell", "html", "ini", "java", "javascript",
  "javascriptreact", "json", "julia", "kotlin", "latex", "less", "lua",
  "make", "markdown", "ocaml", "perl", "php", "powershell", "python", "r",
  "ruby", "rust", "sass", "scala", "scss", "sql", "svelte", "swift", "toml",
  "typescript", "typescriptreact", "vim", "vue", "xml", "xsl", "yaml", "zig",
]

function mix(a: string, b: string, k: number): string {
  const out = [1, 3, 5].map((i, n) => {
    const va = parseInt(a.slice(i, i + 2), 16)
    const vb = parseInt(b.slice(i, i + 2), 16)
    return Math.round(va + (vb - va) * k)
  })
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("")
}

function right(line: string): string {
  return " ".repeat(Math.max(0, COLS - line.length)) + line
}

function center(line: string): string {
  return " ".repeat(Math.max(0, Math.floor((COLS - line.length) / 2))) + line
}

function Splash(props: { onClose: () => void }) {
  const dims = useTerminalDimensions()
  const [frame, setFrame] = createSignal(0)
  const timer = setInterval(() => {
    const next = frame() + 1
    setFrame(next)
    if (next >= END) props.onClose()
  }, TICK)
  onCleanup(() => clearInterval(timer))

  // Solid only tracks signal reads made inside JSX-bound memos/effects. A plain
  // body-level `frame()` read runs once and freezes the splash at frame 0, so
  // every frame-dependent value lives in this memo and is read from the JSX.
  const view = createMemo(() => {
    const f = frame()
    const shown = Math.max(0, Math.min(BOOT.length, Math.floor((f - REVEAL_START) / REVEAL_EVERY)))
    const fade = Math.max(0, Math.min(1, (f - FADE_START) / FADE_STEPS))
    // The wordmark surfaces from the background mid-log, then breathes between
    // the sampled watermark ink and a lighter beige — a contrast/brightness
    // pulse phased (0.5 - 0.5cos) to ramp up from dark instead of popping.
    // The final fade pulls everything back into the field.
    const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * (f - MARK_START)) / PULSE_PERIOD)
    const pulse = mix(MARK, PULSE_HI, k)
    const emerge = Math.max(0, Math.min(1, (f - MARK_START) / MARK_FADE))
    return {
      shown,
      blink: f % 14 < 7,
      markFg:
        fade <= 0
          ? emerge <= 0
            ? INK
            : mix(INK, pulse, emerge)
          : mix(pulse, INK, fade),
      filled: Math.round((shown / BOOT.length) * BAR),
      pct: String(Math.round((shown / BOOT.length) * 100)).padStart(3, " "),
    }
  })

  // Full-screen opaque field: the host dialog's backdrop is only ~59% black
  // (hardcoded RGBA(0,0,0,150)), which leaves the chat readable behind the
  // boot log. This overlay covers the whole terminal instead; unmounting at
  // END pops the chat back up. Click anywhere to skip, like the old backdrop.
  return (
    <box
      position="absolute"
      top={0}
      left={0}
      width="100%"
      height="100%"
      zIndex={1000}
      backgroundColor={INK}
      justifyContent="center"
      alignItems="center"
      onMouseUp={props.onClose}
    >
      {/* The ship watermark <image> is retired: ship-light/dark.png are thin
          line art on a transparent background (stroke alpha ~81/255), and every
          terminal raster path renders that as faint speckle — sixel drops
          alpha < 128 outright, blocks/quadrant sampling shreds the 1px strokes
          into scattered dashes, and only the kitty protocol would show the art
          as intended (capability replies also arrive late, mid-animation).
          The plain INK field is the proven look; the PNGs stay in assets/. */}
      <box flexDirection="column" padding={1} maxWidth={dims().width}>
        <text>
          <span style={{ fg: WHITE }}>LOADING</span>
          <span style={{ fg: CREAM }}> - BOOTING SYSTEM..</span>
          <span style={{ fg: GRAY }}>{" ".repeat(COLS - 26 - BUNKER[0].length) + BUNKER[0]}</span>
        </text>
        <text fg={GRAY}>{right(BUNKER[1])}</text>
        <text>
          <span style={{ fg: GRAY }}>{"  POD 042 // BUNKER 13 // TOWER UPLINK: "}</span>
          <span style={{ fg: CREAM }}>[SYNCED]</span>
          <span style={{ fg: GRAY }}>{" ".repeat(COLS - 48 - BUNKER[2].length) + BUNKER[2]}</span>
        </text>
        <text>
          <span style={{ fg: GRAY }}>{"  ["}</span>
          <span style={{ fg: CREAM }}>{"#".repeat(view().filled)}</span>
          <span style={{ fg: INK }}>{"-".repeat(BAR - view().filled)}</span>
          <span style={{ fg: GRAY }}>{"]"}</span>
          <span style={{ fg: CREAM }}>{" " + view().pct + "%"}</span>
          <span style={{ fg: GRAY }}>{" ".repeat(COLS - 33 - BUNKER[3].length) + BUNKER[3]}</span>
        </text>
        <text fg={GRAY}>{right(BUNKER[4])}</text>
        <text>{" "}</text>
        {BOOT.map((line, i) => (
          <text fg={i < view().shown ? CREAM : INK}>
            {i < view().shown ? line + (i === view().shown - 1 && view().blink ? " _" : "") : " "}
          </text>
        ))}
        <text>{" "}</text>
        <text fg={view().markFg}>{center(MARK_ART[0])}</text>
        <text fg={view().markFg}>{center(MARK_ART[1])}</text>
        <text fg={view().markFg}>{center(MARK_ART[2])}</text>
        <text fg={view().markFg}>{center(MARK_ART[3])}</text>
        <text fg={view().markFg}>{center(MARK_ART[4])}</text>
        <text fg={view().markFg}>{center(MARK_SUB)}</text>
      </box>
    </box>
  )
}

// ---------------------------------------------------------------------------
// Animated 3-row (28x3 cells = 56x6 Quadrant sub-pixels) pixel-art diorama
// centered between the left status and right HP bar. Uses Unicode Quadrant
// blocks (▘▝▖▗▀▄▌▐▚▞▛▜▙▟█) for 2x horizontal sharpness plus crisp vector glyphs
// (╱ ╲ ─ │ ╮ ┃ ╯ ✦ ◈ !) for razor-thin katana blades, Pod antenna, and sparks.
// ---------------------------------------------------------------------------

type SpriteStyle = "color" | "mono" | "off"
type SpriteState = "idle" | "thinking" | "tools" | "subagents" | "alert" | "victory" | "error"

const STAGE_COLS = 28
const STAGE_ROWS = 3
const SUB_W = STAGE_COLS * 2 // 56 sub-pixels wide
const SUB_H = STAGE_ROWS * 2 // 6 sub-pixels tall

// Quadrant lookup by 4-bit mask: bit0=TL, bit1=TR, bit2=BL, bit3=BR
const QUAD_CHARS = [
  " ", "▘", "▝", "▀",
  "▖", "▌", "▞", "▛",
  "▗", "▚", "▐", "▜",
  "▄", "▙", "▟", "█",
]

const SPRITE_PALETTES: Record<"mono" | "color", Record<"light" | "dark", Record<string, string>>> = {
  mono: {
    light: {
      H: "#f7f3e6",
      h: "#9e977f",
      S: "#e8dfc7",
      B: "#1f1c16",
      b: "#474234",
      W: "#faf8f0",
      K: "#f7f4e8",
      k: "#b04e28",
      R: "#b04e28",
      P: "#867f68",
      p: "#3b372b",
      E: "#b04e28",
      M: "#8f8770",
      m: "#4a4536",
      Y: "#b04e28",
    },
    dark: {
      H: "#f5f1e2",
      h: "#a89f85",
      S: "#ddd4ba",
      B: "#2f2b22",
      b: "#5d5644",
      W: "#faf7ec",
      K: "#f7f4e8",
      k: "#d3653c",
      R: "#d3653c",
      P: "#a89f85",
      p: "#5d5644",
      E: "#d3653c",
      M: "#948c74",
      m: "#4d4738",
      Y: "#d3653c",
    },
  },
  color: {
    light: {
      H: "#faf8f2",
      h: "#8f90a0",
      S: "#f2d2b4",
      B: "#19171e",
      b: "#3d3948",
      W: "#ffffff",
      K: "#e2eef8",
      k: "#429ec8",
      R: "#c84026",
      P: "#8f856b",
      p: "#3b372b",
      E: "#229672",
      M: "#b37940",
      m: "#664322",
      Y: "#df7f16",
    },
    dark: {
      H: "#f5f3ee",
      h: "#9ea2b8",
      S: "#edcba8",
      B: "#2b2836",
      b: "#504b63",
      W: "#ffffff",
      K: "#dceeff",
      k: "#6ad4f5",
      R: "#e05538",
      P: "#bfb290",
      p: "#68604f",
      E: "#55e3b0",
      M: "#c98e52",
      m: "#785028",
      Y: "#ffaa33",
    },
  },
}

// 2x2 Quadrant sub-pixel stamps (every character is compact, crisp & recognizable)
const STAMP_POD = [
  "PPPP",
  "PPPE",
  "PPPP",
  "p..p",
]

const STAMP_2B_STAND = [
  "..HHHH..",
  ".HBBBBH.",
  ".hSWWSh.",
  ".bBBBBb.",
  "bBBBBBBb",
  "..B..B..",
]

const STAMP_2B_LUNGE = [
  "..HHHH..",
  ".HBBBBH.",
  ".hSWWSh.",
  ".bBBBBb.",
  "bBBBBBBb",
  ".B....B.",
]

const STAMP_9S = [
  ".hHHh.",
  "HBBBBH",
  ".SWWS.",
  ".bBBb.",
  ".bBBb.",
  ".B..B.",
]

const STAMP_STUBBY_A = [
  ".mMMm.",
  "MYMMYM",
  ".MMMM.",
  "m.MM.m",
  ".m..m.",
]

const STAMP_STUBBY_B = [
  ".mMMm.",
  "MYMMYM",
  ".MMMM.",
  "m.MM.m",
  "m....m",
]

type CellOverlay = Map<string, [string, string]>

function makeCanvas(): string[][] {
  return Array.from({ length: SUB_H }, () => Array<string>(SUB_W).fill("."))
}

function blit(grid: string[][], stamp: string[], x0: number, y0: number) {
  for (let r = 0; r < stamp.length; r++) {
    const row = stamp[r]
    const y = y0 + r
    if (y < 0 || y >= SUB_H) continue
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]
      if (ch === ".") continue
      const x = x0 + c
      if (x >= 0 && x < SUB_W) grid[y][x] = ch
    }
  }
}

function putOv(ov: CellOverlay, row: number, col: number, ch: string, colorKey: string) {
  if (row < 0 || row >= STAGE_ROWS || col < 0 || col >= STAGE_COLS) return
  ov.set(`${row},${col}`, [ch, colorKey])
}

function renderScene(state: SpriteState, tick: number): { grid: string[][]; ov: CellOverlay } {
  const g = makeCanvas()
  const ov: CellOverlay = new Map()

  if (state === "idle") {
    const podBob = tick % 6 < 3 ? 1 : 2
    blit(g, STAMP_POD, 16, podBob)
    if (podBob === 1) putOv(ov, 0, 8, "╷", "p")
    else putOv(ov, 0, 8, "│", "p")
    // Virtuous Contract katana angled sleekly behind 2B's back
    putOv(ov, 0, 12, tick % 12 === 10 ? "✦" : "╲", tick % 12 === 10 ? "W" : "K")
    putOv(ov, 1, 13, "╲", "K")
    putOv(ov, 1, 14, "·", "R")
    blit(g, STAMP_2B_STAND, 28, 0)
    return { grid: g, ov }
  }

  if (state === "thinking") {
    const podBob = tick % 4 < 2 ? 1 : 2
    blit(g, STAMP_POD, 14, podBob)
    putOv(ov, 0, 7, podBob === 1 ? "╷" : "│", "p")
    // Animated extending optical scan beam from Pod 042
    const phase = tick % 6
    const steps = phase < 4 ? phase + 1 : 6 - phase
    if (steps >= 1) putOv(ov, 1, 9, "╲", "E")
    if (steps >= 2) putOv(ov, 1, 10, "─", "E")
    if (steps >= 3) putOv(ov, 2, 11, "╲", "E")
    if (steps >= 4) putOv(ov, 2, 12, "·", "W")
    blit(g, STAMP_2B_LUNGE, 28, 0)
    // Katana drawn ready on right
    putOv(ov, 2, 18, "·", "R")
    putOv(ov, 1, 19, "╱", "K")
    putOv(ov, 0, 20, tick % 4 === 2 ? "✦" : "╱", tick % 4 === 2 ? "W" : "K")
    return { grid: g, ov }
  }

  if (state === "tools") {
    const f = tick % 8
    const podBob = f % 4 < 2 ? 1 : 2
    blit(g, STAMP_POD, 4, podBob)
    putOv(ov, 0, 2, podBob === 1 ? "╷" : "│", "p")

    if (f < 2) {
      // Wind-up + Stubby waddling in
      blit(g, STAMP_2B_STAND, 20, 0)
      putOv(ov, 0, 8, "╲", "K")
      putOv(ov, 1, 9, "╲", "K")
      putOv(ov, 1, 10, "·", "R")
      blit(g, f === 0 ? STAMP_STUBBY_A : STAMP_STUBBY_B, f === 0 ? 44 : 42, 1)
    } else if (f < 4) {
      // Dash lunge + Virtuous Contract crescent slash!
      const b2x = f === 2 ? 20 : 22
      const c0 = b2x / 2 + 4
      blit(g, STAMP_2B_LUNGE, b2x, 0)
      putOv(ov, 1, c0, "─", "K")
      putOv(ov, 1, c0 + 1, "═", "K")
      putOv(ov, 1, c0 + 2, "═", "W")
      putOv(ov, 0, c0 + 3, "╮", "k")
      putOv(ov, 1, c0 + 4, "┃", "k")
      putOv(ov, 2, c0 + 3, "╯", "k")
      if (f === 3) {
        putOv(ov, 0, c0 + 5, "✦", "Y")
        putOv(ov, 1, c0 + 5, "*", "W")
      }
      blit(g, STAMP_STUBBY_A, 44, 1)
    } else if (f < 6) {
      // Impact sparks + Pod 042 horizontal laser + Stubby knockback!
      const beamEnd = f === 4 ? 8 : 9
      for (let bx = 4; bx < beamEnd; bx++) putOv(ov, 1, bx, "━", "E")
      putOv(ov, 1, beamEnd, "▸", "W")
      blit(g, STAMP_2B_LUNGE, 22, 0)
      putOv(ov, 1, 15, "─", "K")
      putOv(ov, 1, 16, "─", "K")
      putOv(ov, 1, 17, "═", "W")
      if (f === 4) {
        putOv(ov, 0, 19, "✦", "Y")
        putOv(ov, 1, 19, "*", "W")
        putOv(ov, 2, 19, "·", "R")
        putOv(ov, 0, 20, "·", "W")
      } else {
        putOv(ov, 0, 20, "✦", "W")
        putOv(ov, 1, 20, "·", "Y")
        putOv(ov, 2, 19, "✦", "R")
      }
      blit(g, STAMP_STUBBY_B, 46, 1)
    } else {
      // Recover stance + Stubby approaching
      blit(g, STAMP_2B_STAND, 20, 0)
      putOv(ov, 2, 14, "·", "R")
      putOv(ov, 1, 15, "╱", "K")
      putOv(ov, 0, 16, "╱", "K")
      blit(g, f === 6 ? STAMP_STUBBY_B : STAMP_STUBBY_A, 44, 1)
    }
    return { grid: g, ov }
  }

  if (state === "subagents") {
    const podBob = tick % 4 < 2 ? 1 : 2
    blit(g, STAMP_POD, 4, podBob)
    putOv(ov, 0, 2, podBob === 1 ? "╷" : "│", "p")
    blit(g, STAMP_2B_STAND, 12, 0)
    putOv(ov, 1, 10, "╱", "K")
    putOv(ov, 0, 11, "╱", "K")
    blit(g, STAMP_9S, 32, 0)
    // Pulsing 9S hacking diamond
    if (tick % 2 === 0) {
      putOv(ov, 1, 20, "‹", "E")
      putOv(ov, 1, 21, "◈", "W")
      putOv(ov, 1, 22, "›", "E")
      putOv(ov, 0, 21, "·", "E")
      putOv(ov, 2, 21, "·", "E")
    } else {
      putOv(ov, 1, 20, "«", "E")
      putOv(ov, 1, 21, "◇", "E")
      putOv(ov, 1, 22, "»", "E")
      putOv(ov, 0, 21, "✦", "W")
      putOv(ov, 2, 21, "·", "W")
    }
    return { grid: g, ov }
  }

  if (state === "alert") {
    const blink = tick % 4 !== 3
    blit(g, STAMP_POD, 16, 2)
    if (blink) putOv(ov, 0, 8, "!", tick % 4 === 1 ? "W" : "R")
    blit(g, STAMP_2B_STAND, 28, 0)
    // Upright defensive katana guard
    putOv(ov, 0, 19, "│", blink ? "W" : "K")
    putOv(ov, 1, 19, "│", "K")
    putOv(ov, 2, 19, "┴", "R")
    return { grid: g, ov }
  }

  if (state === "victory") {
    const podBob = tick % 2 === 0 ? 1 : 2
    blit(g, STAMP_POD, 14, podBob)
    putOv(ov, 0, 7, podBob === 1 ? "╷" : "│", "p")
    blit(g, STAMP_2B_STAND, 30, 0)
    const glint = tick % 3
    putOv(ov, 0, 12, glint === 0 ? "✦" : glint === 1 ? "+" : "·", "W")
    putOv(ov, 1, 13, "╲", "K")
    putOv(ov, 2, 14, "·", "R")
    return { grid: g, ov }
  }

  // "error" — red Logic-Virus static glitch
  const jitter = tick % 2 === 0 ? 0 : 2
  blit(g, STAMP_POD, 14 + jitter, 1)
  putOv(ov, 0, 7 + (jitter >> 1), "!", "R")
  blit(g, STAMP_2B_STAND, 28 - jitter, 0)
  putOv(ov, 0, 12 + (tick % 3), "░", "R")
  putOv(ov, 1, 11 + ((tick + 1) % 2), "▓", "R")
  putOv(ov, 1, 18 + (tick % 2), "░", "R")
  putOv(ov, 2, 12 + (tick % 2), "·", "W")
  return { grid: g, ov }
}

interface SpriteRun {
  text: string
  fg?: string
  bg?: string
}

function encodeQuadrantRows(
  grid: string[][],
  ov: CellOverlay,
  pal: Record<string, string>,
): SpriteRun[][] {
  const rows: SpriteRun[][] = []
  for (let r = 0; r < STAGE_ROWS; r++) {
    const runs: SpriteRun[] = []
    for (let c = 0; c < STAGE_COLS; c++) {
      let ch = " "
      let fg: string | undefined
      let bg: string | undefined
      const ovEntry = ov.get(`${r},${c}`)
      if (ovEntry) {
        ch = ovEntry[0]
        fg = pal[ovEntry[1]]
      } else {
        const pts = [
          grid[r * 2][c * 2],
          grid[r * 2][c * 2 + 1],
          grid[r * 2 + 1][c * 2],
          grid[r * 2 + 1][c * 2 + 1],
        ]
        const counts = new Map<string, number>()
        let hasTrans = false
        for (const p of pts) {
          if (p === ".") hasTrans = true
          else counts.set(p, (counts.get(p) ?? 0) + 1)
        }
        if (counts.size > 0) {
          const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
          if (hasTrans) {
            const fgKey = sorted[0][0]
            let mask = 0
            for (let i = 0; i < 4; i++) {
              if (pts[i] !== ".") mask |= 1 << i
            }
            ch = QUAD_CHARS[mask]
            fg = pal[fgKey]
          } else if (sorted.length === 1) {
            ch = "█"
            fg = pal[sorted[0][0]]
          } else {
            const bgKey = sorted[0][0]
            const fgKey = sorted[1][0]
            let mask = 0
            for (let i = 0; i < 4; i++) {
              if (pts[i] !== bgKey) mask |= 1 << i
            }
            ch = QUAD_CHARS[mask]
            fg = pal[fgKey]
            bg = pal[bgKey]
          }
        }
      }
      const prev = runs[runs.length - 1]
      if (prev && prev.fg === fg && prev.bg === bg) prev.text += ch
      else runs.push({ text: ch, fg, bg })
    }
    rows.push(runs)
  }
  return rows
}

function NierSpriteStage(props: {
  context: Plugin.Context
  state: () => SpriteState
  style: () => "color" | "mono"
  onToggleStyle: () => void
}) {
  const [tick, setTick] = createSignal(0)

  createEffect(() => {
    const st = props.state()
    const interval =
      st === "idle" ? 480 : st === "tools" ? 170 : st === "error" ? 160 : st === "alert" ? 260 : 210
    setTick(0)
    const timer = setInterval(() => setTick((n) => n + 1), interval)
    onCleanup(() => clearInterval(timer))
  })

  const renderedRows = createMemo(() => {
    const mode = props.context.themeMode === "dark" ? "dark" : "light"
    const pal = SPRITE_PALETTES[props.style()][mode]
    const { grid, ov } = renderScene(props.state(), tick())
    return encodeQuadrantRows(grid, ov, pal)
  })

  return (
    <box
      flexDirection="column"
      flexShrink={0}
      width={STAGE_COLS}
      height={STAGE_ROWS}
      onMouseUp={(e: any) => {
        if (typeof e?.stopPropagation === "function") e.stopPropagation()
        const sel = (props.context.renderer as any)?.getSelection?.()?.getSelectedText?.()
        if (sel) return
        props.onToggleStyle()
      }}
    >
      <For each={renderedRows()}>
        {(runs) => (
          <text wrapMode="none" selectable={false}>
            <For each={runs}>
              {(run) =>
                run.fg || run.bg ? (
                  <span style={{ ...(run.fg ? { fg: run.fg } : {}), ...(run.bg ? { bg: run.bg } : {}) }}>
                    {run.text}
                  </span>
                ) : (
                  run.text
                )
              }
            </For>
          </text>
        )}
      </For>
    </box>
  )
}

// ---------------------------------------------------------------------------
// Prompt footer takeover: replace "prompt.footer" so the token counter's slot
// is ours. The host's footer row is a space-between box and the slot boundary
// flattens (PluginBoundary renders a fragment), so this claim's boxes become
// the row's children directly: location/interrupt on the left, the YoRHa HP
// bar and status on the right. The bar reverses the token math — fill =
// REMAINING context — drawn as a single continuous line (`━` over `─`) in the
// active theme's own ink. Red below the low-HP threshold, like the real HUD.
// ---------------------------------------------------------------------------

const HP_CELLS = 16
const LOW_HP = 25
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

// Data helpers ported from the built-in footer (util/session.ts, composer/tabs.ts,
// client usage) so the bar reads exactly the numbers "28.6K (22%)" used to show.

function lastAssistantWithUsage(messages: any[], boundary?: string) {
  const boundaryIndex = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  if (boundary && boundaryIndex === -1) return undefined
  const end = boundaryIndex === -1 ? messages.length : boundaryIndex
  const compactionIndex = messages.findLastIndex(
    (message: any, index: number) =>
      message.type === "compaction" && message.status === "completed" && index < end,
  )
  return messages.findLast(
    (message: any, index: number) =>
      message.type === "assistant" &&
      message.tokens !== undefined &&
      index > compactionIndex &&
      index < end,
  )
}

function contextUsage(messages: any[], models: any[] | undefined, boundary?: string) {
  const last = lastAssistantWithUsage(messages, boundary)
  if (!last) return undefined
  const t = last.tokens
  const tokens = t.input + t.output + t.reasoning + t.cache.read + t.cache.write
  if (tokens <= 0) return undefined
  const model = models?.find((m: any) => m.providerID === last.model.providerID && m.id === last.model.id)
  const limit = model?.limit?.context
  return { tokens, limit, percent: limit ? Math.round((tokens / limit) * 100) : undefined }
}

function ownedJobs(jobs: any[], sessionID: string, parentID: (id: string) => string | undefined) {
  return jobs.filter((job: any) => {
    const seen = new Set<string>()
    let current: string | undefined = job.kind === "subagent" ? job.childSessionID : job.sessionID
    while (current && !seen.has(current)) {
      if (current === sessionID) return true
      seen.add(current)
      current =
        parentID(current) ??
        (job.kind === "subagent" && current === job.childSessionID ? job.sessionID : undefined)
    }
    return false
  })
}

function busyCounts(data: any, sessionID: string, location: any) {
  const jobs = data.job.list(sessionID)
  return {
    scripts: jobs.filter((job: any) => job.kind === "codemode" && job.sessionID === sessionID).length,
    subagents: data.session
      .family(sessionID)
      .filter(
        (id: string) =>
          id !== sessionID &&
          (data.session.status(id) === "running" ||
            ownedJobs(jobs, id, (childID: string) => data.session.get(childID)?.parentID).length > 0),
      ).length,
    shells: data.shell.list(location).filter((shell: any) => shell.metadata.sessionID === sessionID).length,
  }
}

function busyTab(input: { scripts: number; subagents: number; shells: number }) {
  if (input.subagents) return "subagents"
  if (input.scripts) return "scripts"
  if (input.shells) return "shell"
  return "subagents"
}

function countLabel(count: number, noun: string) {
  return count ? `${count} ${noun}${count === 1 ? "" : "s"}` : undefined
}

function NierFooter(props: {
  context: Plugin.Context
  input: { readonly sessionID?: string; readonly mode: string; readonly showDetails: boolean }
  spriteStyle: () => SpriteStyle
  onToggleSpriteStyle: () => void
  sessionFlash: () => { sessionID?: string; kind: "victory" | "error"; until: number } | undefined
  toolPulse: () => { sessionID?: string; until: number } | undefined
  demoState: () => SpriteState | undefined
}) {
  const context = props.context
  const theme = context.theme
  const dims = useTerminalDimensions()
  const sessionID = () => props.input.sessionID
  const mode = () => props.input.mode
  const showDetails = () => props.input.showDetails
  const shortcut = (id: string) => context.keymap.shortcuts(id)[0]

  const running = createMemo(() => {
    const id = sessionID()
    return Boolean(id) && context.data.session.status(id as string) === "running"
  })

  const availWidth = createMemo(() => dims().width - (context.ui.tabs.enabled() ? 28 : 4))
  const showStage = createMemo(
    () => props.spriteStyle() !== "off" && Boolean(sessionID()) && availWidth() >= 68,
  )

  const hasActiveTool = createMemo(() => {
    const id = sessionID()
    if (!id || !running()) return false
    const msgs = context.data.session.message.list(id as string) as any[]
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]
      if (m?.type !== "assistant") continue
      const parts = Array.isArray(m.content) ? m.content : []
      return parts.some(
        (p: any) =>
          p?.type === "tool" &&
          (p.state?.status === "running" ||
            p.state?.status === "streaming" ||
            (p.state?.status !== "completed" && p.state?.status !== "failed" && p.time?.completed === undefined)),
      )
    }
    return false
  })

  const hasPendingAlert = createMemo(() => {
    const id = sessionID()
    if (!id) return false
    const perms = context.data.session.permission.list(id as string) ?? []
    if (perms.length > 0) return true
    const session = context.data.session.get(id as string)
    const loc = session?.location ?? context.location ?? context.data.location.default()
    if (loc) {
      const forms = (context.data.session.form.list(id as string, loc) ?? []) as any[]
      if (forms.some((f: any) => f && f.status !== "replied" && f.status !== "cancelled")) return true
    }
    return false
  })

  // Left cell: the host's location label (home abbreviated, branch appended),
  // or the interrupt spinner while the session runs.
  const locationLabel = createMemo(() => {
    if (running()) return undefined
    const id = sessionID()
    let location: any
    if (id) {
      const session = context.data.session.get(id as string)
      if (!session) return undefined
      location = session.location
    } else {
      location = context.data.location.default()
    }
    if (!location) return undefined
    const directory = context.ui.format.path(location.directory)
    const branch = context.data.location.vcs.info(location)?.branch?.current
    return branch ? `${directory}:${branch}` : directory
  })

  // The token math behind the bar — the same numbers the counter used to show.
  const usage = createMemo(() => {
    const id = sessionID()
    if (!id || !showDetails()) return undefined
    const session = context.data.session.get(id as string)
    if (!session) return undefined
    return contextUsage(
      context.data.session.message.list(id as string),
      context.data.location.model.list(session.location),
      session.revert?.messageID,
    )
  })

  const costText = createMemo(() => {
    const id = sessionID()
    if (!id || !showDetails()) return undefined
    const cost = context.data.session.cost(id as string)
    return cost > 0 ? money.format(cost) : undefined
  })

  const counts = createMemo(() =>
    sessionID()
      ? busyCounts(context.data, sessionID() as string, context.location)
      : { scripts: 0, subagents: 0, shells: 0 },
  )
  const live = createMemo(() =>
    [
      countLabel(counts().scripts, "script"),
      countLabel(counts().subagents, "subagent"),
      countLabel(counts().shells, "shell"),
    ].filter((item): item is string => Boolean(item)),
  )
  const [liveHovered, setLiveHovered] = createSignal(false)

  // The HP bar: fill = remaining context (reversed), single-line `━`/`─` gauge.
  // Red below the low-HP threshold, like the game.
  const hp = createMemo(() => {
    const u = usage()
    if (!u || u.percent === undefined) return undefined
    const remaining = Math.max(0, Math.min(100, 100 - u.percent))
    const filled = Math.round((HP_CELLS * remaining) / 100)
    let red: unknown = (theme as any).hue?.accent?.[400]
    if (typeof red !== "string") red = context.themeMode === "dark" ? "#d3653c" : "#b04e28"
    return { filled, fill: remaining <= LOW_HP ? (red as string) : theme.text.base }
  })

  // Right-cell tail: cost and keymap hints, joined with the built-in footer's
  // separators. Width-gated so narrow terminals stay clean.
  const rightNodes = createMemo(() => {
    const nodes: any[] = []
    let sep = false
    const push = (node: any) => {
      if (sep) nodes.push(<text fg={theme.text.muted} wrapMode="none" flexShrink={0}>{" · "}</text>)
      nodes.push(node)
      sep = true
    }
    const bar = hp()
    if (bar) {
      const trackColor = (theme as any).border?.base ?? theme.text.muted
      push(
        <text wrapMode="none" flexShrink={0} selectable={false}>
          <span style={{ fg: bar.fill }}>{"━".repeat(bar.filled)}</span>
          <span style={{ fg: trackColor }}>{"─".repeat(HP_CELLS - bar.filled)}</span>
        </text>,
      )
    }
    const cost = costText()
    if (cost) push(<text fg={theme.text.muted} wrapMode="none" flexShrink={0}>{cost}</text>)
    if (showDetails()) {
      const command = shortcut("command.palette.show")
      const busy = Boolean(bar) || Boolean(cost) || live().length > 0
      if (!busy) {
        const agent = shortcut("agent.cycle")
        const parts = [
          agent && dims().width >= 44 ? `${agent} agents` : undefined,
          command ? `${command} commands` : undefined,
        ].filter((item): item is string => Boolean(item))
        if (parts.length) push(<text fg={theme.text.muted} wrapMode="none" flexShrink={0}>{parts.join(" · ")}</text>)
      } else if (command && availWidth() >= (showStage() ? 104 : 92)) {
        push(<text fg={theme.text.muted} wrapMode="none" flexShrink={0}>{`${command} commands`}</text>)
      }
    }
    return nodes
  })

  const spriteState = createMemo<SpriteState>(() => {
    const demo = props.demoState()
    if (demo) return demo
    const id = sessionID()
    if (hasPendingAlert()) return "alert"
    if (counts().subagents > 0) return "subagents"
    const pulse = props.toolPulse()
    const pulseActive = Boolean(pulse && pulse.sessionID === id && pulse.until > Date.now())
    if (counts().scripts > 0 || counts().shells > 0 || hasActiveTool() || pulseActive) return "tools"
    if (running()) return "thinking"
    const flash = props.sessionFlash()
    if (flash && flash.sessionID === id && flash.until > Date.now()) return flash.kind
    return "idle"
  })

  const spinnerColor = () => (theme as any).border?.base ?? theme.text.muted

  return (
    <>
      <box
        flexGrow={1}
        flexShrink={1}
        flexBasis={showStage() ? 0 : undefined}
        minWidth={0}
        alignSelf="flex-end"
      >
        <Show
          when={running()}
          fallback={
            <text fg={theme.text.muted} wrapMode="none" truncate>
              {locationLabel() ?? ""}
            </text>
          }
        >
          <box flexDirection="row" gap={1} minWidth={0}>
            <spinner color={spinnerColor()} frames={SPINNER_FRAMES} interval={80} />
            <text wrapMode="none" truncate>
              <span style={{ fg: theme.text.muted }}>esc </span>
              <span style={{ fg: theme.text.base }}>to interrupt</span>
            </text>
          </box>
        </Show>
      </box>
      <Show when={showStage()}>
        <NierSpriteStage
          context={context}
          state={spriteState}
          style={() => (props.spriteStyle() === "mono" ? "mono" : "color")}
          onToggleStyle={props.onToggleSpriteStyle}
        />
      </Show>
      <Show when={mode() === "shell"}>
        <box
          flexDirection="row"
          justifyContent="flex-end"
          flexGrow={showStage() ? 1 : 0}
          flexBasis={showStage() ? 0 : undefined}
          flexShrink={showStage() ? 1 : 0}
          minWidth={0}
          alignSelf="flex-end"
        >
          <text fg={theme.text.base} wrapMode="none" flexShrink={0}>
            esc{" "}
            <span style={{ fg: theme.text.muted }}>{dims().width < 44 ? "shell" : "exit shell mode"}</span>
          </text>
        </box>
      </Show>
      <Show when={mode() !== "shell"}>
        <box
          flexDirection="row"
          justifyContent="flex-end"
          flexGrow={showStage() ? 1 : 0}
          flexBasis={showStage() ? 0 : undefined}
          flexShrink={showStage() ? 1 : 0}
          minWidth={0}
          alignSelf="flex-end"
        >
          <Show when={live().length > 0 && rightNodes().length > 0}>
            <box
              flexShrink={0}
              onMouseOver={() => setLiveHovered(true)}
              onMouseOut={() => setLiveHovered(false)}
              onMouseUp={() => context.keymap.dispatch("session.child.first", busyTab(counts()))}
            >
              <text fg={liveHovered() ? theme.text.base : theme.text.muted} wrapMode="none">
                <Show when={shortcut("session.child.first")}>
                  {(value) => <span style={{ fg: theme.text.base }}>{value()} </span>}
                </Show>
                {live().join(" · ")}
              </text>
            </box>
            <text fg={theme.text.muted} wrapMode="none" flexShrink={0}>{" · "}</text>
          </Show>
          <For each={rightNodes()}>{(node) => node}</For>
        </box>
      </Show>
    </>
  )
}

// ---------------------------------------------------------------------------
// NieR: Automata Jukebox ("Sounds") — bottom-bar tab + floating select menu.
// Scans a user-configured folder recursively for .mp3 / .flac / .wav tracks.
// MP3/FLAC stream directly from disk via OpenTUI's native playStream() (fast
// start, low RAM, exact "ended" event for auto-advance); WAV uses loadSoundFile
// with exact RIFF header duration timing. Supports auto-next ("next") and
// single-track loop ("loop1") on a dedicated "nier-music" audio group.
// ---------------------------------------------------------------------------

const AUDIO_EXTS = new Set([".mp3", ".flac", ".wav"])
const VOL_CELLS = 12

type PlayMode = "next" | "loop1"

interface MusicTrack {
  path: string
  name: string
  disc: string
}

async function* fileChunks(filePath: string, signal?: AbortSignal): AsyncGenerator<Uint8Array> {
  const rs = createReadStream(filePath, { highWaterMark: 64 * 1024 })
  const onAbort = () => rs.destroy()
  signal?.addEventListener("abort", onAbort, { once: true })
  try {
    for await (const chunk of rs) {
      if (signal?.aborted) break
      const buf = chunk as Buffer
      yield new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    }
  } finally {
    signal?.removeEventListener("abort", onAbort)
    rs.destroy()
  }
}

function wavDurationMs(filePath: string): number | undefined {
  let fd: number | undefined
  try {
    fd = openSync(filePath, "r")
    const size = statSync(filePath).size
    if (size < 44) return undefined
    const head = Buffer.alloc(12)
    if (readSync(fd, head, 0, 12, 0) < 12) return undefined
    if (head.toString("ascii", 0, 4) !== "RIFF" || head.toString("ascii", 8, 12) !== "WAVE") return undefined
    let offset = 12
    let byteRate = 0
    let dataSize = 0
    const chunkHdr = Buffer.alloc(8)
    while (offset + 8 <= size) {
      if (readSync(fd, chunkHdr, 0, 8, offset) < 8) break
      const id = chunkHdr.toString("ascii", 0, 4)
      const chunkSize = chunkHdr.readUInt32LE(4)
      if (id === "fmt " && chunkSize >= 16) {
        const fmt = Buffer.alloc(16)
        if (readSync(fd, fmt, 0, 16, offset + 8) >= 16) {
          byteRate = fmt.readUInt32LE(8)
        }
      } else if (id === "data") {
        dataSize = chunkSize
      }
      if (byteRate > 0 && dataSize > 0) return Math.round((dataSize / byteRate) * 1000)
      offset += 8 + chunkSize + (chunkSize & 1)
    }
  } catch {
    return undefined
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd)
      } catch {}
    }
  }
  return undefined
}

function normalizeFolderInput(raw: string): string {
  let s = raw.trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim()
  }
  if (s === "~") return homedir()
  if (s.startsWith("~/") || s.startsWith("~\\")) s = join(homedir(), s.slice(2))
  // macOS / Linux terminals backslash-escape spaces & brackets when dragging a
  // folder in from Finder (e.g. /Users/me/Music/\[2017\]\ NieR\ Automata).
  if (process.platform !== "win32" && s.includes("\\")) {
    try {
      statSync(s)
    } catch {
      s = s.replace(/\\(.)/g, "$1")
    }
  }
  return s
}

function shortDiscLabel(relDir: string): string {
  if (!relDir || relDir === ".") return ""
  const seg = basename(relDir).trim()
  const discMatch = seg.match(/^(?:disc|cd|disk)\s*0*(\d+)$/i)
  if (discMatch) return `D${discMatch[1]}`
  return seg.length > 6 ? seg.slice(0, 5) + "…" : seg
}

function scanMusicFolder(folder: string): { tracks: MusicTrack[]; error?: string } {
  if (!folder) return { tracks: [] }
  try {
    const st = statSync(folder)
    if (!st.isDirectory()) return { tracks: [], error: "Path is not a directory" }
  } catch {
    return { tracks: [], error: "Folder not found" }
  }
  const tracks: MusicTrack[] = []
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
  const walk = (dir: string, depth: number) => {
    if (depth > 4) return
    let entries: any[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    const files: any[] = []
    const dirs: any[] = []
    for (const ent of entries) {
      if (ent.name.startsWith(".") || ent.name === "node_modules") continue
      if (ent.isDirectory()) dirs.push(ent)
      else if (ent.isFile() && AUDIO_EXTS.has(extname(ent.name).toLowerCase())) files.push(ent)
    }
    files.sort((a, b) => collator.compare(a.name, b.name))
    dirs.sort((a, b) => collator.compare(a.name, b.name))
    const relDir = relative(folder, dir)
    const disc = shortDiscLabel(relDir)
    for (const f of files) {
      const full = join(dir, f.name)
      const ext = extname(f.name)
      const name = f.name.slice(0, f.name.length - ext.length)
      tracks.push({ path: full, name, disc })
    }
    for (const d of dirs) walk(join(dir, d.name), depth + 1)
  }
  walk(folder, 0)
  return { tracks }
}

function trunc(text: string, max: number): string {
  if (max <= 0) return ""
  if (text.length <= max) return text
  return max === 1 ? "…" : text.slice(0, max - 1) + "…"
}

function SoundsJukebox(props: {
  context: Plugin.Context
  devtools: boolean
  splashVisible: () => boolean
  open: () => boolean
  toggleOpen: () => void
  close: () => void
  folder: () => string
  tracks: () => MusicTrack[]
  scanError: () => string | undefined
  cursor: () => number
  setCursor: (idx: number) => void
  moveCursor: (delta: number) => void
  currentTrack: () => MusicTrack | undefined
  loadingPath: () => string | undefined
  playMode: () => PlayMode
  volume: () => number
  muted: () => boolean
  onSelectTrack: (track: MusicTrack) => void
  onStop: () => void
  onToggleMode: () => void
  onVolume: (delta: number) => void
  onToggleMute: () => void
  onPickFolder: () => void
}) {
  const dims = useTerminalDimensions()
  const [tabHover, setTabHover] = createSignal(false)
  const [folderHover, setFolderHover] = createSignal(false)
  const [hoveredRow, setHoveredRow] = createSignal<number | undefined>(undefined)
  const [scrollOffset, setScrollOffset] = createSignal(0)

  const popWidth = createMemo(() => Math.min(54, Math.max(36, dims().width - 4)))
  const innerWidth = createMemo(() => Math.max(28, popWidth() - 4))
  const visibleRows = createMemo(() => Math.min(12, Math.max(5, dims().height - 15)))

  createEffect(() => {
    const idx = props.cursor()
    const rows = visibleRows()
    const total = props.tracks().length
    let off = scrollOffset()
    if (idx < off) off = idx
    else if (idx >= off + rows) off = idx - rows + 1
    const maxOff = Math.max(0, total - rows)
    if (off > maxOff) off = maxOff
    if (off < 0) off = 0
    if (off !== scrollOffset()) setScrollOffset(off)
  })

  const visibleSlice = createMemo(() => {
    const all = props.tracks()
    const start = scrollOffset()
    return all.slice(start, start + visibleRows()).map((track, i) => ({
      track,
      index: start + i,
    }))
  })

  const accentRed = () => {
    const t: any = props.context.theme
    const c = t?.hue?.accent?.[400]
    if (typeof c === "string") return c
    return props.context.themeMode === "dark" ? "#d3653c" : "#b04e28"
  }

  const selColors = () =>
    props.context.themeMode === "dark"
      ? { bg: "#cbc4ae", fg: "#14120d" }
      : { bg: "#3b372b", fg: "#cbc4ae" }

  const tabLabel = createMemo(() => {
    if (props.loadingPath()) return "◌ Loading…"
    const cur = props.currentTrack()
    if (cur) {
      const prefix = props.muted() ? "× " : "♪ "
      return prefix + trunc(cur.name, 22)
    }
    return "♪ Sounds"
  })

  const folderLabel = createMemo(() => {
    const f = props.folder()
    if (!f) return "(not set — click or press f)"
    const short = props.context.ui.format.path(f)
    const maxLen = Math.max(12, innerWidth() - 13)
    if (short.length <= maxLen) return short
    return "…" + short.slice(-(maxLen - 1))
  })

  const volFilled = createMemo(() => {
    const v = props.muted() ? 0 : props.volume()
    return Math.round(VOL_CELLS * Math.max(0, Math.min(1, v)))
  })

  const stopProp = (e: any) => {
    if (typeof e?.stopPropagation === "function") e.stopPropagation()
  }

  // Mount onto the app's root layout box (sibling of main viewport + devtools
  // bar, below Toast=2600 and Dialog=3000) because OpenTUI sorts zIndex per
  // parent: a box inside Slot("app") would be painted over by the devtools bar.
  const portalMount = () => {
    const root: any = (props.context.renderer as any)?.root
    const appRoot = root?._childrenInLayoutOrder?.[0]
    if (appRoot && typeof appRoot.add === "function") return appRoot
    return root
  }

  return (
    <>
      {/* Right-aligned bottom-bar tab on the devtools strip (when devtools is on).
          Portal container shrinks to the tab itself so it never blocks hits elsewhere. */}
      <Show when={props.devtools && !props.splashVisible()}>
        <Portal
          mount={portalMount()}
          ref={(el: any) => {
            if (!el) return
            el.position = "absolute"
            el.bottom = 0
            el.right = 1
            el.height = 1
            el.zIndex = 2500
          }}
        >
          <box
            height={1}
            paddingLeft={1}
            paddingRight={1}
            backgroundColor={
              props.open()
                ? (props.context.theme as any).background?.action?.primary?.focused ?? HEAD_BAND.bg
                : tabHover()
                  ? (props.context.theme as any).background?.action?.primary?.hovered
                  : undefined
            }
            onMouseOver={() => setTabHover(true)}
            onMouseOut={() => setTabHover(false)}
            onMouseUp={(e: any) => {
              stopProp(e)
              const sel = (props.context.renderer as any)?.getSelection?.()?.getSelectedText?.()
              if (sel) return
              props.toggleOpen()
            }}
          >
            <text
              wrapMode="none"
              selectable={false}
              fg={
                props.open()
                  ? (props.context.theme as any).text?.action?.primary?.focused ?? HEAD_BAND.fg
                  : props.currentTrack() && !props.muted()
                    ? accentRed()
                    : props.context.theme.text.muted
              }
            >
              {tabLabel()}
            </text>
          </box>
        </Portal>
      </Show>

      {/* Floating Jukebox popover + click-outside backdrop (only mounted while open).
          Stops above the bottom bar (height - 1) so clicking the Sounds tab toggles it. */}
      <Show when={props.open()}>
        <Portal
          mount={portalMount()}
          ref={(el: any) => {
            if (!el) return
            el.position = "absolute"
            el.left = 0
            el.top = 0
            el.zIndex = 2550
          }}
        >
          <box
            position="absolute"
            left={0}
            top={0}
            width={dims().width}
            height={Math.max(0, dims().height - 1)}
          >
            <box
              position="absolute"
              top={0}
              left={0}
              width="100%"
              height="100%"
              backgroundColor="transparent"
              onMouseUp={() => props.close()}
            />
            <box
              position="absolute"
              bottom={0}
              right={1}
              width={popWidth()}
              backgroundColor={
                (props.context.theme as any).background?.raised?.base ?? props.context.theme.background.base
              }
              paddingLeft={2}
              paddingRight={2}
              paddingTop={1}
              paddingBottom={1}
              flexDirection="column"
              onMouseUp={(e: any) => stopProp(e)}
              onMouseScroll={(e: any) => {
                stopProp(e)
                const dir = e?.scroll?.direction
                if (dir === "up") props.moveCursor(-1)
                else if (dir === "down") props.moveCursor(1)
              }}
            >
          {/* YoRHa dark header band + clickable playback mode badge */}
          <box flexDirection="row" justifyContent="space-between" width="100%">
            <box backgroundColor={HEAD_BAND.bg} paddingLeft={1} paddingRight={1}>
              <text fg={HEAD_BAND.fg} wrapMode="none" selectable={false}>
                ■ SOUNDS // JUKEBOX
              </text>
            </box>
            <box
              onMouseUp={(e: any) => {
                stopProp(e)
                props.onToggleMode()
              }}
            >
              <text
                wrapMode="none"
                selectable={false}
                fg={props.currentTrack() && !props.muted() ? accentRed() : props.context.theme.text.muted}
              >
                {props.loadingPath()
                  ? "◌ LOADING"
                  : props.currentTrack()
                    ? props.muted()
                      ? "[MUTED]"
                      : props.playMode() === "loop1"
                        ? "● LOOP 1"
                        : "● NEXT"
                    : props.playMode() === "loop1"
                      ? "[LOOP 1]"
                      : "[NEXT]"}
              </text>
            </box>
          </box>

          <text fg={(props.context.theme as any).border?.base ?? props.context.theme.text.muted} wrapMode="none">
            {"─".repeat(innerWidth())}
          </text>

          {/* Clickable music folder selector */}
          <box
            flexDirection="row"
            justifyContent="space-between"
            width="100%"
            backgroundColor={
              folderHover() ? (props.context.theme as any).background?.raised?.high : undefined
            }
            onMouseOver={() => setFolderHover(true)}
            onMouseOut={() => setFolderHover(false)}
            onMouseUp={(e: any) => {
              stopProp(e)
              props.onPickFolder()
            }}
          >
            <text wrapMode="none" selectable={false}>
              <span style={{ fg: props.context.theme.text.muted }}>FOLDER  </span>
              <span
                style={{
                  fg: props.folder() ? props.context.theme.text.base : props.context.theme.text.muted,
                }}
              >
                {folderLabel()}
              </span>
            </text>
            <text fg={props.context.theme.text.muted} wrapMode="none" selectable={false}>
              {" [f]"}
            </text>
          </box>

          {/* Now playing row */}
          <box flexDirection="row" justifyContent="space-between" width="100%">
            <text wrapMode="none" selectable={false}>
              <span style={{ fg: props.context.theme.text.muted }}>NOW     </span>
              <span
                style={{
                  fg: props.loadingPath()
                    ? props.context.theme.text.muted
                    : props.currentTrack()
                      ? accentRed()
                      : props.context.theme.text.muted,
                }}
              >
                {props.loadingPath()
                  ? "◌ Decoding track…"
                  : props.currentTrack()
                    ? `♪ ${trunc(props.currentTrack()!.name, Math.max(10, innerWidth() - 19))}`
                    : "— Standby"}
              </span>
            </text>
            <Show when={Boolean(props.currentTrack())}>
              <box
                onMouseUp={(e: any) => {
                  stopProp(e)
                  props.onStop()
                }}
              >
                <text fg={props.context.theme.text.base} wrapMode="none" selectable={false}>
                  {" [■ Stop]"}
                </text>
              </box>
            </Show>
          </box>

          {/* Live volume row — single-line bar matching the HP footer */}
          <box flexDirection="row" justifyContent="space-between" width="100%">
            <text wrapMode="none" selectable={false}>
              <span style={{ fg: props.context.theme.text.muted }}>VOL     </span>
              <span
                style={{
                  fg: props.muted() ? props.context.theme.text.muted : props.context.theme.text.base,
                }}
              >
                {"━".repeat(volFilled())}
              </span>
              <span
                style={{
                  fg: (props.context.theme as any).border?.base ?? props.context.theme.text.muted,
                }}
              >
                {"─".repeat(VOL_CELLS - volFilled())}
              </span>
              <span style={{ fg: props.context.theme.text.muted }}>
                {` ${String(Math.round((props.muted() ? 0 : props.volume()) * 100)).padStart(3, " ")}%`}
              </span>
            </text>
            <box flexDirection="row" gap={1}>
              <box
                onMouseUp={(e: any) => {
                  stopProp(e)
                  props.onVolume(-0.05)
                }}
              >
                <text fg={props.context.theme.text.base} wrapMode="none" selectable={false}>
                  [-]
                </text>
              </box>
              <box
                onMouseUp={(e: any) => {
                  stopProp(e)
                  props.onVolume(0.05)
                }}
              >
                <text fg={props.context.theme.text.base} wrapMode="none" selectable={false}>
                  [+]
                </text>
              </box>
              <box
                onMouseUp={(e: any) => {
                  stopProp(e)
                  props.onToggleMute()
                }}
              >
                <text
                  fg={props.muted() ? accentRed() : props.context.theme.text.muted}
                  wrapMode="none"
                  selectable={false}
                >
                  {props.muted() ? "[Unmute]" : "[Mute]"}
                </text>
              </box>
            </box>
          </box>

          <text fg={(props.context.theme as any).border?.base ?? props.context.theme.text.muted} wrapMode="none">
            {"─".repeat(innerWidth())}
          </text>

          {/* Empty / error states */}
          <Show when={!props.folder()}>
            <box flexDirection="column" paddingTop={1} paddingBottom={1}>
              <text fg={props.context.theme.text.muted} wrapMode="none">
                Point to a folder of .mp3 / .flac / .wav tracks.
              </text>
              <box
                marginTop={1}
                backgroundColor={selColors().bg}
                paddingLeft={1}
                paddingRight={1}
                onMouseUp={(e: any) => {
                  stopProp(e)
                  props.onPickFolder()
                }}
              >
                <text fg={selColors().fg} wrapMode="none" selectable={false}>
                  ▸ Set music folder… [f]
                </text>
              </box>
            </box>
          </Show>

          <Show when={Boolean(props.folder()) && props.tracks().length === 0}>
            <box flexDirection="column" paddingTop={1} paddingBottom={1}>
              <text fg={accentRed()} wrapMode="none">
                {props.scanError() ?? "No .mp3 / .flac / .wav tracks found."}
              </text>
              <box
                marginTop={1}
                backgroundColor={selColors().bg}
                paddingLeft={1}
                paddingRight={1}
                onMouseUp={(e: any) => {
                  stopProp(e)
                  props.onPickFolder()
                }}
              >
                <text fg={selColors().fg} wrapMode="none" selectable={false}>
                  ▸ Change music folder… [f]
                </text>
              </box>
            </box>
          </Show>

          {/* Scrollable track list */}
          <Show when={props.tracks().length > 0}>
            <Show when={scrollOffset() > 0}>
              <text fg={props.context.theme.text.muted} wrapMode="none">
                {`  ▲ ${scrollOffset()} more`}
              </text>
            </Show>
            <For each={visibleSlice()}>
              {(item) => {
                const isSelected = () => props.cursor() === item.index
                const isPlaying = () => props.currentTrack()?.path === item.track.path
                const isLoading = () => props.loadingPath() === item.track.path
                const isHovered = () => hoveredRow() === item.index
                const rowBg = () =>
                  isSelected()
                    ? selColors().bg
                    : isHovered()
                      ? (props.context.theme as any).background?.raised?.high
                      : undefined
                const rowFg = () =>
                  isSelected()
                    ? selColors().fg
                    : isPlaying()
                      ? accentRed()
                      : props.context.theme.text.base
                const discSpace = () => (item.track.disc ? item.track.disc.length + 2 : 0)
                const prefix = () => {
                  const cur = isSelected() ? "▸ " : "  "
                  const icon = isLoading() ? "◌ " : isPlaying() ? "♪ " : "  "
                  return cur + icon
                }
                const titleText = () =>
                  trunc(item.track.name, Math.max(8, innerWidth() - 4 - discSpace()))
                return (
                  <box
                    flexDirection="row"
                    justifyContent="space-between"
                    width="100%"
                    backgroundColor={rowBg()}
                    onMouseOver={() => setHoveredRow(item.index)}
                    onMouseOut={() => {
                      if (hoveredRow() === item.index) setHoveredRow(undefined)
                    }}
                    onMouseUp={(e: any) => {
                      stopProp(e)
                      props.setCursor(item.index)
                      props.onSelectTrack(item.track)
                    }}
                  >
                    <text fg={rowFg()} wrapMode="none" selectable={false}>
                      {prefix() + titleText()}
                    </text>
                    <Show when={Boolean(item.track.disc)}>
                      <text
                        fg={isSelected() ? selColors().fg : props.context.theme.text.muted}
                        wrapMode="none"
                        selectable={false}
                      >
                        {` ${item.track.disc}`}
                      </text>
                    </Show>
                  </box>
                )
              }}
            </For>
            <Show when={scrollOffset() + visibleRows() < props.tracks().length}>
              <text fg={props.context.theme.text.muted} wrapMode="none" selectable={false}>
                {`  ▼ ${props.tracks().length - (scrollOffset() + visibleRows())} more (${props.tracks().length} total)`}
              </text>
            </Show>
          </Show>

          <text fg={(props.context.theme as any).border?.base ?? props.context.theme.text.muted} wrapMode="none" selectable={false}>
            {"─".repeat(innerWidth())}
          </text>
          <text fg={props.context.theme.text.muted} wrapMode="none" selectable={false}>
            {trunc("↑↓ · Enter · n/p skip · r mode · ± vol · f · Esc", innerWidth())}
          </text>
            </box>
          </box>
        </Portal>
      </Show>
    </>
  )
}

// The boot splash is a once-per-process ritual. On a cold start the host
// builds the plugin generation twice: the first reconcile runs while the
// managed server is still booting, and when the server's plugin inventory
// completes the desired set grows — a structural change that deactivates
// and reactivates every plugin, re-running setup(). The digest-cached
// module import survives that rebuild, so module-scope state persists:
// the flag below suppresses the replay. A genuine hot-reload re-imports
// the module (fresh flag; the splash replays as reload confirmation), a
// new TUI process starts with a fresh module, and /yoha remains the
// manual replay.
let bootSplashPlayed = false

export default Plugin.define({
  id: "nier.extras",
  setup(context) {
    const opts = (context.options ?? {}) as {
      splash?: boolean
      sigil?: boolean
      watermark?: boolean
      panels?: boolean
      hpbar?: boolean
      sounds?: boolean
      musicDir?: string
      sprites?: SpriteStyle | boolean
    }
    const cleanups: Array<() => void> = []

    // -----------------------------------------------------------------------
    // Custom attention sounds + Jukebox audio engine. The six built-in
    // attention events are remapped by cli.json (attention.sounds); the custom
    // cues and Jukebox background music run on a private OpenTUI Audio engine
    // with separate groups so music volume/mute never affects SFX.
    // -----------------------------------------------------------------------
    const cliPrefs = (() => {
      try {
        const cfgBase = process.env.XDG_CONFIG_HOME?.trim() || join(homedir(), ".config")
        const raw = JSON.parse(readFileSync(join(cfgBase, "opencode", "cli.json"), "utf8"))
        const a = raw?.attention ?? {}
        const volume = typeof a.volume === "number" && a.volume > 0 && a.volume <= 1 ? a.volume : 0.5
        return { sound: a.sound !== false, volume, devtools: raw?.debug?.devtools === true }
      } catch {
        return { sound: true, volume: 0.5, devtools: false }
      }
    })()
    let audio: any
    let musicGroup: number | null = null
    const soundIds = new Map<keyof typeof SOUNDS, number>()
    try {
      audio = setupAudio()
      audio.on?.("error", (err: unknown) => console.debug("nier-extras: audio error", err))
      musicGroup = typeof audio.group === "function" ? audio.group("nier-music") : null
      if (cliPrefs.sound) {
        for (const key of Object.keys(SOUNDS) as Array<keyof typeof SOUNDS>) {
          audio
            .loadSoundFile(fileURLToPath(SOUNDS[key]))
            .then((id: number) => soundIds.set(key, id))
            .catch((err: unknown) => console.debug("nier-extras: sound preload failed", err))
        }
      }
    } catch (err) {
      console.debug("nier-extras: audio unavailable", err)
    }
    const playSound = (key: keyof typeof SOUNDS, scale = 1) => {
      if (!audio || !cliPrefs.sound) return
      const id = soundIds.get(key)
      if (id === undefined) return
      try {
        if (!audio.isStarted() && !audio.start()) return
        audio.play(id, { volume: Math.max(0.04, Math.min(1, cliPrefs.volume * scale)) })
      } catch (err) {
        console.debug("nier-extras: sound playback failed", err)
      }
    }

    // -----------------------------------------------------------------------
    // NieR: Automata Jukebox ("Sounds") state & native Audio playback.
    // Streams MP3/FLAC via OpenTUI playStream() (with native "ended" auto-next),
    // falls back to loadSoundFile() for WAV or non-streamable inputs.
    // -----------------------------------------------------------------------
    const [soundStore, updateSoundStore] = context.storage.store("nier-sounds", {
      initial: { folder: "", volume: 0.35, lastTrack: "", mode: "next" as PlayMode },
    })
    const activeFolder = createMemo(() => {
      const saved = typeof soundStore.folder === "string" ? soundStore.folder.trim() : ""
      if (saved) return saved
      return typeof opts.musicDir === "string" ? normalizeFolderInput(opts.musicDir) : ""
    })
    const musicVolume = createMemo(() => {
      const v = soundStore.volume
      return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.35
    })
    const playMode = createMemo<PlayMode>(() => (soundStore.mode === "loop1" ? "loop1" : "next"))

    const [menuOpen, setMenuOpen] = createSignal(false)
    const [tracks, setTracks] = createSignal<MusicTrack[]>([])
    const [scanError, setScanError] = createSignal<string | undefined>(undefined)
    const [cursor, setCursor] = createSignal(0)
    const [currentTrack, setCurrentTrack] = createSignal<MusicTrack | undefined>(undefined)
    const [loadingPath, setLoadingPath] = createSignal<string | undefined>(undefined)
    const [muted, setMuted] = createSignal(false)

    let musicSound: number | null = null
    let musicVoice: number | null = null
    let musicStream: any = null
    let musicAbort: AbortController | null = null
    let endTimer: ReturnType<typeof setTimeout> | undefined
    let loadSeq = 0
    let popSoundsMode: (() => void) | undefined
    let prevFocused: any = null

    const applyMusicVolume = (vol: number, isMuted: boolean) => {
      const effective = isMuted ? 0 : Math.max(0, Math.min(1, vol))
      if (audio && musicGroup !== null && typeof audio.setGroupVolume === "function") {
        try {
          audio.setGroupVolume(musicGroup, effective)
          return
        } catch {}
      }
      if (musicStream && typeof musicStream.setVolume === "function") {
        try {
          musicStream.setVolume(effective)
        } catch {}
      }
    }

    const rescanFolder = (dir: string) => {
      const res = scanMusicFolder(dir)
      setTracks(res.tracks)
      setScanError(res.error)
      const curPath = currentTrack()?.path ?? soundStore.lastTrack
      const foundIdx = curPath ? res.tracks.findIndex((t) => t.path === curPath) : -1
      setCursor(foundIdx >= 0 ? foundIdx : 0)
    }

    const clearActiveAudio = () => {
      if (endTimer !== undefined) {
        clearTimeout(endTimer)
        endTimer = undefined
      }
      if (musicAbort) {
        try {
          musicAbort.abort()
        } catch {}
        musicAbort = null
      }
      if (musicStream) {
        try {
          musicStream.dispose?.()
        } catch {}
        musicStream = null
      }
      try {
        if (musicVoice !== null && audio && typeof audio.stopVoice === "function") {
          audio.stopVoice(musicVoice)
        }
        if (musicSound !== null && audio && typeof audio.unloadSound === "function") {
          audio.unloadSound(musicSound)
        }
      } catch {}
      musicVoice = null
      musicSound = null
    }

    const stopMusic = (silent = false) => {
      loadSeq++
      setLoadingPath(undefined)
      clearActiveAudio()
      setCurrentTrack(undefined)
      if (!silent) playSound("menuClose", 0.35)
    }

    const onTrackEnded = (seq: number, finished: MusicTrack) => {
      if (seq !== loadSeq) return
      if (playMode() === "loop1") {
        void playTrack(finished, true)
        return
      }
      let list = tracks()
      if (list.length === 0) {
        const res = scanMusicFolder(activeFolder())
        list = res.tracks
        setTracks(list)
        setScanError(res.error)
      }
      if (list.length === 0) {
        stopMusic(true)
        return
      }
      const idx = list.findIndex((t) => t.path === finished.path)
      const nextIdx = idx >= 0 ? (idx + 1) % list.length : 0
      setCursor(nextIdx)
      void playTrack(list[nextIdx], true)
    }

    const playTrack = async (track: MusicTrack, auto = false) => {
      if (!audio) {
        if (!auto) {
          context.ui.toast.show({ title: "Sounds", message: "Audio engine unavailable", variant: "error" })
        }
        return
      }
      if (!auto) playSound("menuSelect", 0.35)
      const seq = ++loadSeq
      clearActiveAudio()
      setCurrentTrack(undefined)
      setLoadingPath(track.path)
      try {
        if (!audio.isStarted() && !audio.start()) {
          if (seq !== loadSeq) return
          setLoadingPath(undefined)
          if (!auto) {
            context.ui.toast.show({ title: "Sounds", message: "Could not start audio device", variant: "error" })
          }
          return
        }
        applyMusicVolume(musicVolume(), muted())

        const ext = extname(track.path).toLowerCase()
        const streamFmt = ext === ".mp3" ? "mp3" : ext === ".flac" ? "flac" : undefined

        // Preferred path for MP3 / FLAC: native streaming (fast start, low RAM, exact "ended" event).
        if (streamFmt && typeof audio.playStream === "function") {
          const ac = new AbortController()
          musicAbort = ac
          try {
            const stream = await audio.playStream(fileChunks(track.path, ac.signal), {
              format: streamFmt,
              volume: musicGroup === null ? (muted() ? 0 : musicVolume()) : 1,
              ...(musicGroup !== null ? { groupId: musicGroup } : {}),
              buffer: { capacityMs: 2000, startupMs: 400, resumeMs: 400 },
              maxProbeBytes: 4 * 1024 * 1024,
              signal: ac.signal,
            })
            if (seq !== loadSeq) {
              try {
                stream?.dispose?.()
              } catch {}
              return
            }
            musicStream = stream
            stream.on?.("error", (err: unknown) => {
              console.debug("nier-extras: music stream error", err)
            })
            stream.on?.("ended", () => onTrackEnded(seq, track))
            setLoadingPath(undefined)
            setCurrentTrack(track)
            void updateSoundStore((draft) => {
              draft.lastTrack = track.path
            }).catch(() => {})
            if (stream.state === "ended") onTrackEnded(seq, track)
            return
          } catch (streamErr) {
            if (seq !== loadSeq) return
            try {
              ac.abort()
            } catch {}
            if (musicAbort === ac) musicAbort = null
            console.debug("nier-extras: playStream fallback to loadSoundFile", streamErr)
          }
        }

        // WAV path (and fallback for non-streamable MP3/FLAC): loadSoundFile + exact duration timer.
        const id: number | null = await audio.loadSoundFile(track.path)
        if (seq !== loadSeq) {
          if (id !== null && id !== undefined && typeof audio.unloadSound === "function") {
            try {
              audio.unloadSound(id)
            } catch {}
          }
          return
        }
        if (id === null || id === undefined) {
          setLoadingPath(undefined)
          if (!auto) {
            context.ui.toast.show({ title: "Sounds", message: `Failed to decode: ${track.name}`, variant: "error" })
          }
          return
        }
        const durMs = ext === ".wav" ? wavDurationMs(track.path) : undefined
        applyMusicVolume(musicVolume(), muted())
        const voice = audio.play(id, {
          loop: durMs === undefined ? playMode() === "loop1" : false,
          volume: musicGroup === null ? (muted() ? 0 : musicVolume()) : 1,
          ...(musicGroup !== null ? { groupId: musicGroup } : {}),
        })
        musicSound = id
        musicVoice = typeof voice === "number" ? voice : null
        setLoadingPath(undefined)
        setCurrentTrack(track)
        void updateSoundStore((draft) => {
          draft.lastTrack = track.path
        }).catch(() => {})
        if (durMs !== undefined && durMs > 0) {
          endTimer = setTimeout(() => onTrackEnded(seq, track), durMs + 150)
        }
      } catch (err) {
        if (seq !== loadSeq) return
        setLoadingPath(undefined)
        console.debug("nier-extras: track load failed", err)
        if (!auto) {
          context.ui.toast.show({ title: "Sounds", message: `Could not play: ${track.name}`, variant: "error" })
        }
      }
    }

    const toggleTrack = async (track: MusicTrack) => {
      if (currentTrack()?.path === track.path) {
        stopMusic()
        return
      }
      await playTrack(track, false)
    }

    const stepTrack = (delta: 1 | -1) => {
      const list = tracks()
      if (list.length === 0) return
      const curPath = currentTrack()?.path
      const baseIdx = curPath ? list.findIndex((t) => t.path === curPath) : cursor()
      const idx = ((baseIdx >= 0 ? baseIdx : 0) + delta + list.length) % list.length
      setCursor(idx)
      void playTrack(list[idx], false)
    }

    const togglePlayMode = () => {
      const next: PlayMode = playMode() === "next" ? "loop1" : "next"
      playSound("menuSelect", 0.3)
      void updateSoundStore((draft) => {
        draft.mode = next
      }).catch(() => {})
    }

    const adjustVolume = (delta: number) => {
      const next = Math.round(Math.max(0, Math.min(1, musicVolume() + delta)) * 20) / 20
      if (muted() && next > 0) setMuted(false)
      applyMusicVolume(next, false)
      playSound("menuMove", 0.3)
      void updateSoundStore((draft) => {
        draft.volume = next
      }).catch(() => {})
    }

    const toggleMute = () => {
      const next = !muted()
      setMuted(next)
      applyMusicVolume(musicVolume(), next)
      playSound("menuSelect", 0.3)
    }

    const moveCursor = (delta: number) => {
      const list = tracks()
      if (list.length === 0) return
      const next = Math.max(0, Math.min(list.length - 1, cursor() + delta))
      if (next !== cursor()) {
        setCursor(next)
        playSound("menuMove", 0.3)
      }
    }

    const closeMenu = (silent = false) => {
      if (!menuOpen()) return
      setMenuOpen(false)
      if (popSoundsMode) {
        popSoundsMode()
        popSoundsMode = undefined
      }
      if (!silent) playSound("menuClose", 0.35)
      const restore = prevFocused
      prevFocused = null
      if (restore) {
        setTimeout(() => {
          if (menuOpen() || restore.isDestroyed) return
          try {
            restore.focus?.()
          } catch {}
        }, 1)
      }
    }

    const openMenu = () => {
      if (menuOpen()) return
      rescanFolder(activeFolder())
      const r: any = context.renderer
      prevFocused = r?.currentFocusedRenderable ?? null
      try {
        prevFocused?.blur?.()
      } catch {}
      popSoundsMode = context.keymap.mode.push("nier-sounds")
      setMenuOpen(true)
      playSound("menuSelect", 0.35)
    }

    const toggleMenu = () => {
      if (menuOpen()) closeMenu()
      else openMenu()
    }

    const setFolderAndOpen = async (rawPath: string) => {
      const cleaned = normalizeFolderInput(rawPath)
      if (!cleaned) return
      await updateSoundStore((draft) => {
        draft.folder = cleaned
      })
      rescanFolder(cleaned)
      openMenu()
    }

    const pickFolder = async () => {
      playSound("menuSelect", 0.35)
      closeMenu(true)
      const entered = await context.ui.dialog.prompt({
        title: "Sounds — Music folder",
        description: "Folder containing .mp3, .flac, or .wav tracks (subfolders like Disc 1/2/3 are scanned automatically).",
        placeholder:
          process.platform === "win32"
            ? "C:\\Music\\NieR Automata OST"
            : "~/Music/NieR Automata OST",
        value: activeFolder(),
      })
      if (typeof entered === "string" && entered.trim()) {
        const cleaned = normalizeFolderInput(entered)
        await updateSoundStore((draft) => {
          draft.folder = cleaned
        })
        rescanFolder(cleaned)
      }
      openMenu()
    }

    cleanups.push(() => {
      if (popSoundsMode) {
        popSoundsMode()
        popSoundsMode = undefined
      }
      stopMusic(true)
      try {
        audio?.dispose()
      } catch {}
    })

    // Splash visibility lives in a signal, not the host dialog: the dialog's
    // backdrop is translucent by design, so the chat stayed readable behind
    // the boot log. The overlay below covers the full terminal instead.
    // It starts ON rather than behind a timer: the host gates the chat content
    // and the "app" slot behind the same plugins.ready() flip, and setup()
    // runs before that flip — so a signal already set to true mounts the
    // splash on the very first frame the chat exists. No raw-chat flash.
    // Consumed once per process: the cold-start generation rebuild re-runs
    // setup() on the same module instance (see bootSplashPlayed above), and
    // the replay is suppressed. /yoha still re-triggers it manually.
    const showBootSplash = opts.splash !== false && !bootSplashPlayed
    bootSplashPlayed = true
    const [splashVisible, setSplashVisible] = createSignal(showBootSplash)
    const showSplash = () => setSplashVisible(true)

    if (opts.sigil !== false) {
      const stop = context.ui.slot({
        append: "home.footer.status",
        render: () => (
          <box flexDirection="row" gap={1}>
            <text fg={context.theme.text.muted}>[ YoRHa ]</text>
            <Show when={opts.sounds !== false && !cliPrefs.devtools}>
              <box onMouseUp={() => toggleMenu()}>
                <text fg={currentTrack() && !muted() ? context.theme.text.base : context.theme.text.muted}>
                  {currentTrack() ? `♪ ${trunc(currentTrack()!.name, 18)}` : "♪ Sounds"}
                </text>
              </box>
            </Show>
          </box>
        ),
      })
      if (typeof stop === "function") cleanups.push(stop)
    }

    // YoRHa Bunker corner emblem sorted beneath the host UI.
    // prepend alone is NOT enough to sit under content: the "app" slot itself
    // is mounted after the host's content box, so slot contributions paint
    // above it — and every laid-out member records a hit rect, so an overlay
    // without a negative zIndex swallows every wheel scroll and click (the
    // scroll/cursor input death). zIndex changes paint and hit order only,
    // never layout: the emblem shows through cells no opaque content covers.
    // right={5} clears the vertical scrollbar (sits at right={2}) with a 2-col gap.
    if (opts.watermark !== false) {
      const stop = context.ui.slot({
        prepend: "app",
        render: () => {
          const seal = context.theme.text.muted
          return (
            <box position="absolute" top={0} left={0} width="100%" height="100%" zIndex={-1}>
              <box position="absolute" top={1} right={5}>
                {BUNKER.map((line) => (
                  <text fg={seal} wrapMode="none">
                    {line}
                  </text>
                ))}
              </box>
            </box>
          )
        },
      })
      if (typeof stop === "function") cleanups.push(stop)
    }

    // Boot splash overlay: full-screen opaque field on top of every host
    // layer (positive zIndex, unlike the watermark's -1), so the chat, prompt
    // and footer are fully hidden while it runs. Mounting is signal-driven;
    // unmounting at the end of the animation is what "pops" the chat back up.
    // Registered unconditionally so /yoha can replay it even when the startup
    // splash is disabled via opts.splash.
    {
      const stop = context.ui.slot({
        append: "app",
        render: () => (
          <>
            <Show when={opts.sounds !== false}>
              <SoundsJukebox
                context={context}
                devtools={cliPrefs.devtools}
                splashVisible={splashVisible}
                open={menuOpen}
                toggleOpen={toggleMenu}
                close={closeMenu}
                folder={activeFolder}
                tracks={tracks}
                scanError={scanError}
                cursor={cursor}
                setCursor={setCursor}
                moveCursor={moveCursor}
                currentTrack={currentTrack}
                loadingPath={loadingPath}
                playMode={playMode}
                volume={musicVolume}
                muted={muted}
                onSelectTrack={(track) => void toggleTrack(track)}
                onStop={() => stopMusic()}
                onToggleMode={togglePlayMode}
                onVolume={adjustVolume}
                onToggleMute={toggleMute}
                onPickFolder={() => void pickFolder()}
              />
            </Show>
            <Show when={splashVisible()}>
              <Splash
                onClose={() => {
                  playSound("bootDone")
                  setSplashVisible(false)
                }}
              />
            </Show>
          </>
        ),
      })
      if (typeof stop === "function") cleanups.push(stop)
    }

    // -----------------------------------------------------------------------
    // Animated NieR pixel-art sprite stage state & OpenCode event hooks.
    // Default palette is "color"; click the stage or run /sprites to switch
    // live between color, mono, off, or run a live move demo (/sprites demo).
    // -----------------------------------------------------------------------
    const defaultSpriteStyle: SpriteStyle =
      opts.sprites === false
        ? "off"
        : opts.sprites === "mono" || opts.sprites === "color" || opts.sprites === "off"
          ? opts.sprites
          : "color"
    const [spriteStore, updateSpriteStore] = context.storage.store("nier-sprites", {
      initial: { style: defaultSpriteStyle },
    })
    const spriteStyle = createMemo<SpriteStyle>(() => {
      if (opts.sprites === false) return "off"
      const s = spriteStore.style
      return s === "color" || s === "mono" || s === "off" ? s : defaultSpriteStyle
    })
    const [sessionFlash, setSessionFlash] = createSignal<
      { sessionID?: string; kind: "victory" | "error"; until: number } | undefined
    >(undefined)
    const [toolPulse, setToolPulse] = createSignal<{ sessionID?: string; until: number } | undefined>(
      undefined,
    )
    const [demoState, setDemoState] = createSignal<SpriteState | undefined>(undefined)

    let flashTimer: ReturnType<typeof setTimeout> | undefined
    let pulseTimer: ReturnType<typeof setTimeout> | undefined
    let demoTimer: ReturnType<typeof setInterval> | undefined

    const triggerFlash = (sid: string | undefined, kind: "victory" | "error", ms: number) => {
      if (flashTimer) clearTimeout(flashTimer)
      setSessionFlash({ sessionID: sid, kind, until: Date.now() + ms })
      flashTimer = setTimeout(() => {
        setSessionFlash(undefined)
        flashTimer = undefined
      }, ms)
    }

    const triggerToolPulse = (sid: string | undefined, ms = 1800) => {
      if (pulseTimer) clearTimeout(pulseTimer)
      setToolPulse({ sessionID: sid, until: Date.now() + ms })
      pulseTimer = setTimeout(() => {
        setToolPulse(undefined)
        pulseTimer = undefined
      }, ms)
    }

    const setSpriteStyle = async (next: SpriteStyle, announce = true) => {
      playSound("menuSelect", 0.3)
      await updateSpriteStore((draft) => {
        draft.style = next
      }).catch(() => {})
      if (announce) {
        const label =
          next === "color" ? "Full Color" : next === "mono" ? "Mono + Red" : "Off"
        context.ui.toast.show({ title: "YoRHa Sprites", message: `Style: ${label}`, duration: 2000 })
      }
    }

    const toggleSpritePalette = () => {
      const next: SpriteStyle = spriteStyle() === "color" ? "mono" : "color"
      void setSpriteStyle(next, true)
    }

    const runSpriteDemo = () => {
      if (demoTimer) {
        clearInterval(demoTimer)
        demoTimer = undefined
      }
      if (spriteStyle() === "off") void setSpriteStyle("color", false)
      const seq: SpriteState[] = ["thinking", "tools", "subagents", "alert", "victory", "error"]
      let idx = 0
      setDemoState(seq[0])
      context.ui.toast.show({
        title: "YoRHa Sprites Demo",
        message: "Playing: thinking → tools → subagents → alert → victory → error",
        duration: 3000,
      })
      demoTimer = setInterval(() => {
        idx++
        if (idx >= seq.length) {
          if (demoTimer) clearInterval(demoTimer)
          demoTimer = undefined
          setDemoState(undefined)
        } else {
          setDemoState(seq[idx])
        }
      }, 2400)
    }

    const eventData: any = context.data
    if (typeof eventData?.on === "function") {
      const unsubs = [
        eventData.on("session.execution.started", (ev: any) => {
          const sid = ev?.data?.sessionID ?? ev?.sessionID
          if (sessionFlash()?.sessionID === sid) {
            if (flashTimer) clearTimeout(flashTimer)
            setSessionFlash(undefined)
          }
        }),
        eventData.on("session.execution.succeeded", (ev: any) => {
          triggerFlash(ev?.data?.sessionID ?? ev?.sessionID, "victory", 3600)
        }),
        eventData.on("session.execution.failed", (ev: any) => {
          triggerFlash(ev?.data?.sessionID ?? ev?.sessionID, "error", 2800)
        }),
        eventData.on("session.tool.input.started", (ev: any) => {
          triggerToolPulse(ev?.data?.sessionID ?? ev?.sessionID, 1800)
        }),
        eventData.on("session.shell.started", (ev: any) => {
          triggerToolPulse(ev?.data?.sessionID ?? ev?.sessionID, 2000)
        }),
      ]
      for (const u of unsubs) {
        if (typeof u === "function") cleanups.push(u)
      }
    }
    cleanups.push(() => {
      if (flashTimer) clearTimeout(flashTimer)
      if (pulseTimer) clearTimeout(pulseTimer)
      if (demoTimer) clearInterval(demoTimer)
    })

    // Prompt footer takeover: this replace suppresses the built-in footer's
    // append claim at the same path (ancestor/takeover wins regardless of
    // enable order) and every slot nested under prompt.footer. See NierFooter.
    if (opts.hpbar !== false) {
      const stop = context.ui.slot({
        replace: "prompt.footer",
        render: (input) => (
          <NierFooter
            context={context}
            input={input}
            spriteStyle={spriteStyle}
            onToggleSpriteStyle={toggleSpritePalette}
            sessionFlash={sessionFlash}
            toolPulse={toolPulse}
            demoState={demoState}
          />
        ),
      })
      if (typeof stop === "function") cleanups.push(stop)
    }

    // Fenced code renders as a dark embedded screen; agent-produced headings
    // get the SETTINGS-style dark band. The band rides the host's live
    // SyntaxStyle instances, so it is re-applied (WeakSet-guarded) whenever a
    // theme switch hands us a fresh instance.
    if (opts.panels !== false) {
      let darkStyle: any
      const banded = new WeakSet<object>()
      const bandHeadings = (shared: any) => {
        // Code panels keep the syntax colors authored in DARK_SYNTAX (its
        // markup.heading already equals HEAD_BAND); only the markdown
        // surface gets the band and the emphasis clearing.
        if (!shared || banded.has(shared) || shared === darkStyle) return
        let touched = false
        for (const name of (shared.getRegisteredNames() ?? []) as string[]) {
          if (/heading/i.test(name)) {
            shared.registerStyle(name, HEAD_BAND)
            touched = true
          } else if (/emphasis|italic/i.test(name)) {
            shared.registerStyle(name, EMPHASIS_PLAIN)
            touched = true
          }
        }
        // Clear the code scopes on the same mutation: undefined attributes
        // show through from earlier names, so heading bands pass their colors
        // onto code spans inside headings and body code stays plain
        // (see CODE_PLAIN_SCOPES).
        for (const name of CODE_PLAIN_SCOPES) {
          shared.registerStyle(name, {})
          touched = true
        }
        if (touched) banded.add(shared)
      }
      const renderPanel = (_block: any, cx: any) => {
        try {
          const shared = cx.syntaxStyle
          bandHeadings(shared)
          if (!darkStyle) {
            darkStyle = shared.constructor.fromStyles(DARK_SYNTAX, context.renderer.nativeScene)
          }
          const node = cx.defaultRender()
          if (!node) return undefined
          node.syntaxStyle = darkStyle
          node.fg = PANEL_FG
          node.bg = PANEL_BG
          node.paddingLeft = 2
          node.paddingRight = 2
          node.paddingTop = 1
          node.paddingBottom = 1
          return node
        } catch {
          return cx.defaultRender() ?? undefined
        }
      }
      for (const lang of FILETYPES) {
        const unregister = context.markdown.registerCodeBlockRenderer(lang, renderPanel)
        if (typeof unregister === "function") cleanups.push(unregister)
      }

      // The plugin API only exposes a SyntaxStyle through the code-block
      // renderer's context, so piggybacking alone would band headings only
      // after the first fenced code block renders — a session that shows
      // headings before any code (or contains no code at all) would never
      // get the band. Discover the host's live instances straight from the
      // scene graph instead (MarkdownRenderable._syntaxStyle is a private
      // field, so it is read structurally rather than through the API) and
      // re-scan slowly to pick up fresh instances after theme switches or
      // plugin reloads.
      const bandFromScene = () => {
        const root: any = (context.renderer as any)?.root
        if (!root) return
        const seen = new WeakSet<object>()
        const stack: any[] = [root]
        while (stack.length > 0) {
          const node = stack.pop()
          if (!node || typeof node !== "object" || seen.has(node)) continue
          seen.add(node)
          const style = node._syntaxStyle
          if (style && typeof style.getRegisteredNames === "function") bandHeadings(style)
          const kids = node._childrenInLayoutOrder
          if (Array.isArray(kids)) {
            for (let i = 0; i < kids.length; i++) stack.push(kids[i])
          }
        }
      }
      bandFromScene()
      const scan = setInterval(bandFromScene, 1000)
      cleanups.push(() => clearInterval(scan))
    }

    const layer = context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "nier.splash",
          title: "YoRHa: show boot splash",
          group: "YoRHa",
          palette: true,
          slash: { name: "yoha", aliases: ["nier-splash"], arguments: false },
          enabled: () => true,
          run: async () => {
            closeMenu(true)
            playSound("yoha")
            showSplash()
          },
        },
        {
          id: "nier.sounds",
          title: "YoRHa: open Sounds jukebox",
          group: "YoRHa",
          palette: true,
          slash: { name: "sounds", aliases: ["music", "jukebox"], arguments: true },
          enabled: () => opts.sounds !== false,
          run: async (input) => {
            const arg = typeof input === "string" ? input.trim() : ""
            if (arg) await setFolderAndOpen(arg)
            else toggleMenu()
          },
        },
        {
          id: "nier.sprites",
          title: "YoRHa: switch footer sprites (color / mono / off / demo)",
          group: "YoRHa",
          palette: true,
          slash: { name: "sprites", aliases: ["nier-sprites", "diorama"], arguments: true },
          enabled: () => opts.hpbar !== false && opts.sprites !== false,
          run: async (input) => {
            const arg = typeof input === "string" ? input.trim().toLowerCase() : ""
            if (arg === "demo") {
              runSpriteDemo()
              return
            }
            if (arg === "color" || arg === "mono" || arg === "off") {
              await setSpriteStyle(arg, true)
              return
            }
            const cur = spriteStyle()
            const next: SpriteStyle = cur === "color" ? "mono" : cur === "mono" ? "off" : "color"
            await setSpriteStyle(next, true)
          },
        },
      ],
    }))
    if (typeof layer === "function") cleanups.push(layer)

    if (opts.sounds !== false) {
      const soundsLayer = context.keymap.layer(() => ({
        mode: "nier-sounds",
        priority: 100,
        enabled: () => menuOpen(),
        commands: [
          {
            id: "nier.sounds.up",
            title: "Previous track",
            group: "YoRHa Sounds",
            bind: "up,k",
            run: () => moveCursor(-1),
          },
          {
            id: "nier.sounds.down",
            title: "Next track",
            group: "YoRHa Sounds",
            bind: "down,j",
            run: () => moveCursor(1),
          },
          {
            id: "nier.sounds.pageup",
            title: "Page up",
            group: "YoRHa Sounds",
            bind: "pageup",
            run: () => moveCursor(-8),
          },
          {
            id: "nier.sounds.pagedown",
            title: "Page down",
            group: "YoRHa Sounds",
            bind: "pagedown",
            run: () => moveCursor(8),
          },
          {
            id: "nier.sounds.home",
            title: "First track",
            group: "YoRHa Sounds",
            bind: "home",
            run: () => {
              if (tracks().length > 0 && cursor() !== 0) {
                setCursor(0)
                playSound("menuMove", 0.3)
              }
            },
          },
          {
            id: "nier.sounds.end",
            title: "Last track",
            group: "YoRHa Sounds",
            bind: "end",
            run: () => {
              const last = tracks().length - 1
              if (last >= 0 && cursor() !== last) {
                setCursor(last)
                playSound("menuMove", 0.3)
              }
            },
          },
          {
            id: "nier.sounds.play",
            title: "Play / stop selected track",
            group: "YoRHa Sounds",
            bind: "return",
            run: () => {
              const list = tracks()
              if (list.length === 0) {
                void pickFolder()
                return
              }
              const track = list[cursor()]
              if (track) void toggleTrack(track)
            },
          },
          {
            id: "nier.sounds.stop",
            title: "Stop playback",
            group: "YoRHa Sounds",
            bind: "space",
            run: () => {
              if (currentTrack() || loadingPath()) stopMusic()
              else {
                const track = tracks()[cursor()]
                if (track) void toggleTrack(track)
              }
            },
          },
          {
            id: "nier.sounds.voldown",
            title: "Volume down",
            group: "YoRHa Sounds",
            bind: "left,-",
            run: () => adjustVolume(-0.05),
          },
          {
            id: "nier.sounds.volup",
            title: "Volume up",
            group: "YoRHa Sounds",
            bind: "right,+,=",
            run: () => adjustVolume(0.05),
          },
          {
            id: "nier.sounds.next",
            title: "Next track",
            group: "YoRHa Sounds",
            bind: "n",
            run: () => stepTrack(1),
          },
          {
            id: "nier.sounds.prev",
            title: "Previous track",
            group: "YoRHa Sounds",
            bind: "p",
            run: () => stepTrack(-1),
          },
          {
            id: "nier.sounds.mode",
            title: "Toggle auto-next / loop one",
            group: "YoRHa Sounds",
            bind: "r",
            run: () => togglePlayMode(),
          },
          {
            id: "nier.sounds.mute",
            title: "Toggle mute",
            group: "YoRHa Sounds",
            bind: "m",
            run: () => toggleMute(),
          },
          {
            id: "nier.sounds.folder",
            title: "Choose music folder",
            group: "YoRHa Sounds",
            bind: "f",
            run: () => void pickFolder(),
          },
          {
            id: "nier.sounds.close",
            title: "Close Sounds menu",
            group: "YoRHa Sounds",
            bind: "escape",
            run: () => closeMenu(),
          },
        ],
      }))
      if (typeof soundsLayer === "function") cleanups.push(soundsLayer)
    }

    return () => {
      for (const fn of cleanups) fn()
    }
  },
})
