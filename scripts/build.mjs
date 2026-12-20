// Builds the two release files into dist/:
//   dist/codex-pair-bridge.mcpb   one-click Claude Desktop extension (bundled server, no npm install needed)
//   dist/codex-pair-skill.zip     the codex-pair skill, ready to upload to Claude
// Usage: npm install && npm run build
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { zipSync } from "fflate";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const pkgDir = path.join(dist, "codex-pair-bridge");

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(pkgDir, "server"), { recursive: true });

// 1. Bundle the server and its dependencies into one file.
await build({
  entryPoints: [path.join(root, "bridge/src/index.mjs")],
  outfile: path.join(pkgDir, "server/index.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  logLevel: "warning",
});

// 2. Add the manifest and icon, then pack the .mcpb.
fs.copyFileSync(path.join(root, "bridge/manifest.json"), path.join(pkgDir, "manifest.json"));
fs.copyFileSync(path.join(root, "bridge/icon.png"), path.join(pkgDir, "icon.png"));

const mcpb = path.join(root, "node_modules/@anthropic-ai/mcpb/dist/cli/cli.js");
const run = (args) => execFileSync(process.execPath, [mcpb, ...args], { stdio: "inherit" });
run(["validate", path.join(pkgDir, "manifest.json")]);
run(["pack", pkgDir, path.join(dist, "codex-pair-bridge.mcpb")]);

// 3. Zip the skill (the folder sits at the top level of the zip).
const files = {};
const skillRoot = path.join(root, "skill");
for (const f of fs.readdirSync(path.join(skillRoot, "codex-pair"), { recursive: true })) {
  const abs = path.join(skillRoot, "codex-pair", f);
  if (fs.statSync(abs).isFile() && !f.endsWith(".DS_Store")) files[`codex-pair/${f.split(path.sep).join("/")}`] = fs.readFileSync(abs);
}
fs.writeFileSync(path.join(dist, "codex-pair-skill.zip"), zipSync(files, { level: 9 }));

console.log("\nBuilt:");
for (const f of ["codex-pair-bridge.mcpb", "codex-pair-skill.zip"]) {
  console.log(`  dist/${f}  ${(fs.statSync(path.join(dist, f)).size / 1024).toFixed(0)} KB`);
}
