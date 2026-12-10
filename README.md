# Code Kitty

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)
![Node](https://img.shields.io/badge/Node-%3E%3D26-339933?logo=node.js&logoColor=white&style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178C6?logo=typescript&logoColor=white&style=flat-square)
![Electron](https://img.shields.io/badge/Electron-pet-47848F?logo=electron&logoColor=white&style=flat-square)

A desktop kitty that follows a Windows app you pick. Sibling of [Cursor Kitty](https://github.com/iShark5060/Cursor-Kitty), which still covers the classic editor.

```bash
pnpm install
pnpm run pet
```

Tray → **App** and pick a process. The kitty follows that process name, so the next launch of the same app still matches. Focus that app, then Tray → **Calibrate panel zones…** and draw `sidebar`, `chatbox`, and `agent`. A zone named `title` is the top band the kitty stays off. You can skip it.

This app listens on `ws://127.0.0.1:7879`. Cursor Kitty uses `7878`, so both can run at once. Attach is Windows-only. macOS and Linux can still run the overlay. They will not pin to a window.

## Follow an app (Windows)

Tray → **App** lists visible windows by process name. The choice is saved in Electron userData as `attach-target.json`. **Follow selected app (active only)** (on by default) shows the kitty only while a window of that process is in front.

Win32 rects are physical pixels. The pet converts them with Electron `screen.screenToDipRect`. The overlay covers the primary display. A window entirely on another monitor is ignored.

The first launch copies `panel-calibration.json` and `attach-target.json` out of the old `Agents Kitty` userData folder when those files are not already under `Code Kitty`.

## Calibration

Tray → **Calibrate panel zones…**. Draw `sidebar`, `chatbox`, and `agent`. `title` is optional and marks the top band to stay off. Sidebar and agent are walked on the top outside edge and the bottom inside edge. Chatbox is walked on the top outside edge, 25px in from the corners. Rects save under Electron userData (`Code Kitty`).
