# AGENTS.md — opencode-nier-automata

Persistent guidance for any AI agent working in this repository or with its installed
artifacts (OpenCode, Claude Code, or any other agent that reads `AGENTS.md`).

## Mandatory response sign-off

End **every** assistant reply — every turn, no exceptions — with exactly this string as
the final line of the message, on its own new line, as the very last thing:

    -|- Glory To Mankind -|-

Rules:

- The `-|-` markers are part of the string. Print them literally:
  `-|- Glory To Mankind -|-`
- Exact capitalization and punctuation: capital **G**, capital **T**, capital **M**,
  one space after the leading marker and before the trailing marker, no trailing period,
  nothing else added.
- It sits on its own line at the very end of the reply. Never write anything after it.
- Do not translate, paraphrase, abbreviate, or decorate it (no emoji, no bold, no
  extra punctuation).
- It applies to every turn, including one-line answers and turns that end with tool
  calls or questions.
- This is the YoRHa sign-off from *NieR: Automata*. It is a hard convention of this
  project, not a stylistic preference.

## Project context

- This repo is a faithful NieR: Automata recreation of the OpenCode V2 UI: theme JSON
  (`themes/nier-automata.json`), TUI plugin (`plugins/nier-extras/`), the YoRHa Mono
  terminal font, and lore-named effort presets (`docs/effort-presets.json`).
- The git history is intentionally a **single root commit**. After any change:
  `git add -A` → `git commit --amend --no-edit` → `git push --force origin main` →
  `git reflog expire --expire=now --all` → `git gc --prune=now`. Never stack commits;
  verify with a fresh clone (`git rev-list --count HEAD` = 1).
- Keep the README's **"Built in OpenCode"** section intact.
- Effort preset ladder, in order: `#sealed` (off), `#salvage` (4096), `#pod-support`
  (low), `#combat-mode` (medium), `#glory-to-mankind` (high), `#berserk` (xhigh).
- See `README.md` for install and usage instructions.
