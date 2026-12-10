# Agents Kitty

## Org standards

CI/README/validate conventions live in AppBase `docs/org-standards/` with personal-repo overrides (`personal-repos.md`). GitHub-hosted runners, not Blacksmith. Quality gate: `pnpm run validate`. Node **26+**, pnpm **11.x**, exact `packageManager`. It does **not** follow the AppBase design system.

## Overview

pnpm workspace: Electron desktop pet (`pet/`) plus an optional Cursor plugin (`plugin/`) whose hooks ping the pet. No VS Code extension. The Agents window does not load those. See `README.md`.

## Process boundaries

The pet owns `ws://127.0.0.1:7879` and uses Electron single-instance lock. A second launch of this app exits; port already bound means another Agents Kitty is up. Cursor Kitty uses `7878`, so both can run at once. The plugin is a fail-open WebSocket client (idle/active, SCARE on tool failure). `stop` with `status: completed` also sends `say` using the workspace folder name. `workspaceOpen` starts `pnpm run pet` from the stamped repo path if `ws://127.0.0.1:7879` is down. On Windows that is `Start-Process -WindowStyle Hidden`, because Node `detached` always opens a console. Plugin hook commands must use `${CURSOR_PLUGIN_ROOT}` because `stop` runs with the workspace as cwd. Spawned Electron must not inherit `ELECTRON_RUN_AS_NODE`.

## Windows attach and panels

Attach follows the **foreground** window only, and only when its process name matches the one chosen in the tray. The choice is the process name, not a PID, and is stored in Electron `userData` as `attach-target.json`. Win32 rects are physical pixels and must be converted with Electron `screen.screenToDipRect` before renderer math. Overlay covers the **primary** display; a window entirely on another monitor is ignored. macOS/Linux have no attach.

Named zones live in Electron `userData` as `panel-calibration.json` under the **Agents Kitty** app name. `sidebar` and `agent` each have a top outside edge and a bottom inside edge, and those matching edges are one walk. `chatbox` is the top outside edge, inset 25px from its corners. `title` is an optional avoid band and is not a walk line. Overlay is click-through except while the calibration UI is open.

## Tooling

First Electron download: `pet/scripts/ensure-electron.mjs` installs over HTTP/1.1 because Node’s default `fetch` (HTTP/2) often fails on GitHub release assets (`NGHTTP2_REFUSED_STREAM`). Sprite sheets face left; the renderer mirrors for rightward motion (cells **80×64**).
