#!/usr/bin/env node
// Copies the gzipped land mask from src/data/land.ts into land_data.blood.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bloodDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(bloodDir, "..");
const source = readFileSync(join(repoRoot, "src", "data", "land.ts"), "utf8");
const width = Number(source.match(/LAND_WIDTH = (\d+)/)?.[1]);
const height = Number(source.match(/LAND_HEIGHT = (\d+)/)?.[1]);
const base64 = source.match(/LAND_MASK_GZIP_BASE64 =\s*"([^"]+)"/s)?.[1]?.replace(/\s+/g, "");
if (!base64 || width !== 4320 || height !== 2160) {
  console.error("unexpected land.ts shape; update land.blood constants as well");
  process.exit(1);
}
const out = `namespace goldeneye\n\npub const LAND_MASK_GZIP_BASE64: str = "${base64}"\n`;
writeFileSync(join(bloodDir, "land_data.blood"), out);
console.log(`wrote land_data.blood (${base64.length} base64 chars)`);
