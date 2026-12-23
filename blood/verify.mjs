#!/usr/bin/env node
// Golden-frame checker for the Blood proof of concept.
//
//   node verify.mjs             compare the built binary against 25 golden frames + CLI checks
//   node verify.mjs --update    regenerate goldens from the TypeScript renderer
//   node verify.mjs --sweep     also run a 500-case randomized parity sweep
//
// The goldens are byte-for-byte snapshots produced by the existing TypeScript
// renderers with a fixed `now`, so both implementations can be compared
// deterministically (the real CLI has no --now flag; the Blood build adds
// --now and --snapshot as test hooks).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const bloodDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(bloodDir, "..");
const binary = process.env.BLOOD_BIN ?? join(bloodDir, ".build", "goldeneye");
const goldenDir = join(bloodDir, "testdata");
const update = process.argv.includes("--update");
const sweep = process.argv.includes("--sweep");

const cases = [
  { name: "132x44-gold-now10000", width: 132, height: 44, theme: "gold", now: 10000 },
  { name: "132x44-gold-now10000-color", width: 132, height: 44, theme: "gold", now: 10000, color: true },
  { name: "132x44-gold-now11500", width: 132, height: 44, theme: "gold", now: 11500 },
  { name: "132x44-gold-now5000", width: 132, height: 44, theme: "gold", now: 5000 },
  { name: "120x40-gold-now10000", width: 120, height: 40, theme: "gold", now: 10000 },
  { name: "120x40-gold-now5000", width: 120, height: 40, theme: "gold", now: 5000 },
  { name: "120x40-green-now10000", width: 120, height: 40, theme: "green", now: 10000 },
  { name: "120x40-ice-now10000", width: 120, height: 40, theme: "ice", now: 10000 },
  { name: "80x24-green-now10000", width: 80, height: 24, theme: "green", now: 10000 },
  { name: "40x16-gold-now10000", width: 40, height: 16, theme: "gold", now: 10000 },
  { name: "60x20-ice-now10000", width: 60, height: 20, theme: "ice", now: 10000 },
  { name: "100x32-gold-now10000", width: 100, height: 32, theme: "gold", now: 10000 },
  { name: "200x50-ice-now26840", width: 200, height: 50, theme: "ice", now: 26840 },
];

const uiCases = [
  { name: "boot500", kind: "boot", width: 132, height: 44, color: false, now: 1500, startedAt: 1000, theme: "gold", target: "goldeneye.example" },
  { name: "boot1700", kind: "boot", width: 132, height: 44, color: false, now: 2700, startedAt: 1000, theme: "gold", target: "goldeneye.example" },
  { name: "boot2400", kind: "boot", width: 132, height: 44, color: false, now: 3400, startedAt: 1000, theme: "gold", target: "goldeneye.example" },
  { name: "prompt", kind: "frame", width: 132, height: 44, color: false, now: 10000, theme: "gold", prompt: { label: "NEW TARGET", value: "example.com", action: "TRACE" } },
  { name: "prompt_long", kind: "frame", width: 80, height: 24, color: false, now: 10000, theme: "green", prompt: { label: "NEW TARGET", value: "https://very-long-hostname.example.com/some/path?with=query", action: "TRACE" } },
  { name: "compose", kind: "frame", width: 132, height: 44, color: false, now: 7000, theme: "gold", prompt: { label: "SEND SPIKE", value: "203.0.113.7", action: "SEND" }, spike: { stage: "compose", startedAt: 5000, target: "goldeneye.example", ping: null } },
  { name: "compose_early", kind: "frame", width: 120, height: 40, color: false, now: 5400, theme: "gold", prompt: { label: "SEND SPIKE", value: "203.0.113.7", action: "SEND" }, spike: { stage: "compose", startedAt: 5000, target: "goldeneye.example", ping: null } },
  { name: "compose_done", kind: "frame", width: 132, height: 44, color: false, now: 9000, theme: "gold", prompt: { label: "SEND SPIKE", value: "203.0.113.7", action: "SEND" }, spike: { stage: "compose", startedAt: 5000, target: "goldeneye.example", ping: null } },
  { name: "update", kind: "frame", width: 132, height: 44, color: false, now: 10000, theme: "gold", update: { version: "0.8.0" } },
  { name: "sent_wait", kind: "frame", width: 132, height: 44, color: false, now: 6000, theme: "gold", spike: { stage: "sent", startedAt: 5000, target: "goldeneye.example", ping: null } },
  { name: "sent_ack", kind: "frame", width: 132, height: 44, color: false, now: 6200, theme: "gold", spike: { stage: "sent", startedAt: 5000, target: "goldeneye.example", ping: { ok: true, rttMs: 8.23 } } },
  { name: "sent_noack", kind: "frame", width: 132, height: 44, color: false, now: 6800, theme: "gold", spike: { stage: "sent", startedAt: 5000, target: "goldeneye.example", ping: { ok: false, rttMs: null } } },
];

function sanitizedEnv(color) {
  const env = { ...process.env };
  delete env.NO_COLOR;
  delete env.FORCE_COLOR;
  if (color) env.FORCE_COLOR = "1";
  return env;
}

function binaryArgs(c) {
  const args = [
    "--demo",
    "--once",
    "--width",
    String(c.width),
    "--height",
    String(c.height),
    "--theme",
    c.theme,
    "--now",
    String(c.now),
  ];
  if (!c.color) args.push("--no-color");
  return args;
}

function runBinary(args, color = false) {
  return spawnSync(binary, args, {
    encoding: "utf8",
    env: sanitizedEnv(color),
    maxBuffer: 16 * 1024 * 1024,
  });
}

async function referenceFrame(c) {
  const demo = await import(pathToFileURL(join(repoRoot, "src", "demo.ts")).href);
  const frame = await import(pathToFileURL(join(repoRoot, "src", "render", "frame.ts")).href);
  const lines = frame.renderFrame(demo.demoMission(), {
    width: c.width,
    height: c.height,
    color: !!c.color,
    now: c.now,
    theme: c.theme,
  });
  return lines.join("\n") + "\n";
}

async function referenceUiFrame(c) {
  if (c.kind === "boot") {
    const boot = await import(pathToFileURL(join(repoRoot, "src", "render", "boot.ts")).href);
    return boot
      .renderBoot({
        width: c.width,
        height: c.height,
        color: c.color,
        now: c.now,
        startedAt: c.startedAt,
        theme: c.theme,
        target: c.target,
      })
      .join("\n") + "\n";
  }
  const demo = await import(pathToFileURL(join(repoRoot, "src", "demo.ts")).href);
  const frame = await import(pathToFileURL(join(repoRoot, "src", "render", "frame.ts")).href);
  const options = { width: c.width, height: c.height, color: c.color, now: c.now, theme: c.theme };
  if (c.prompt) options.prompt = c.prompt;
  if (c.spike) {
    options.spike = {
      stage: c.spike.stage,
      startedAt: c.spike.startedAt,
      target: c.spike.target,
      ping: c.spike.ping,
    };
  }
  if (c.update) options.update = c.update;
  return frame.renderFrame(demo.demoMission(), options).join("\n") + "\n";
}

if (update) {
  mkdirSync(goldenDir, { recursive: true });
  for (const c of cases) {
    const expected = await referenceFrame(c);
    writeFileSync(join(goldenDir, `${c.name}.golden`), expected);
  }
  for (const c of uiCases) {
    const expected = await referenceUiFrame(c);
    writeFileSync(join(goldenDir, `ui-${c.name}.golden`), expected);
  }
  console.log(`updated ${cases.length + uiCases.length} golden frames in ${goldenDir}`);
  process.exit(0);
}

if (!existsSync(binary)) {
  console.error(`missing binary ${binary}\nbuild it first:\n  blood build . -o .build/goldeneye --release`);
  process.exit(2);
}
if (!existsSync(goldenDir)) {
  console.error(`missing ${goldenDir}; run: node verify.mjs --update`);
  process.exit(2);
}

let failed = 0;
let passed = 0;
for (const c of cases) {
  const expected = readFileSync(join(goldenDir, `${c.name}.golden`));
  const r = runBinary(binaryArgs(c), !!c.color);
  const actual = Buffer.from(r.stdout ?? "", "utf8");
  if (r.status !== 0) {
    failed += 1;
    console.error(`FAIL ${c.name}: exit ${r.status}\n${r.stderr}`);
  } else if (!actual.equals(expected)) {
    failed += 1;
    const exp = expected.toString("utf8").split("\n");
    const got = actual.toString("utf8").split("\n");
    let line = -1;
    for (let i = 0; i < Math.max(exp.length, got.length); i++) {
      if (exp[i] !== got[i]) {
        line = i + 1;
        break;
      }
    }
    console.error(`FAIL ${c.name}: differs at line ${line} (expected ${expected.length} B, got ${actual.length} B)`);
  } else {
    passed += 1;
  }
}

for (const c of uiCases) {
  const expected = readFileSync(join(goldenDir, `ui-${c.name}.golden`));
  const r = spawnSync(binary, ["--snapshot", c.name], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const actual = Buffer.from(r.stdout ?? "", "utf8");
  if (r.status !== 0 || !actual.equals(expected)) {
    failed += 1;
    console.error(`FAIL ui:${c.name} (exit ${r.status}, expected ${expected.length} B, got ${actual.length} B)`);
    if (actual.length !== expected.length) {
      const exp = expected.toString("utf8").split("\n");
      const got = actual.toString("utf8").split("\n");
      for (let i = 0; i < Math.max(exp.length, got.length); i++) {
        if (exp[i] !== got[i]) {
          console.error(`  line ${i + 1}\n  exp: ${JSON.stringify(exp[i])}\n  got: ${JSON.stringify(got[i])}`);
          break;
        }
      }
    }
  } else {
    passed += 1;
  }
}

// --demo --json: state must deep-equal the Node CLI with generatedAt masked.
{
  const r = spawnSync(binary, ["--demo", "--json", "--now", "1000"], { encoding: "utf8" });
  const n = spawnSync(process.execPath, [join(repoRoot, "src", "cli.ts"), "--demo", "--json"], { encoding: "utf8" });
  let ok = r.status === 0 && n.status === 0;
  if (ok) {
    const a = JSON.parse(r.stdout);
    const b = JSON.parse(n.stdout);
    if (typeof a.generatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(a.generatedAt)) ok = false;
    delete a.generatedAt;
    delete b.generatedAt;
    if (JSON.stringify(a) !== JSON.stringify(b)) ok = false;
  }
  if (!ok) {
    failed += 1;
    console.error("FAIL --demo --json vs Node CLI");
  } else {
    passed += 1;
  }
}

// Default 120x40 on a pipe: no --width/--height, non-TTY output.
{
  const expected = readFileSync(join(goldenDir, "120x40-gold-now10000.golden"));
  const r = runBinary(["--demo", "--once", "--no-color", "--now", "10000"]);
  const actual = Buffer.from(r.stdout ?? "", "utf8");
  if (r.status !== 0 || !actual.equals(expected)) {
    failed += 1;
    console.error("FAIL default-size pipe frame");
  } else {
    passed += 1;
  }
}

// --width=132 style equals the space-separated form.
{
  const expected = readFileSync(join(goldenDir, "132x44-gold-now10000.golden"));
  const r = runBinary([
    "--demo",
    "--once",
    "--width=132",
    "--height=44",
    "--theme=gold",
    "--now=10000",
    "--no-color",
  ]);
  const actual = Buffer.from(r.stdout ?? "", "utf8");
  if (r.status !== 0 || !actual.equals(expected)) {
    failed += 1;
    console.error("FAIL --width=N form");
  } else {
    passed += 1;
  }
}

// NO_COLOR disables color even when FORCE_COLOR=1 is also set (as in the Node CLI).
{
  const expected = readFileSync(join(goldenDir, "120x40-gold-now10000.golden"));
  for (const noColor of ["", "1"]) {
    const env = sanitizedEnv(true);
    env.NO_COLOR = noColor;
    const r = spawnSync(
      binary,
      ["--demo", "--once", "--width", "120", "--height", "40", "--theme", "gold", "--now", "10000"],
      { encoding: "utf8", env, maxBuffer: 16 * 1024 * 1024 },
    );
    const actual = Buffer.from(r.stdout ?? "", "utf8");
    if (r.status !== 0 || !actual.equals(expected)) {
      failed += 1;
      console.error(`FAIL NO_COLOR=${JSON.stringify(noColor)} semantics`);
    } else {
      passed += 1;
    }
  }
}

console.log(`golden: ${passed}/${passed + failed} checks identical`);
if (failed > 0) process.exit(1);

if (sweep) {
  const demo = await import(pathToFileURL(join(repoRoot, "src", "demo.ts")).href);
  const frameMod = await import(pathToFileURL(join(repoRoot, "src", "render", "frame.ts")).href);
  const widths = [40, 50, 60, 70, 73, 74, 75, 76, 80, 96, 99, 100, 111, 112, 120, 132, 160, 200];
  const heights = [16, 18, 20, 24, 30, 31, 32, 40, 44, 50];
  const themes = ["gold", "green", "ice"];
  const nows = [0, 450, 1666, 10000, 11500, 26840];
  let seed = 0xbeef;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
  let ok = 0;
  let bad = 0;
  const total = 500;
  for (let i = 0; i < total; i++) {
    const width = i < widths.length ? widths[i] : pick(widths);
    const height = i < heights.length ? heights[i] : pick(heights);
    const theme = pick(themes);
    const now = i < widths.length * heights.length ? pick(nows) : pick(nows);
    const color = i % 5 === 0;
    const expected =
      frameMod
        .renderFrame(demo.demoMission(), { width, height, color, now, theme })
        .join("\n") + "\n";
    const args = [
      "--demo",
      "--once",
      "--width",
      String(width),
      "--height",
      String(height),
      "--theme",
      theme,
      "--now",
      String(now),
    ];
    if (!color) args.push("--no-color");
    const r = spawnSync(binary, args, { encoding: "utf8", env: sanitizedEnv(color), maxBuffer: 16 * 1024 * 1024 });
    if (r.status === 0 && r.stdout === expected) {
      ok += 1;
    } else {
      bad += 1;
      if (bad <= 3) console.error(`SWEEP DIFF ${width}x${height} ${theme} now=${now} color=${color}`);
    }
  }
  console.log(`sweep: ${ok}/${total} frames identical (${themes.length} themes, ${widths.length} widths, ${heights.length} heights)`);
  if (bad > 0) process.exit(1);
}
