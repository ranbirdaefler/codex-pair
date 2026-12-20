// Codex Pair bridge: a local MCP server that lets Claude run OpenAI Codex ("Astra")
// on this computer for second opinions, ideation, plan critique, reviews, web
// research and sandboxed builds. Every run is logged under ~/.codex-pair.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
const VERSION = "0.1.1";
const IS_WIN = process.platform === "win32";
const HOME = os.homedir();
function clean(v) {
  if (v === void 0 || v === null) return "";
  const s = String(v).trim();
  return s.startsWith("${") ? "" : s;
}
const CFG = {
  codexPath: clean(process.env.CODEX_PAIR_CODEX_PATH),
  model: clean(process.env.CODEX_PAIR_MODEL),
  reviewEffort: clean(process.env.CODEX_PAIR_REVIEW_EFFORT) || "medium",
  buildEffort: clean(process.env.CODEX_PAIR_BUILD_EFFORT) || "high",
  dataDir: clean(process.env.CODEX_PAIR_HOME) || path.join(HOME, ".codex-pair"),
  maxRunning: 2
};
const RUNS_DIR = path.join(CFG.dataDir, "runs");
const SCRATCH = path.join(CFG.dataDir, "scratch");
const LIVE_LOG = path.join(CFG.dataDir, "live.log");
for (const d of [CFG.dataDir, RUNS_DIR, SCRATCH]) fs.mkdirSync(d, { recursive: true });
function exists(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}
function vendorExeNear(dir) {
  const triples = process.arch === "arm64" ? ["aarch64-pc-windows-msvc"] : ["x86_64-pc-windows-msvc"];
  const pkgs = process.arch === "arm64" ? ["@openai/codex-win32-arm64"] : ["@openai/codex-win32-x64"];
  const roots = [];
  for (const pkg of pkgs) {
    roots.push(path.join(dir, "node_modules", ...pkg.split("/")));
    roots.push(path.join(dir, "node_modules", "@openai", "codex", "node_modules", ...pkg.split("/")));
  }
  roots.push(path.join(dir, "node_modules", "@openai", "codex"));
  for (const r of roots) for (const t of triples) {
    const exe = path.join(r, "vendor", t, "bin", "codex.exe");
    if (exists(exe)) return exe;
  }
  return null;
}
function launcherFor(p) {
  const ext = path.extname(p).toLowerCase();
  if (ext === ".js" || ext === ".mjs") return { cmd: process.execPath, pre: [p], shell: false, found: p };
  if (ext === ".cmd" || ext === ".bat" || ext === ".ps1") {
    const dir = path.dirname(p);
    const exe = vendorExeNear(dir);
    if (exe) return { cmd: exe, pre: [], shell: false, found: p, via: exe };
    const js = path.join(dir, "node_modules", "@openai", "codex", "bin", "codex.js");
    if (exists(js)) return { cmd: process.execPath, pre: [js], shell: false, found: p, via: js };
    return { cmd: p, pre: [], shell: true, found: p };
  }
  return { cmd: p, pre: [], shell: false, found: p };
}
function resolveCodex() {
  if (CFG.codexPath) return exists(CFG.codexPath) ? launcherFor(CFG.codexPath) : null;
  const names = IS_WIN ? ["codex.exe", "codex.cmd", "codex.bat"] : ["codex"];
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  if (IS_WIN) {
    if (process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, "npm"));
    if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, "Programs", "codex"));
    dirs.push(path.join(HOME, ".codex", "bin"), path.join(HOME, "scoop", "shims"));
  } else {
    dirs.push(
      "/opt/homebrew/bin",
      "/usr/local/bin",
      path.join(HOME, ".npm-global", "bin"),
      path.join(HOME, ".local", "bin"),
      path.join(HOME, ".bun", "bin")
    );
  }
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    if (exists(p)) return launcherFor(p);
  }
  return null;
}
function winQuote(a) {
  return /[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a;
}
function spawnCodex(launcher, args, opts = {}) {
  const full = [...launcher.pre, ...args];
  if (launcher.shell) {
    const line = [launcher.cmd, ...full].map(winQuote).join(" ");
    return spawn(line, { ...opts, shell: true, windowsHide: true });
  }
  return spawn(launcher.cmd, full, { ...opts, shell: false, windowsHide: true });
}
function runCodexSync(launcher, args, timeoutMs = 2e4) {
  const full = [...launcher.pre, ...args];
  const r = launcher.shell ? spawnSync([launcher.cmd, ...full].map(winQuote).join(" "), { shell: true, encoding: "utf8", timeout: timeoutMs, windowsHide: true }) : spawnSync(launcher.cmd, full, { encoding: "utf8", timeout: timeoutMs, windowsHide: true });
  return { code: r.status, out: (r.stdout || "").trim(), err: (r.stderr || "").trim(), error: r.error?.message };
}
function git(cwd, args, timeoutMs = 2e4) {
  const r = spawnSync("git", ["--no-optional-locks", "-C", cwd, ...args], { encoding: "utf8", timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status, out: r.stdout || "", err: (r.stderr || "").trim(), error: r.error?.message };
}
function untrackedDiff(cwd, maxFiles = 30, maxBytes = 200 * 1024) {
  const list = git(cwd, ["ls-files", "--others", "--exclude-standard"]).out.split("\n").map((x) => x.trim()).filter(Boolean);
  let out = "";
  for (const f of list.slice(0, maxFiles)) {
    let size = 0;
    try {
      size = fs.statSync(path.join(cwd, f)).size;
    } catch {
      continue;
    }
    if (size > maxBytes) {
      out += `
(new file ${f}: ${Math.round(size / 1024)} KB, not shown)
`;
      continue;
    }
    out += git(cwd, ["diff", "--no-index", "--", "/dev/null", f]).out;
  }
  if (list.length > maxFiles) out += `
(${list.length - maxFiles} more new files not shown)
`;
  return { list, diff: out };
}
const COMMON = `You are Astra, the second model in a two-model team. The other model is Claude (Anthropic). The human user makes the final calls.
Your value is an independent, differently trained perspective, so think for yourself and do not defer to Claude.
Ground rules:
1. Keep verified and unverified apart. Mark each key claim as [checked] (you read it in a file, ran it, or found it on the web, with the link) or [from memory].
2. If you do not know, say so and say how to find out. Never fill a gap with a confident guess.
3. Give a confidence (high / medium / low) for each recommendation.
4. Be concise and concrete. No preamble.`;
const MODES = {
  consult: {
    sandbox: "read-only",
    card: `Task type: second opinion. Answer the question or judge the proposal in the brief. Say plainly where you disagree with any view stated in the brief and why.`
  },
  ideate: {
    sandbox: "read-only",
    card: `Task type: independent ideation. You have not seen anyone else's ideas; do not try to guess them.
Give 6 to 10 genuinely different ideas, from safe to bold. For each: a one-line pitch, why it could work, the biggest risk, and the cheapest test that would tell us quickly.
Finish with your top two and why.`
  },
  critique: {
    sandbox: "read-only",
    card: `Task type: adversarial review of a plan or design, before any work is done.
Start at the top. Is this the right approach at all? What would a strong expert in this field do differently? Which assumption, if wrong, sinks it? What is missing?
Only then cover risks and details. Do not nitpick wording.
Output sections: Verdict (proceed / proceed with changes / rethink); Major issues; Better alternatives (if any); Assumptions to test first; Minor issues.`
  },
  review: {
    sandbox: "read-only",
    card: `Task type: review of finished work (code, results, analysis or a draft) against the goal in the brief.
Put correctness and validity first: bugs, data leakage, missing baselines, wrong metrics or statistics, security. Style comes last.
For each finding give severity (high / medium / low), location, evidence and a suggested fix. Do not modify any files.`
  },
  research: {
    sandbox: "read-only",
    card: `Task type: web research. Use web search. Prefer primary sources: papers, official docs, guidelines, standards, well-used repositories. Note dates; flag vendor or marketing claims.
Output a precedent brief with these sections: Question; What most people or labs do (with links); Notable alternatives and when they are used; Evidence quality and dates; What is still uncertain; Recommendation with confidence, or "human judgment call" with the options and trade-offs laid out.
Every factual claim needs a link. If the web gives nothing solid, say that.`
  },
  build: {
    sandbox: "workspace-write",
    card: `Task type: implementation in the working directory.
Keep changes minimal and on task; do not refactor unrelated code. Run the relevant tests or a quick check.
Finish with: files changed; how you verified it; what you did not do or are unsure about; what Claude should look at closely in review.`
  }
};
const MODE_NAMES = Object.keys(MODES);
const jobs = new Map();
function now() {
  return new Date();
}
function stamp(d = now()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function hhmmss(d = now()) {
  return d.toTimeString().slice(0, 8);
}
function trunc(s, n) {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
function live(job, line) {
  const entry = `[${hhmmss()}] #${job.id} ${job.mode} · ${line}
`;
  try {
    fs.appendFileSync(LIVE_LOG, entry);
  } catch {
  }
  try {
    fs.appendFileSync(path.join(job.dir, "progress.log"), entry);
  } catch {
  }
  job.progress.push(entry.trimEnd());
  if (job.progress.length > 60) job.progress.shift();
}
function findKey(obj, keys, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 4) return null;
  for (const k of keys) if (typeof obj[k] === "string" && obj[k]) return obj[k];
  for (const v of Object.values(obj)) {
    const f = findKey(v, keys, depth + 1);
    if (f) return f;
  }
  return null;
}
function describe(ev) {
  const t = ev.type || "";
  if (t.startsWith("item.")) {
    const it = ev.item || {};
    const kind = it.type || it.item_type || "item";
    const done = t === "item.completed";
    switch (kind) {
      case "agent_message":
        return done ? `says: ${trunc(it.text, 400)}` : null;
      case "reasoning":
        return done ? `thinking: ${trunc(it.text, 200)}` : null;
      case "command_execution":
        return `${done ? "ran" : "running"}: ${trunc(it.command, 220)}${done && it.exit_code != null ? ` (exit ${it.exit_code})` : ""}`;
      case "web_search": {
        const q = it.query || it.action?.query || findKey(it, ["query"]) || "";
        return done ? `searched: ${trunc(q, 220)}` : `searching: ${trunc(q, 220)}`;
      }
      case "file_change":
        return done ? `edited: ${(it.changes || []).map((c) => `${c.kind || ""} ${c.path || ""}`.trim()).join(", ")}` : null;
      case "mcp_tool_call":
        return done ? `tool: ${it.server || ""}.${it.tool || ""}` : null;
      case "todo_list":
        return `plan: ${(it.items || []).map((x) => `${x.completed ? "[x]" : "[ ]"} ${trunc(x.text, 60)}`).join(" | ")}`;
      case "error":
        return `error: ${trunc(it.message, 300)}`;
      default:
        return done ? kind : null;
    }
  }
  if (t === "turn.completed") {
    const u = ev.usage || {};
    return `turn done · tokens in ${u.input_tokens ?? "?"} (cached ${u.cached_input_tokens ?? 0}), out ${u.output_tokens ?? "?"}, reasoning ${u.reasoning_output_tokens ?? 0}`;
  }
  if (t === "turn.failed" || t === "error") return `error: ${trunc(ev.error?.message || ev.message || JSON.stringify(ev), 300)}`;
  return null;
}
function writeMeta(job) {
  const meta = { ...job };
  delete meta.child;
  delete meta.waiters;
  try {
    fs.writeFileSync(path.join(job.dir, "meta.json"), JSON.stringify(meta, null, 2));
  } catch {
  }
}
function loadJob(id) {
  if (jobs.has(id)) return jobs.get(id);
  try {
    const hit = fs.readdirSync(RUNS_DIR).find((d) => d.endsWith(`-${id}`));
    if (!hit) return null;
    const meta = JSON.parse(fs.readFileSync(path.join(RUNS_DIR, hit, "meta.json"), "utf8"));
    if (meta.status === "running") meta.status = "lost";
    meta.waiters = [];
    jobs.set(id, meta);
    return meta;
  } catch {
    return null;
  }
}
function runningCount() {
  let n = 0;
  for (const j of jobs.values()) if (j.status === "running") n++;
  return n;
}
function finish(job, status, extra = {}) {
  if (job.status !== "running") return;
  Object.assign(job, extra);
  job.status = status;
  job.endedAt = now().toISOString();
  job.elapsedS = Math.round((Date.parse(job.endedAt) - Date.parse(job.startedAt)) / 1e3);
  try {
    const f = fs.readFileSync(path.join(job.dir, "final.md"), "utf8").trim();
    if (f) job.finalMessage = f;
  } catch {
  }
  if (!job.finalMessage && job.lastAgentText) job.finalMessage = job.lastAgentText;
  if (job.mode === "build" && job.cwd) {
    const st = git(job.cwd, ["status", "--porcelain"]);
    const stat = git(job.cwd, ["diff", "--stat"]);
    const diff = git(job.cwd, ["diff"]);
    const un = untrackedDiff(job.cwd);
    job.gitAfter = { status: st.out.trim(), diffStat: stat.out.trim(), newFiles: un.list };
    try {
      fs.writeFileSync(path.join(job.dir, "diff.patch"), diff.out + un.diff);
    } catch {
    }
  }
  live(job, `${status} in ${job.elapsedS}s`);
  writeMeta(job);
  for (const w of job.waiters.splice(0)) w();
}
function startJob(p) {
  const launcher = resolveCodex();
  if (!launcher) throw new Error("Codex CLI not found. Install it (npm i -g @openai/codex), run `codex login`, or set the Codex path in the extension settings.");
  if (runningCount() >= CFG.maxRunning) throw new Error(`Already ${CFG.maxRunning} Codex jobs running. Wait for one (astra_wait) or cancel one (astra_cancel).`);
  let prior = null;
  if (p.continue_job) {
    prior = loadJob(p.continue_job);
    if (!prior) throw new Error(`No job ${p.continue_job} to continue.`);
  }
  const mode = p.mode || prior?.mode || "consult";
  const spec = MODES[mode];
  let cwd = p.cwd ? path.resolve(p.cwd) : prior?.cwd || SCRATCH;
  if (!fs.existsSync(cwd)) throw new Error(`Working directory does not exist on this computer: ${cwd}`);
  let gitBefore = null;
  if (mode === "build") {
    const top = git(cwd, ["rev-parse", "--show-toplevel"]);
    if (top.error) throw new Error(`git is not available to the bridge (${top.error}). Install Git for Windows or add it to PATH, then restart Claude Desktop.`);
    if (top.code !== 0) throw new Error(`Build mode needs a git repository so every change can be reviewed and undone. ${cwd} is not in one (git init first).`);
    const st = git(cwd, ["status", "--porcelain"]).out.trim();
    if (st && !p.allow_dirty && !p.worktree) {
      throw new Error(`The repository has uncommitted changes:
${trunc(st, 600)}
Commit or stash them first, or pass allow_dirty: true (Astra's edits will then be mixed with yours), or worktree: true.`);
    }
    gitBefore = { head: git(cwd, ["rev-parse", "HEAD"]).out.trim(), status: st };
  }
  const effort = clean(p.effort) || prior?.effort || (mode === "build" ? CFG.buildEffort : CFG.reviewEffort);
  const webSearch = p.web_search ?? (prior ? prior.webSearch : mode === "research");
  const model = clean(p.model) || prior?.model || CFG.model;
  const id = crypto.randomBytes(3).toString("hex");
  const dir = path.join(RUNS_DIR, `${stamp()}-${mode}-${id}`);
  fs.mkdirSync(dir, { recursive: true });
  const finalPath = path.join(dir, "final.md");
  const args = [];
  if (webSearch) args.push("--search");
  args.push("exec", "--json", "-o", finalPath, "-s", spec.sandbox, "-C", cwd);
  if (spec.sandbox === "read-only") args.push("--skip-git-repo-check");
  if (model) args.push("-m", model);
  if (effort) args.push("-c", `model_reasoning_effort=${effort}`);
  if (mode === "build" && p.worktree) args.push("--worktree");
  if (prior) {
    args.push("resume");
    if (prior.sessionId) args.push(prior.sessionId);
    else args.push("--last");
  }
  args.push("-");
  const body = prior ? mode !== prior.mode ? `${spec.card}

--- Follow-up from Claude ---
${p.prompt}

(Same ground rules as before.)` : `${p.prompt}

(Same ground rules as before. Task type is still: ${mode}.)` : `${COMMON}

${spec.card}

--- Brief from Claude ---
${p.prompt}`;
  fs.writeFileSync(path.join(dir, "prompt.md"), body);
  const job = {
    id,
    mode,
    cwd,
    effort,
    webSearch,
    model: model || "",
    sandbox: spec.sandbox,
    status: "running",
    startedAt: now().toISOString(),
    dir,
    sessionId: null,
    continues: prior?.id || null,
    progress: [],
    waiters: [],
    usage: null,
    finalMessage: "",
    lastAgentText: "",
    gitBefore,
    worktree: !!(mode === "build" && p.worktree),
    launcher: launcher.via || launcher.found
  };
  jobs.set(id, job);
  live(job, `start · effort ${effort} · web ${webSearch ? "on" : "off"} · ${spec.sandbox} · cwd ${cwd}${prior ? ` · continues #${prior.id}` : ""}`);
  live(job, `brief: ${trunc(p.prompt, 240)}`);
  writeMeta(job);
  const child = spawnCodex(launcher, args, { cwd, env: { ...process.env, NO_COLOR: "1" }, detached: !IS_WIN });
  job.child = child;
  job.pid = child.pid;
  const events = fs.createWriteStream(path.join(dir, "events.jsonl"));
  const errLog = fs.createWriteStream(path.join(dir, "stderr.log"));
  let buf = "";
  let errTail = "";
  child.stdout.on("data", (d) => {
    events.write(d);
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      if (!job.sessionId) {
        const sid = findKey(ev, ["thread_id", "session_id", "conversation_id"]);
        if (sid) {
          job.sessionId = sid;
          writeMeta(job);
        }
      }
      if (ev.type === "turn.completed" && ev.usage) job.usage = ev.usage;
      if (ev.type === "item.completed" && ev.item?.type === "agent_message") job.lastAgentText = ev.item.text || "";
      const d2 = describe(ev);
      if (d2) live(job, d2);
    }
  });
  child.stderr.on("data", (d) => {
    errLog.write(d);
    errTail = (errTail + d.toString("utf8")).slice(-4e3);
  });
  child.on("error", (e) => {
    live(job, `failed to start: ${e.message}`);
    finish(job, "failed", { error: e.message });
  });
  child.on("close", (code) => {
    events.end();
    errLog.end();
    job.exitCode = code;
    if (job.status !== "running") return;
    if (code === 0) finish(job, "done");
    else finish(job, "failed", { error: trunc(errTail, 1500) || `codex exited with code ${code}` });
  });
  child.stdin.on("error", () => {
  });
  child.stdin.end(body);
  return job;
}
function waitFor(job, seconds) {
  if (job.status !== "running") return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(done, Math.max(0, seconds) * 1e3);
    function done() {
      clearTimeout(t);
      resolve();
    }
    job.waiters.push(done);
  });
}
function cancelJob(job) {
  if (job.status !== "running" || !job.child) return false;
  try {
    if (IS_WIN) spawnSync("taskkill", ["/pid", String(job.child.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-job.child.pid, "SIGTERM");
  } catch {
    try {
      job.child.kill();
    } catch {
    }
  }
  finish(job, "cancelled");
  return true;
}
function report(job, { full = true } = {}) {
  const lines = [];
  const el = job.elapsedS ?? Math.round((Date.now() - Date.parse(job.startedAt)) / 1e3);
  lines.push(`job ${job.id} · ${job.mode} · ${job.status} · ${el}s · model ${job.model || "Codex default"} · effort ${job.effort} · web ${job.webSearch ? "on" : "off"} · ${job.sandbox}`);
  lines.push(`cwd: ${job.cwd}`);
  if (job.sessionId) lines.push(`codex session: ${job.sessionId}`);
  if (job.continues) lines.push(`continues job: ${job.continues}`);
  if (job.usage) lines.push(`tokens: in ${job.usage.input_tokens ?? "?"} (cached ${job.usage.cached_input_tokens ?? 0}), out ${job.usage.output_tokens ?? "?"}, reasoning ${job.usage.reasoning_output_tokens ?? 0}`);
  lines.push(`run folder: ${job.dir}`);
  if (job.status === "running") {
    lines.push("", "still running. Recent progress:", ...job.progress.slice(-12));
    lines.push("", `Call astra_wait with job_id "${job.id}" to keep waiting.`);
    return lines.join("\n");
  }
  if (job.status === "failed" || job.status === "lost") {
    lines.push("", `error: ${job.error || "unknown"}`);
    lines.push("", "Last progress:", ...job.progress.slice(-8));
  }
  if (job.mode === "build" && job.gitAfter) {
    lines.push("", job.worktree ? "Changes were made in a Codex-managed git worktree (see Astra's report for its path)." : "Changes in the working tree (review with pair_git_diff; undo with git):");
    lines.push(job.gitAfter.diffStat || "(no changes to tracked files)");
    if (job.gitAfter.newFiles?.length) lines.push(`new files: ${job.gitAfter.newFiles.join(", ")}`);
    if (job.gitAfter.status) lines.push("git status:", job.gitAfter.status);
    lines.push(`full patch: ${path.join(job.dir, "diff.patch")}`);
  }
  if (full && job.finalMessage) {
    const max = 4e4;
    const fm = job.finalMessage.length > max ? job.finalMessage.slice(0, max) + `
…[truncated; full text in ${path.join(job.dir, "final.md")}]` : job.finalMessage;
    lines.push("", "----- Astra's answer -----", fm);
  }
  return lines.join("\n");
}
const text = (s) => ({ content: [{ type: "text", text: s }] });
const fail = (s) => ({ content: [{ type: "text", text: s }], isError: true });
const server = new McpServer({ name: "codex-pair", version: VERSION });
server.registerTool("astra_status", {
  title: "Check the Codex connection",
  description: "Check that the Codex CLI is installed and logged in on this computer, and list running jobs. Call this first in a session.",
  inputSchema: {},
  annotations: { readOnlyHint: true }
}, async () => {
  const L = resolveCodex();
  const out = [`codex-pair bridge ${VERSION} on ${process.platform}`, `data folder: ${CFG.dataDir}`, `live log: ${LIVE_LOG}`];
  if (!L) {
    out.push("", "Codex CLI: NOT FOUND.", "Fix: install with `npm i -g @openai/codex` (or OpenAI's installer), run `codex login` in a terminal, then restart Claude Desktop. Or set the Codex path in this extension's settings.");
    return text(out.join("\n"));
  }
  const v = runCodexSync(L, ["--version"]);
  const s = runCodexSync(L, ["login", "status"]);
  out.push(`Codex CLI: ${L.found}${L.via && L.via !== L.found ? ` (runs ${L.via})` : ""}`);
  out.push(`version: ${v.out || v.err || v.error || "?"}`);
  out.push(`login: ${(s.out || s.err || s.error || "?").split("\n").slice(0, 3).join(" ")}`);
  out.push(`defaults: model ${CFG.model || "(Codex default)"}, review effort ${CFG.reviewEffort}, build effort ${CFG.buildEffort}`);
  const running = [...jobs.values()].filter((j) => j.status === "running");
  out.push(`running jobs: ${running.length ? running.map((j) => `${j.id} (${j.mode})`).join(", ") : "none"}`);
  return text(out.join("\n"));
});
server.registerTool("astra_start", {
  title: "Ask Astra (Codex)",
  description: [
    "Send a brief to Codex (\"Astra\", e.g. GPT-6.3 Astra) on this computer and get its answer.",
    "Modes: consult (second opinion), ideate (independent ideas; do not include Claude's ideas in the brief), critique (adversarial plan/design review before building), review (review finished work in cwd; read-only), research (web research and precedent brief; web search on by default), build (implements in cwd with workspace-write sandbox; cwd must be a clean git repo).",
    "All modes except build are read-only. Waits up to wait_seconds; if Astra is still working, returns a job id to pass to astra_wait.",
    "To continue the same Astra conversation, pass continue_job with an earlier job id."
  ].join(" "),
  inputSchema: {
    mode: z.enum(MODE_NAMES).optional().describe("consult | ideate | critique | review | research | build. Defaults to consult, or to the continued job's mode."),
    prompt: z.string().min(1).describe("The full brief. Astra sees only this plus files in cwd, so include goal, context, constraints and what you want back."),
    cwd: z.string().optional().describe("Absolute path on this computer for Astra to work in (a project folder). Defaults to a scratch folder."),
    effort: z.string().optional().describe("Reasoning effort: low, medium, high, xhigh, max (or persistent). Default medium for reading modes, high for build."),
    web_search: z.boolean().optional().describe("Allow live web search. Default on for research, off otherwise."),
    model: z.string().optional().describe("Model override, e.g. gpt-6.3-astra. Default: Codex's configured model."),
    continue_job: z.string().optional().describe("Job id to continue (same Astra session)."),
    worktree: z.boolean().optional().describe("build only: work in a new Codex-managed git worktree instead of the current checkout."),
    allow_dirty: z.boolean().optional().describe("build only: allow starting with uncommitted changes."),
    wait_seconds: z.number().min(0).max(110).optional().describe("How long to wait for the answer before returning a job id (default 45).")
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true }
}, async (p) => {
  let job;
  try {
    job = startJob(p);
  } catch (e) {
    return fail(e.message);
  }
  await waitFor(job, p.wait_seconds ?? 45);
  return job.status === "failed" ? fail(report(job)) : text(report(job));
});
server.registerTool("astra_wait", {
  title: "Wait for Astra",
  description: "Wait for a running Astra job and return its answer when done, or its latest progress if still running.",
  inputSchema: {
    job_id: z.string().describe("Job id from astra_start."),
    wait_seconds: z.number().min(0).max(110).optional().describe("Max seconds to wait (default 45).")
  },
  annotations: { readOnlyHint: true }
}, async ({ job_id, wait_seconds }) => {
  const job = loadJob(job_id);
  if (!job) return fail(`No job ${job_id}.`);
  await waitFor(job, wait_seconds ?? 45);
  return job.status === "failed" ? fail(report(job)) : text(report(job));
});
server.registerTool("astra_cancel", {
  title: "Stop an Astra job",
  description: "Stop a running Astra job (and the commands it started).",
  inputSchema: { job_id: z.string() },
  annotations: { readOnlyHint: false, destructiveHint: false }
}, async ({ job_id }) => {
  const job = loadJob(job_id);
  if (!job) return fail(`No job ${job_id}.`);
  return text(cancelJob(job) ? `Cancelled ${job_id}.` : `Job ${job_id} is not running (${job.status}).`);
});
server.registerTool("astra_jobs", {
  title: "List Astra jobs",
  description: "List recent Astra jobs from this session and earlier ones on disk.",
  inputSchema: { limit: z.number().min(1).max(50).optional() },
  annotations: { readOnlyHint: true }
}, async ({ limit }) => {
  let dirs = [];
  try {
    dirs = fs.readdirSync(RUNS_DIR).sort().reverse().slice(0, limit ?? 15);
  } catch {
  }
  const rows = dirs.map((d) => {
    const id = d.split("-").pop();
    const j = loadJob(id);
    return j ? `${j.id} · ${j.mode} · ${j.status} · ${j.startedAt} · ${trunc(j.cwd, 60)}` : d;
  });
  return text(rows.length ? rows.join("\n") : "No jobs yet.");
});
server.registerTool("pair_git_diff", {
  title: "Show a git diff",
  description: "Read-only: show uncommitted changes (git diff plus untracked files) in a repository on this computer, e.g. to review what Astra built.",
  inputSchema: {
    cwd: z.string().describe("Absolute path inside the repository."),
    max_kb: z.number().min(1).max(400).optional().describe("Truncate the diff to this many KB (default 80).")
  },
  annotations: { readOnlyHint: true }
}, async ({ cwd, max_kb }) => {
  const top = git(cwd, ["rev-parse", "--show-toplevel"]);
  if (top.error) return fail(`git is not available to the bridge: ${top.error}`);
  if (top.code !== 0) return fail(`Not a git repository: ${cwd}`);
  const stat = git(cwd, ["diff", "--stat"]).out.trim();
  const un = untrackedDiff(cwd);
  const untracked = un.list.join("\n");
  let diff = git(cwd, ["diff"]).out + un.diff;
  const max = (max_kb ?? 80) * 1024;
  if (diff.length > max) diff = diff.slice(0, max) + `
…[truncated at ${max_kb ?? 80} KB]`;
  return text([`repo: ${top.out.trim()}`, stat || "(no tracked changes)", untracked ? `untracked:
${untracked}` : "", "", diff].join("\n"));
});
server.registerTool("astra_monitor", {
  title: "Open the live Astra window",
  description: "Open a terminal window on this computer that shows what Astra is doing live (searches, commands, edits, answers) across all jobs.",
  inputSchema: {},
  annotations: { readOnlyHint: true }
}, async () => {
  if (!fs.existsSync(LIVE_LOG)) fs.writeFileSync(LIVE_LOG, "");
  const manual = IS_WIN ? `Get-Content -LiteralPath '${LIVE_LOG}' -Encoding UTF8 -Tail 40 -Wait` : `tail -n 40 -f '${LIVE_LOG}'`;
  try {
    if (IS_WIN) {
      const psq = (s) => s.replace(/'/g, "''");
      const inner = `$host.UI.RawUI.WindowTitle='Codex Pair - Astra live'; Get-Content -LiteralPath '${psq(LIVE_LOG)}' -Encoding UTF8 -Tail 40 -Wait`;
      const cmd = `Start-Process powershell -ArgumentList '-NoExit','-NoProfile','-Command','${psq(inner)}'`;
      spawn("powershell.exe", ["-NoProfile", "-Command", cmd], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("osascript", ["-e", `tell application "Terminal" to do script "tail -n 40 -f '${LIVE_LOG}'"`, "-e", `tell application "Terminal" to activate`], { detached: true, stdio: "ignore" }).unref();
    } else {
      return text(`Run this in a terminal to watch Astra live:
${manual}`);
    }
    return text(`Opened a live window. If it didn't appear, run this in a terminal:
${manual}`);
  } catch (e) {
    return text(`Couldn't open a window (${e.message}). Run this in a terminal:
${manual}`);
  }
});
const transport = new StdioServerTransport();
await server.connect(transport);
function shutdown() {
  for (const j of jobs.values()) if (j.status === "running") cancelJob(j);
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.stdin.on("end", shutdown);
