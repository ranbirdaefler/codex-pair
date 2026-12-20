<div align="center">

<img src="docs/assets/banner.png" alt="Codex Pair: Claude and Codex on one team" width="100%">

**Feel like your AI got worse this week? Put Claude and OpenAI Codex on the same team, so when one has an off day, the other catches it.**

[![Claude Desktop extension](https://img.shields.io/badge/Claude%20Desktop-extension-DE7852?style=flat-square)](#install)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-supported-DE7852?style=flat-square)](#claude-code)
[![MCP server](https://img.shields.io/badge/MCP-server-54AAD6?style=flat-square)](bridge/src/index.mjs)
[![Windows | macOS](https://img.shields.io/badge/Windows%20%7C%20macOS-supported-2b2f3a?style=flat-square)](#requirements)
[![License: MIT](https://img.shields.io/badge/license-MIT-2b2f3a?style=flat-square)](LICENSE)

[Install](#install) · [Use cases](#use-cases) · [How it works](#how-it-works) · [Troubleshooting](#troubleshooting)

</div>

---

## Why pair two models?

If you use Claude or Codex every day, you've probably had weeks where one of them feels off. The answers get lazier, the code takes shortcuts, mistakes come with more confidence, or you keep hitting limits. A lot of people suspect models get quietly "nerfed" when a provider is short on compute or watching its budget. Nobody outside the labs can confirm that, and Codex Pair doesn't need it to be true.

The fix is the same either way. Don't depend on one model. Claude and Codex come from two different companies, with different infrastructure, budgets and training, so their bad days rarely line up. Codex Pair puts both on the same task:

- 🏆 **You get the better of the two.** Each model checks the other, so a weak answer from one gets caught and improved by the other.
- 🩺 **Off days get flagged.** If one model starts cutting corners, the other one's review points it out before it reaches you.
- 🎯 **Blind spots cancel out.** Different training means different mistakes, and a model reviewing its own work tends to miss the same things twice.
- 🔁 **You're never stuck with one provider.** If Codex hits its usage limit, Claude carries on alone, and you can lean on whichever model is having the better week.

Inside your normal Claude chat, Claude can hand work to Codex (which this project calls **Astra**) for a second opinion, an attack on a plan before you build it, a review of finished work, research on how others solved the same problem, or a build in a sandbox. Claude then reports back in a short **pair card** that shows where the two agree, where they disagree, and what needs your decision.

It runs on your own computer with the Codex CLI you're already logged in to. You don't need API keys or any extra server.

> **What's "Astra"?** It's the bridge's name for whichever Codex model you run (for example GPT-6.3 Astra). Any model the Codex CLI supports works.

### What's inside

| | Piece | What it is |
|---|---|---|
| 🔌 | **Bridge** · `codex-pair-bridge.mcpb` | A one-click Claude Desktop extension (a local MCP server). It gives Claude seven tools to start, follow, continue and stop Codex jobs. |
| 📘 | **Skill** · `codex-pair-skill.zip` | The playbook Claude follows. It covers when to call Astra, how to write a brief, how to settle disagreements and how to report back to you. |

---

## How it works

```mermaid
flowchart LR
    U([You]) <--> C["Claude<br/>Desktop app or Claude Code"]
    C -- "brief + mode" --> B["Codex Pair bridge<br/>local MCP server"]
    B -- "codex exec" --> X["Codex CLI<br/>your ChatGPT login"]
    X -- "answer · diff · tokens" --> B
    B -- "result" --> C
    B -. "live log" .-> M["Live window<br/>astra_monitor"]
    B -. "every run saved" .-> R[("~/.codex-pair/runs")]
```

1. Claude writes a self-contained **brief** and picks a **mode**.
2. The bridge runs `codex exec` in the right sandbox, streams progress to a live log and saves the whole run to disk.
3. Claude works on its own half of the task while Astra runs, then reads Astra's answer (and the git diff, for builds).
4. You get a pair card and a numbered list of any decisions that need you.

### Modes

| Mode | Astra's job | Sandbox | Web search |
|---|---|:---:|:---:|
| `consult` | Second opinion on a question or proposal | read-only | off |
| `ideate` | 6–10 independent ideas, written without seeing Claude's | read-only | off |
| `critique` | Attack a plan before any work starts. Is this even the right approach? | read-only | off |
| `review` | Check finished code, results or a draft for bugs, leakage, weak baselines and bad statistics | read-only | off |
| `research` | A precedent brief with linked sources, covering what others do, the alternatives and what's still open | read-only | **on** |
| `build` | Implement the plan in a clean git repo, run the tests and report | workspace-write | off |

Web search can be switched on or off for any call.

### Precision levels

You decide how much pairing happens. Just say it in the chat ("pair at full", "solo for this one").

| Level | What happens | Good for |
|---|---|---|
| **solo** | Claude works alone | Quick edits, questions, small scripts |
| **check** *(default)* | One Astra pass where it matters most, either a plan critique *or* a review | Everyday work |
| **full** | Blind ideation, critique before building, review after, dual research on any disagreement | Anything expensive to redo, public, or going into a paper or application |

---

## Use cases

### 🧭 Pressure-test a plan before you build
> *"Pair on this. Here's my plan to move our app's login to OAuth with refresh tokens. Critique it before we start."*

Claude writes up the goal, constraints, plan and the alternatives it rejected. Astra attacks the approach itself and returns a verdict (**proceed**, **proceed with changes** or **rethink**), the major issues, and the assumptions to test first. Claude changes the plan or explains why it won't.

### 💡 Brainstorm without groupthink
> *"Duet on names and a launch plan for my side project. Full precision."*

Both models come up with ideas **blind**, so neither sees the other's list first. Then each one critiques the other's list and names its fatal flaws. You get one merged, ranked list, plus a "rejected but interesting" pile.

### 🔍 A second reviewer for code or analysis
> *"Ask Astra to review the training code in `~/projects/churn-model`. Check for data leakage and whether the baseline is fair."*

Astra reads the repo in read-only mode and returns findings with severity, location, evidence and a suggested fix. Claude checks each finding before passing it on, so you don't get false alarms.

### 🛠️ Hand off a heavy build
> *"Have Astra migrate this repo from Jest to Vitest and get the tests green."*

Claude writes the plan and acceptance criteria. Astra builds in the workspace-write sandbox inside a clean git repo. Claude then reviews the diff against the criteria. Nothing is committed, pushed or deleted without your go-ahead.

### 📚 Find out how others solved it
> *"Before we pick an evaluation metric, have both of you research what recent papers in this area report."*

In **dual research**, each model searches on its own and the two source lists are compared afterwards. You get a precedent brief with links, dates, evidence quality and a recommendation with a confidence level.

### ⚖️ Settle disagreements with evidence
When the two models disagree, Claude never averages their answers or quietly picks one. It settles the question with a test, a run or a source. If it's a judgment call, it becomes a numbered decision for you, with each side in one line.

### ✍️ Fact-check writing that matters
> *"Full precision: fact-check the claims in my cover letter. Don't touch the style."*

Astra checks factual claims only. The writing stays in your voice.

### 🧪 Watch long terminal jobs live
> *"Have Astra run the full test suite and fix the flaky tests. Open the live window."*

`astra_monitor` opens a terminal window that shows Astra's searches, commands, edits and answers as they happen.

### What a pair card looks like

> **Pair · plan critique · check**
>
> **Astra:** Refresh tokens in `localStorage` are exposed to XSS; use httpOnly cookies. *(high confidence)*
>
> **Claude:** Agree. The rest of the plan holds, and token rotation was already in scope.
>
> **Agreed:** move tokens to httpOnly cookies and add rotation tests.
>
> **Open · Your call:** session length, 7 days (fewer logins) or 24 h (safer). I'd go with 24 h plus "remember me".

📖 **More walkthroughs with complete example briefs:** [docs/use-cases.md](docs/use-cases.md)

---

## Install

### Requirements

- **Claude Desktop** on Windows or macOS, or **Claude Code** on any OS
- The **Codex CLI**, logged in with a ChatGPT account whose plan includes Codex
- **Git**, for build mode and diffs
- Node.js 18+ only if you use Claude Code or build from source (Claude Desktop ships its own Node)

### 1 · Install and log in to Codex

```bash
npm i -g @openai/codex     # needs Node.js; OpenAI's docs list other install options
codex login                # sign in with your ChatGPT account
codex login status         # should say you're logged in
```

*Optional:* run `codex`, pick a model in the `/model` menu, and quit. The bridge uses Codex's configured model unless you set one in the extension settings.

### 2 · Add the bridge to Claude Desktop

1. Download **`codex-pair-bridge.mcpb`** from the [latest release](https://github.com/ranbirdaefler/codex-pair/releases/latest).
2. Double-click it. Claude Desktop opens an install screen, where you click **Install**.
   <br><sub>If double-clicking doesn't work, go to **Settings › Desktop app › Extensions › Manage › Advanced settings › Install Extension…**, or drag the file onto the Settings window.</sub>
3. Leave the settings at their defaults and check that the extension is switched on.
4. Restart Claude Desktop.

### 3 · Add the skill

Download **`codex-pair-skill.zip`** from the [latest release](https://github.com/ranbirdaefler/codex-pair/releases/latest). In Claude, open **Plugins** in the sidebar, choose **Add › Upload plugin** and pick the zip. On older layouts, skills are under **Customize › Skills**.

### 4 · Check that it works

In a new chat, say:

> **check the Astra bridge**

Claude calls `astra_status` and confirms it found Codex and that you're logged in. Then try a real round trip:

> **Ask Astra, in one line, which model it's running as.**

<a id="claude-code"></a>
<details>
<summary><b>Claude Code setup</b> (terminal, any OS)</summary>

<br>

A `.mcpb` file is just a zip. Unpack it and register the server:

```bash
# macOS / Linux
unzip codex-pair-bridge.mcpb -d ~/.codex-pair-bridge
claude mcp add --scope user codex-pair -- node ~/.codex-pair-bridge/server/index.mjs

mkdir -p ~/.claude/skills
unzip codex-pair-skill.zip -d ~/.claude/skills
```

```powershell
# Windows (PowerShell)
Copy-Item codex-pair-bridge.mcpb bridge.zip
Expand-Archive bridge.zip "$HOME\.codex-pair-bridge"
claude mcp add --scope user codex-pair -- node "$HOME\.codex-pair-bridge\server\index.mjs"

Expand-Archive codex-pair-skill.zip "$HOME\.claude\skills"
```

Pass settings as environment variables, for example:

```bash
claude mcp add --scope user codex-pair -e CODEX_PAIR_MODEL=gpt-6.3-astra -- node ~/.codex-pair-bridge/server/index.mjs
```

On Linux, `astra_monitor` prints a `tail -f` command for you to run instead of opening a window.

</details>

### Settings

| Setting (Claude Desktop) | Environment variable | Default | What it does |
|---|---|---|---|
| Codex CLI path | `CODEX_PAIR_CODEX_PATH` | found automatically | Full path to `codex` if it isn't found |
| Model | `CODEX_PAIR_MODEL` | Codex's configured model | For example `gpt-6.3-astra` |
| Default effort for reading modes | `CODEX_PAIR_REVIEW_EFFORT` | `medium` | `low` to `max` |
| Default effort for builds | `CODEX_PAIR_BUILD_EFFORT` | `high` | `low` to `max`, or `persistent` |
| none | `CODEX_PAIR_HOME` | `~/.codex-pair` | Where runs and logs are saved |

---

## Tools

| Tool | What it does |
|---|---|
| `astra_status` | Checks that Codex is installed and logged in, and lists running jobs |
| `astra_start` | Sends a brief in one of the six modes. Waits up to `wait_seconds`, then returns the answer or a job id |
| `astra_wait` | Waits for a running job and returns its answer, or its latest progress |
| `astra_cancel` | Stops a job and the commands it started |
| `astra_jobs` | Lists recent jobs, including ones from earlier sessions |
| `pair_git_diff` | Read-only view of uncommitted changes in a repo, to review what a build did |
| `astra_monitor` | Opens a live window showing what Astra is doing |

Pass `continue_job` to `astra_start` to keep talking to the same Codex session.

---

## Safety and cost

- 🔒 **Read-only by default.** Every mode except `build` runs in Codex's read-only sandbox.
- 🌿 **Builds are reversible.** `build` only runs inside a git repository with no uncommitted changes (unless you explicitly allow it), so every change shows up in `git diff` and can be undone. The bridge never commits or pushes.
- 🧾 **Everything is logged.** Each run gets a folder in `~/.codex-pair/runs/` with the brief, the event stream, Astra's answer and, for builds, the patch.
- 🤝 **Your data, your call.** Briefs go to OpenAI through your Codex login. The skill tells Claude to ask before sending anyone else's code or data, and never to put secrets in a brief.
- 💸 **Uses your plan's limits.** Jobs count against your ChatGPT plan's Codex usage. Reading modes default to medium effort, and at most two jobs run at once.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| **"Codex CLI not found"** | Run `where.exe codex` (Windows) or `which codex` (macOS) and paste the path into the extension's **Codex CLI path** setting |
| **"Not logged in"** | Run `codex login` in a terminal |
| **"git is not available"** | Install Git (Git for Windows on Windows) and restart Claude Desktop |
| **Sandbox errors on Windows** | Run `codex doctor` and follow what it says |
| **Tools don't show up in chat** | Make sure Claude Desktop is open and the extension is enabled. Logs: `%APPDATA%\Claude\logs` (Windows) or `~/Library/Logs/Claude` (macOS), in the `mcp*.log` files |
| **An effort level is rejected** | That model doesn't support the level. Use one it lists |
| **A job seems stuck** | Say "open the Astra monitor" to watch it live, or ask Claude to cancel it |

---

## Build from source

```bash
git clone https://github.com/ranbirdaefler/codex-pair.git
cd codex-pair
npm install
npm test        # 13 end-to-end checks against a fake Codex CLI, no login needed
npm run build   # writes dist/codex-pair-bridge.mcpb and dist/codex-pair-skill.zip
```

```
codex-pair/
├── bridge/
│   ├── src/index.mjs        the MCP server (the whole bridge is one file)
│   ├── manifest.json        Claude Desktop extension manifest
│   └── icon.png
├── skill/codex-pair/        the skill Claude follows
│   ├── SKILL.md
│   └── references/          brief templates, setup notes
├── scripts/build.mjs        bundles the server and packs the .mcpb and skill zip
├── test/                    smoke test and a fake Codex CLI
└── docs/                    use cases and images
```

---

<div align="center">
<sub>MIT © 2026 Florian Daefler · Not affiliated with Anthropic or OpenAI</sub>
</div>
