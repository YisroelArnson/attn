import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webDist = resolve(__dirname, "../../web/dist");
const outDir = resolve(__dirname, "../public");

if (existsSync(webDist)) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(webDist, outDir, { recursive: true });
  console.log(`Copied web build from ${webDist} -> ${outDir}`);
} else {
  mkdirSync(outDir, { recursive: true });
  console.warn("apps/web/dist not found yet; run `npm run build --workspace=@attn/web` first.");
}
