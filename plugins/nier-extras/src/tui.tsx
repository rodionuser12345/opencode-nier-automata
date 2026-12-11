import { createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { Plugin } from "@opencode/plugin/tui"
import { setupAudio } from "@opentui/core"
import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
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

const ROUNDEL = [".-.", "(o)", "'-'"]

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
          <span fg={WHITE}>LOADING</span>
          <span fg={CREAM}> - BOOTING SYSTEM..</span>
          <span fg={GRAY}>{" ".repeat(COLS - 25 - ROUNDEL[0].length) + ROUNDEL[0]}</span>
        </text>
        <text fg={GRAY}>{right(ROUNDEL[1])}</text>
        <text fg={GRAY}>{right(ROUNDEL[2])}</text>
        <text>{" "}</text>
        <text>
          <span fg={GRAY}>{"  POD 042 // BUNKER 13 // TOWER UPLINK: "}</span>
          <span fg={CREAM}>[SYNCED]</span>
        </text>
        <text>
          <span fg={GRAY}>{"  ["}</span>
          <span fg={CREAM}>{"#".repeat(view().filled)}</span>
          <span fg={INK}>{"-".repeat(BAR - view().filled)}</span>
          <span fg={GRAY}>{"]"}</span>
          <span fg={CREAM}>{" " + view().pct + "%"}</span>
        </text>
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
// Prompt footer takeover: replace "prompt.footer" so the token counter's slot
// is ours. The host's footer row is a space-between box and the slot boundary
// flattens (PluginBoundary renders a fragment), so this claim's boxes become
// the row's children directly: location/interrupt on the left, the YoRHa HP
// bar and status on the right. The bar reverses the token math — fill =
// REMAINING context — drawn as full blocks over a bottom-half baseline, the
// game's bar-over-thin-line look, in the active theme's own ink. Red below the
// low-HP threshold, like the real HUD.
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

  // The HP bar: fill = remaining context (reversed), full blocks over a
  // bottom-half baseline. Red below the low-HP threshold, like the game.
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
      push(
        <text wrapMode="none" flexShrink={0}>
          <span fg={bar.fill}>{"█".repeat(bar.filled)}</span>
          <span fg={theme.text.muted}>{"▄".repeat(HP_CELLS - bar.filled)}</span>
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
      } else if (command && dims().width >= 96) {
        push(<text fg={theme.text.muted} wrapMode="none" flexShrink={0}>{`${command} commands`}</text>)
      }
    }
    return nodes
  })

  const spinnerColor = () => (theme as any).border?.base ?? theme.text.muted

  return (
    <>
      <Show when={running()}>
        <box flexDirection="row" gap={1} flexGrow={1} flexShrink={1} minWidth={0}>
          <spinner color={spinnerColor()} frames={SPINNER_FRAMES} interval={80} />
          <text wrapMode="none" truncate>
            <span fg={theme.text.muted}>esc </span>
            <span fg={theme.text.base}>to interrupt</span>
          </text>
        </box>
      </Show>
      <Show when={!running()} fallback={<text />}>
        <box flexGrow={1} flexShrink={1} minWidth={0}>
          <text fg={theme.text.muted} wrapMode="none" truncate>
            {locationLabel() ?? ""}
          </text>
        </box>
      </Show>
      <Show when={mode() === "shell"}>
        <text fg={theme.text.base} wrapMode="none" flexShrink={0}>
          esc{" "}
          <span fg={theme.text.muted}>{dims().width < 44 ? "shell" : "exit shell mode"}</span>
        </text>
      </Show>
      <Show when={mode() !== "shell"}>
        <box flexDirection="row" flexShrink={0}>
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
    }
    const cleanups: Array<() => void> = []

    // -----------------------------------------------------------------------
    // Custom attention sounds. The built-in events are remapped by cli.json
    // (attention.sounds); the two below have no schema slot, so they play
    // through a private OpenTUI audio instance. The sound on/off switch and
    // the volume mirror the cli.json attention block (best-effort read;
    // silent fallback: on at 0.5). Load failures degrade to silence, exactly
    // like the host's attention player.
    // -----------------------------------------------------------------------
    const attentionPrefs = (() => {
      try {
        const raw = JSON.parse(readFileSync(join(homedir(), ".config", "opencode", "cli.json"), "utf8"))
        const a = raw?.attention ?? {}
        const volume = typeof a.volume === "number" && a.volume > 0 && a.volume <= 1 ? a.volume : 0.5
        return { sound: a.sound !== false, volume }
      } catch {
        return { sound: true, volume: 0.5 }
      }
    })()
    let audio: any
    const soundIds = new Map<keyof typeof SOUNDS, number>()
    if (attentionPrefs.sound) {
      try {
        audio = setupAudio()
        for (const key of Object.keys(SOUNDS) as Array<keyof typeof SOUNDS>) {
          audio
            .loadSoundFile(fileURLToPath(SOUNDS[key]))
            .then((id: number) => soundIds.set(key, id))
            .catch((err: unknown) => console.debug("nier-extras: sound preload failed", err))
        }
      } catch (err) {
        console.debug("nier-extras: audio unavailable", err)
      }
    }
    const playSound = (key: keyof typeof SOUNDS) => {
      const id = soundIds.get(key)
      if (id === undefined) return
      try {
        if (!audio.isStarted() && !audio.start()) return
        audio.play(id, { volume: attentionPrefs.volume })
      } catch (err) {
        console.debug("nier-extras: sound playback failed", err)
      }
    }
    cleanups.push(() => {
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
        render: () => <text fg={context.theme.text.muted}>[ YoRHa ]</text>,
      })
      if (typeof stop === "function") cleanups.push(stop)
    }

    // YoRHa Bunker backdrop: a full-screen image sorted beneath the host UI.
    // prepend alone is NOT enough to sit under content: the "app" slot itself
    // is mounted after the host's content box, so slot contributions paint
    // above it — and every laid-out member records a hit rect, so an overlay
    // without a negative zIndex swallows every wheel scroll and click (the
    // scroll/cursor input death). zIndex changes paint and hit order only,
    // never layout: the image keeps its geometry and shows through cells no
    // opaque content covers. The corner roundel rides along in the overlay.
    if (opts.watermark !== false) {
      const stop = context.ui.slot({
        prepend: "app",
        render: () => {
          const seal = context.theme.text.muted
          return (
            <box position="absolute" top={0} left={0} width="100%" height="100%" zIndex={-1}>
              <box position="absolute" top={1} right={2}>
                <text fg={seal}>{ROUNDEL[0]}</text>
                <text fg={seal}>{ROUNDEL[1]}</text>
                <text fg={seal}>{ROUNDEL[2]}</text>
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
          <Show when={splashVisible()}>
            <Splash
              onClose={() => {
                playSound("bootDone")
                setSplashVisible(false)
              }}
            />
          </Show>
        ),
      })
      if (typeof stop === "function") cleanups.push(stop)
    }

    // Prompt footer takeover: this replace suppresses the built-in footer's
    // append claim at the same path (ancestor/takeover wins regardless of
    // enable order) and every slot nested under prompt.footer. See NierFooter.
    if (opts.hpbar !== false) {
      const stop = context.ui.slot({
        replace: "prompt.footer",
        render: (input) => <NierFooter context={context} input={input} />,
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
            playSound("yoha")
            showSplash()
          },
        },
      ],
    }))
    if (typeof layer === "function") cleanups.push(layer)

    return () => {
      for (const fn of cleanups) fn()
    }
  },
})
