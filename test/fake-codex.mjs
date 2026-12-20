#!/usr/bin/env node
// A stand-in for the Codex CLI, used by test/smoke.mjs so the bridge can be
// tested without a ChatGPT login. It mimics the parts of `codex` the bridge uses:
//   codex --version | codex login status | codex [--search] exec --json -o <file> -s <sandbox> -C <dir> ... -
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("codex-cli 0.0.0-fake"); process.exit(0); }
if (args[0] === "login" && args[1] === "status") { console.log("Logged in using ChatGPT (fake)"); process.exit(0); }

const at = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const out = at("-o");
const sandbox = at("-s");
const cwd = at("-C");
const resumeIdx = args.indexOf("resume");
const resumed = resumeIdx >= 0 ? args[resumeIdx + 1] : null;
const search = args.includes("--search");

let brief = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (brief += d));
process.stdin.on("end", async () => {
  const thread = resumed && resumed !== "-" ? resumed : "fake-thread-" + Math.random().toString(16).slice(2, 8);
  const emit = (ev) => process.stdout.write(JSON.stringify(ev) + "\n");
  emit({ type: "thread.started", thread_id: thread });
  emit({ type: "turn.started" });
  if (search) emit({ type: "item.completed", item: { type: "web_search", query: "fake search" } });
  if (brief.includes("SLOW")) await new Promise((r) => setTimeout(r, 3000));
  if (sandbox === "workspace-write") {
    fs.writeFileSync(path.join(cwd, "built-by-astra.txt"), "hello from the fake Astra\n");
    emit({ type: "item.completed", item: { type: "file_change", changes: [{ kind: "add", path: "built-by-astra.txt" }] } });
  }
  const answer = `FAKE ANSWER (sandbox ${sandbox}, resumed ${!!resumed}, search ${search}). Brief length ${brief.length}.`;
  emit({ type: "item.completed", item: { type: "agent_message", text: answer } });
  emit({ type: "turn.completed", usage: { input_tokens: 100, cached_input_tokens: 0, output_tokens: 20, reasoning_output_tokens: 5 } });
  if (out) fs.writeFileSync(out, answer);
  process.exit(0);
});
