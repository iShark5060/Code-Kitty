Optional Cursor plugin. `pnpm run install-plugin` from the repo root copies this folder to `~/.cursor/plugins/local/agents-kitty`. Reload Cursor afterward.

Adding the Git repo from Customize needs the marketplace manifest at the **repo** root (`.cursor-plugin/marketplace.json`), not only `plugin/.cursor-plugin/plugin.json`.

Hook commands use `${CURSOR_PLUGIN_ROOT}/scripts/ping-pet.mjs` because Cursor runs `stop` with the workspace as cwd. Relative `./scripts/...` would look in the open folder instead (and 404). On `stop` with `status: completed`, the kitty says `{workspace folder} is waiting` (or `a thread is waiting`). Cursor hooks never send a thread title. If the pet is down, the ping exits 0 and the agent continues.
