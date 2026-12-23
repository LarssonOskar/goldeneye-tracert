#!/usr/bin/env node
// Measures the existing Node/TypeScript CLI against the Blood POC binary.
// Usage: node bench.mjs [--runs N]
// Requires the binary at .build/goldeneye (or set BLOOD_BIN).
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bloodDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(bloodDir, "..");
const binary = process.env.BLOOD_BIN ?? join(bloodDir, ".build", "goldeneye");
const runsArg = process.argv.indexOf("--runs");
const runs = runsArg >= 0 ? Number(process.argv[runsArg + 1] || 10) : 10;
const warmup = 2;
const timeBin = "/usr/bin/time";

if (!existsSync(binary)) {
  console.error(`missing binary ${binary}\nbuild it first:\n  blood build . -o .build/goldeneye --release`);
  process.exit(2);
}

const env = { ...process.env };
delete env.NO_COLOR;
delete env.FORCE_COLOR;

const cases = [
  {
    name: "--version",
    nodeArgs: ["src/cli.ts", "--version"],
    bloodArgs: ["--version"],
  },
  {
    name: "--demo --once 120x40",
    nodeArgs: ["src/cli.ts", "--demo", "--once", "--width", "120", "--height", "40", "--no-color"],
    bloodArgs: ["--demo", "--once", "--width", "120", "--height", "40", "--no-color"],
  },
  {
    name: "--demo --once 132x44",
    nodeArgs: ["src/cli.ts", "--demo", "--once", "--width", "132", "--height", "44", "--no-color"],
    bloodArgs: ["--demo", "--once", "--width", "132", "--height", "44", "--no-color"],
  },
  {
    name: "--demo --once 132x44 color",
    nodeArgs: ["src/cli.ts", "--demo", "--once", "--width", "132", "--height", "44"],
    bloodArgs: ["--demo", "--once", "--width", "132", "--height", "44"],
    color: true,
  },
];

function childFor(kind, c) {
  const exe = kind === "node" ? process.execPath : binary;
  const args = kind === "node" ? c.nodeArgs : c.bloodArgs;
  const cwd = kind === "node" ? repoRoot : bloodDir;
  const caseEnv = c.color ? { ...env, FORCE_COLOR: "1" } : env;
  return { exe, args, cwd, caseEnv };
}

function wallMs(kind, c) {
  const { exe, args, cwd, caseEnv } = childFor(kind, c);
  const t0 = process.hrtime.bigint();
  const r = spawnSync(exe, args, { cwd, env: caseEnv, stdio: ["ignore", "ignore", "ignore"] });
  const t1 = process.hrtime.bigint();
  if (r.status !== 0) {
    console.error(`failed to run ${kind} for ${c.name}`);
    process.exit(2);
  }
  return Number(t1 - t0) / 1e6;
}

function parseTime(stderr) {
  // macOS /usr/bin/time -l
  const rss = stderr.match(/(\d+)\s+maximum resident set size/);
  if (rss) return Number(rss[1]);
  // GNU time -v
  const maxRssKb = stderr.match(/Maximum resident set size \(kbytes\):\s*(\d+)/);
  if (maxRssKb) return Number(maxRssKb[1]) * 1024;
  return null;
}

function rssBytes(kind, c) {
  const { exe, args, cwd, caseEnv } = childFor(kind, c);
  const wrapper = [process.platform === "linux" ? "-v" : "-l", exe, ...args];
  const r = spawnSync(timeBin, wrapper, {
    cwd,
    env: caseEnv,
    stdio: ["ignore", "ignore", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.status !== 0) {
    console.error(`failed to measure RSS for ${kind} ${c.name}`);
    process.exit(2);
  }
  return parseTime(r.stderr.toString("utf8"));
}

function median(xs) {
  const ys = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(ys.length / 2);
  return ys.length % 2 ? ys[mid] : (ys[mid - 1] + ys[mid]) / 2;
}

function measure(kind, c) {
  for (let i = 0; i < warmup; i++) wallMs(kind, c);
  // Counts are small: take more wall samples for fast commands to keep medians stable.
  const wallSamples = kind === "blood" ? Math.max(runs, 30) : runs;
  const wall = [];
  for (let i = 0; i < wallSamples; i++) wall.push(wallMs(kind, c));
  const rss = [];
  rssBytes(kind, c);
  for (let i = 0; i < Math.min(runs, 5); i++) rss.push(rssBytes(kind, c));
  return { wallMs: median(wall), rssBytes: median(rss) };
}

const fmt = (n, digits = 1) => n.toFixed(digits);
const mb = (bytes) => fmt(bytes / (1024 * 1024), 1);

console.log(`runs=${runs} (median; +${warmup} warmup) on ${process.platform} ${process.arch}, ${process.version}`);
console.log("");
console.log("| Case | Node wall ms | Node RSS MB | Blood wall ms | Blood RSS MB | Speedup | RSS ratio |");
console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
for (const c of cases) {
  const node = measure("node", c);
  const blood = measure("blood", c);
  console.log(
    `| ${c.name} | ${fmt(node.wallMs)} | ${mb(node.rssBytes)} | ${fmt(blood.wallMs, 1)} | ${mb(blood.rssBytes)} | ${fmt(node.wallMs / blood.wallMs)}x | ${fmt(node.rssBytes / blood.rssBytes)}x |`,
  );
}
console.log("");
console.log(`Blood binary: ${statSync(binary).size} bytes (${(statSync(binary).size / 1024).toFixed(1)} KiB)`);
