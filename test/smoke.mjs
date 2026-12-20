// End-to-end smoke test: starts the bridge as an MCP server over stdio, points it
// at test/fake-codex.mjs, and exercises every tool.
// Usage: npm test                         (tests bridge/src/index.mjs)
//        node test/smoke.mjs <server.mjs>   (tests a built bundle)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.resolve(process.argv[2] || path.join(here, "../bridge/src/index.mjs"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "codex-pair-test-"));
const repo = path.join(tmp, "repo");

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${ok ? "" : `\n      ${detail.slice(0, 400)}`}`);
  if (!ok) failures++;
};
const textOf = (r) => r.content.map((c) => c.text).join("\n");

const client = new Client({ name: "codex-pair-smoke", version: "1.0.0" });
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [server],
  env: { ...process.env, CODEX_PAIR_HOME: path.join(tmp, "home"), CODEX_PAIR_CODEX_PATH: path.join(here, "fake-codex.mjs") },
}));

try {
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  check("lists 7 tools", names.join() === "astra_cancel,astra_jobs,astra_monitor,astra_start,astra_status,astra_wait,pair_git_diff", names.join());

  const status = textOf(await client.callTool({ name: "astra_status", arguments: {} }));
  check("astra_status finds Codex and login", status.includes("codex-cli 0.0.0-fake") && status.includes("Logged in"), status);

  const consult = await client.callTool({ name: "astra_start", arguments: { mode: "consult", prompt: "Is this a test?" } });
  const c = textOf(consult);
  const jobId = c.match(/^job (\w+)/)?.[1];
  check("consult runs read-only and returns an answer", c.includes("done") && c.includes("FAKE ANSWER (sandbox read-only"), c);

  const follow = textOf(await client.callTool({ name: "astra_start", arguments: { continue_job: jobId, prompt: "Follow-up question" } }));
  check("continue_job resumes the same Codex session", follow.includes("resumed true") && follow.includes(`continues job: ${jobId}`), follow);

  const research = textOf(await client.callTool({ name: "astra_start", arguments: { mode: "research", prompt: "Find precedents" } }));
  check("research turns web search on", research.includes("web on") && research.includes("search true"), research);

  const slow = textOf(await client.callTool({ name: "astra_start", arguments: { mode: "consult", prompt: "SLOW job", wait_seconds: 0 } }));
  const slowId = slow.match(/^job (\w+)/)?.[1];
  check("short wait returns a running job id", slow.includes("running") && !!slowId, slow);
  const waited = textOf(await client.callTool({ name: "astra_wait", arguments: { job_id: slowId, wait_seconds: 20 } }));
  check("astra_wait collects the finished answer", waited.includes("done") && waited.includes("FAKE ANSWER"), waited);

  const notRepo = await client.callTool({ name: "astra_start", arguments: { mode: "build", prompt: "Build it", cwd: tmp } });
  check("build refuses a folder that is not a git repo", notRepo.isError && textOf(notRepo).includes("git repository"), textOf(notRepo));

  fs.mkdirSync(repo);
  const g = (...a) => execFileSync("git", ["-C", repo, ...a], { stdio: "pipe" });
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  fs.writeFileSync(path.join(repo, "README.md"), "test\n"); g("add", "."); g("commit", "-qm", "init");

  fs.writeFileSync(path.join(repo, "README.md"), "dirty\n");
  const dirty = await client.callTool({ name: "astra_start", arguments: { mode: "build", prompt: "Build it", cwd: repo } });
  check("build refuses a dirty repo", dirty.isError && textOf(dirty).includes("uncommitted changes"), textOf(dirty));
  g("checkout", "-q", "--", "README.md");

  const built = textOf(await client.callTool({ name: "astra_start", arguments: { mode: "build", prompt: "Build it", cwd: repo } }));
  check("build runs workspace-write and reports new files", built.includes("workspace-write") && built.includes("built-by-astra.txt"), built);

  const diff = textOf(await client.callTool({ name: "pair_git_diff", arguments: { cwd: repo } }));
  check("pair_git_diff shows the new file", diff.includes("hello from the fake Astra"), diff);

  const jobs = textOf(await client.callTool({ name: "astra_jobs", arguments: {} }));
  check("astra_jobs lists past runs", jobs.split("\n").length >= 5, jobs);

  const runs = fs.readdirSync(path.join(tmp, "home", "runs"));
  const buildRun = runs.find((d) => d.includes("-build-"));
  const files = fs.readdirSync(path.join(tmp, "home", "runs", buildRun));
  check("run folder keeps prompt, events, final answer and patch", ["prompt.md", "events.jsonl", "final.md", "meta.json", "diff.patch"].every((f) => files.includes(f)), files.join());
} finally {
  await client.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
