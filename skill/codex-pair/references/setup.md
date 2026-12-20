# Setup and troubleshooting

Full install steps are in the repository README: https://github.com/ranbirdaefler/codex-pair

## Quick setup (Claude Desktop, Windows or macOS)

1. **Codex CLI.** Run `npm i -g @openai/codex` (or use OpenAI's installer). Then run `codex login` and sign in with a ChatGPT account whose plan includes Codex. Check with `codex login status`.
2. **Model (optional).** Run `codex` once, choose a model in the `/model` menu and quit. Or set the model in the extension settings.
3. **Extension.** Double-click `codex-pair-bridge.mcpb`. Alternatively, in Claude Desktop go to Settings > Desktop app > Extensions > Manage > Advanced settings > Install Extension… Leave the settings at their defaults.
4. **Restart Claude Desktop.** In a chat, say "check the Astra bridge"; Claude calls `astra_status`.
5. **Skill.** Upload `codex-pair-skill.zip` on the Plugins page (Add > Upload plugin).

The tools work while Claude Desktop is open on the computer, including from chats started on another device linked to it.

## Where things are
- Run folders: `~/.codex-pair/runs/<time>-<mode>-<id>/` holding prompt.md, events.jsonl, progress.log, final.md, stderr.log, meta.json, and diff.patch for builds (on Windows `~` is `%USERPROFILE%`)
- Live log: `~/.codex-pair/live.log`. Watch it with `astra_monitor`, or with `Get-Content -LiteralPath $env:USERPROFILE\.codex-pair\live.log -Encoding UTF8 -Tail 40 -Wait` (Windows) / `tail -f ~/.codex-pair/live.log` (macOS, Linux)
- Read-only jobs with no `cwd` run in `~/.codex-pair/scratch`

## Troubleshooting
- **"Codex CLI not found":** run `where.exe codex` (Windows) or `which codex` (macOS) and paste that path into the extension's "Codex CLI path" setting.
- **"Not logged in":** run `codex login` in a terminal.
- **"git is not available":** install Git (Git for Windows on Windows) and restart Claude Desktop.
- **Codex sandbox errors on Windows:** run `codex doctor` and follow what it says.
- **Tools missing in the chat:** check that Claude Desktop is open and the extension is enabled. Logs are under `%APPDATA%\Claude\logs` (Windows) or `~/Library/Logs/Claude` (macOS), in the mcp*.log files.
- **An effort value is rejected:** the model doesn't support that level; use one it lists.

## Claude Code (terminal)
- **Same bridge.** A `.mcpb` file is a zip. Unzip it to a folder, then run `claude mcp add --scope user codex-pair -- node <folder>/server/index.mjs`. Copy the `codex-pair` skill folder to `~/.claude/skills/`. On macOS the bridge finds `codex` in `/opt/homebrew/bin` or the npm global bin automatically.
- **Settings as environment variables:** `CODEX_PAIR_CODEX_PATH`, `CODEX_PAIR_MODEL`, `CODEX_PAIR_REVIEW_EFFORT`, `CODEX_PAIR_BUILD_EFFORT`, `CODEX_PAIR_HOME`. Pass them with `claude mcp add ... -e NAME=value`.
- **Multi-agent setups.** Use the same routing. A Claude planner sends plans to Astra `critique` acting as supervisor, the builder follows the routing table, and the reviewer is always the other model.
- **OpenAI's own plugin** works alongside the bridge: `/plugin marketplace add openai/codex-plugin-cc`, `/plugin install codex@openai-codex`, then `/codex:review`, `/codex:adversarial-review`, `/codex:rescue`.

### Raw `codex exec` templates (Bash), for when the bridge isn't registered
Read-only, with web search, brief from a file:
```
codex --search exec --json -o out.md -s read-only -C <dir> --skip-git-repo-check -c model_reasoning_effort=medium - < brief.md
```
Build (clean git repo):
```
codex exec --json -o out.md -s workspace-write -C <repo> -c model_reasoning_effort=high - < brief.md
```
Continue a session:
```
codex exec --json -o out2.md -s read-only -C <dir> --skip-git-repo-check resume <session-id> - < followup.md
```
`--search` goes before `exec`. Never use `--dangerously-bypass-approvals-and-sandbox`.
