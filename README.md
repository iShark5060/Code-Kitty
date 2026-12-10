# Agents Kitty

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)
![Node](https://img.shields.io/badge/Node-%3E%3D26-339933?logo=node.js&logoColor=white&style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178C6?logo=typescript&logoColor=white&style=flat-square)
![Electron](https://img.shields.io/badge/Electron-pet-47848F?logo=electron&logoColor=white&style=flat-square)
[![Cursor](https://img.shields.io/badge/Cursor-Agents-141414?logo=cursor&logoColor=white&style=flat-square)](https://cursor.com)

A desktop kitty that follows a Windows app you pick. It started on the Cursor Agents window. Sibling of [Cursor Kitty](https://github.com/iShark5060/Cursor-Kitty), which still covers the classic editor.

The overlay is an Electron app. Tray → **App** chooses the process. An optional Cursor plugin can still ping the pet when an agent is working.

```bash
pnpm install
pnpm run pet
```

Tray → **App** and pick a process. The kitty follows that process name, so the next launch of the same app still matches. Focus that app. Tray → **Calibrate panel zones…** to draw `sidebar`, `chatbox`, and `agent`. A zone named `title` is the top band the kitty stays off, and you can skip it.

Keep Cursor Kitty on port `7878` if you still use the editor pet. This app listens on `ws://127.0.0.1:7879`. Attach is Windows-only. macOS and Linux can still run the overlay; they will not pin to the window.

## Agent reactions (optional plugin)

The overlay wanders without this. The plugin is how the kitty notices prompts, tools, and idle.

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

## Follow an app (Windows)

Tray → **App** lists visible windows by process name. The choice is saved in Electron userData as `attach-target.json`. **Follow selected app (active only)** (on by default) shows the kitty only while a window of that process is in front.

Win32 rects are physical pixels; the pet converts them with Electron `screen.screenToDipRect`. Overlay covers the primary display. A window entirely on another monitor is ignored.

## Calibration

Tray → **Calibrate panel zones…**. Draw `sidebar`, `chatbox`, and `agent`. `title` is optional and marks the top band to stay off. Those names use the existing walk loops: sidebar is the left ledge, chatbox is the floor, agent is the agent panel. Older names `threads`, `main`, `code`, `editor`, `terminal`, and `tabs` still work. Rects save under Electron userData (`Agents Kitty`).
