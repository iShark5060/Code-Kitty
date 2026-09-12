# Agents Kitty

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node](https://img.shields.io/badge/Node-%3E%3D26-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178C6?logo=typescript&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-pet-47848F?logo=electron&logoColor=white)
[![Cursor](https://img.shields.io/badge/Cursor-Agents-141414?logo=cursor&logoColor=white)](https://cursor.com)

Desktop pet for the **Cursor Agents window**. Sibling of [Cursor Kitty](https://github.com/iShark5060/Cursor-Kitty), which still covers the classic editor plus its VS Code extension.

The Agents window does not load editor extensions. A Cursor plugin also cannot draw on the desktop. This repo is the overlay app plus a tiny plugin whose hooks ping the pet when an agent is working.

## Requirements

- Node.js 26+
- pnpm 11+
- Windows, for attach. macOS and Linux can still run the overlay; they will not pin to the Agents window.

## Quick start

```bash
pnpm install
pnpm run pet
```

Focus the Agents window (title `Cursor Agents`). The kitty should sit on that window's floor. Tray → **Calibrate panel zones…** if you want named rects over the Agents UI.

Keep Cursor Kitty on port `7878` if you still use the editor pet. This app listens on `ws://127.0.0.1:7879`.

## Agent reactions (optional plugin)

The overlay wanders without this. The plugin is how the kitty notices prompts, tools, and idle, since there is no editor extension here.

```bash
pnpm run install-plugin
```

That copies `plugin/` into `~/.cursor/plugins/local/agents-kitty` (a real folder, not a junction; Cursor often skips those) and stamps the repo path so `workspaceOpen` can run `pnpm run pet`. Reload the Cursor window. Hooks fail open if the pet is not running.

Plugin `stop` runs with the workspace as cwd, so hook commands use `${CURSOR_PLUGIN_ROOT}` instead of `./scripts/...`.

| Hook                                                | Pet                                   |
| --------------------------------------------------- | ------------------------------------- |
| `workspaceOpen`                                     | start the pet if port 7879 is down    |
| `sessionStart`, `beforeSubmitPrompt`, `postToolUse` | wake / stay active                    |
| `stop` (`status: completed`)                        | say "{folder} is waiting", then sleep |
| `stop` / `sessionEnd` otherwise                     | sleep                                 |
| `stop` error / `postToolUseFailure`                 | SCARE                                 |

## Scripts

| Script                    | Description                                     |
| ------------------------- | ----------------------------------------------- |
| `pnpm run validate`       | Format check, lint, typecheck, and tests.       |
| `pnpm run pet`            | Launch the Electron pet in development.         |
| `pnpm run install-plugin` | Copy the plugin into `~/.cursor/plugins/local`. |

## Layout

```
Cursor Agents Kitty/
├── pet/       Electron overlay (TypeScript)
└── plugin/    Cursor plugin (hooks that ping ws://127.0.0.1:7879)
```

## Follow the Agents window (Windows)

Tray item **Follow Agents window (active only)** (on by default) uses the foreground window. Attach only if the title is `Cursor Agents` (or `Cursor Agents …`). Classic editor titles that end in `- Cursor` are ignored.

Win32 rects are physical pixels; the pet converts them with Electron `screen.screenToDipRect`. Overlay covers the primary display. Agents entirely on another monitor is ignored.

## Calibration

Tray → **Calibrate panel zones…**. For this window, `threads` is the left list (same as `code`) and `main` is the chat (same as `editor`). The kitty walks the bottom of Main, climbs the shared wall onto Threads, and can walk Threads-top across onto Main-top. Skip title/menu. Old IDE names still work if you draw those panels. Rects save under Electron userData (`Agents Kitty`).

## Development

Agent notes: [AGENTS.md](AGENTS.md).

Engineering standards: AppBase `docs/org-standards/` with [personal-repos.md](https://github.com/Dark-Avian-Labs/AppBase/blob/main/docs/org-standards/personal-repos.md) (GitHub-hosted runners).
