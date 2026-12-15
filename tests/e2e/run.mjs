// Запуск всех E2E-сценариев: node tests/e2e/run.mjs [фильтр по имени файла]
import { chromium } from "playwright-core";
import { readdir, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startServer, World } from "./helpers.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(dir, "out");
const filter = process.argv[2] || "";
await mkdir(outDir, { recursive: true });

const files = (await readdir(dir))
  .filter((f) => f.endsWith(".mjs") && !["run.mjs", "helpers.mjs"].includes(f) && f.includes(filter))
  .sort();

const server = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});

let failed = 0;
let passed = 0;
for (const file of files) {
  const mod = await import(pathToFileURL(path.join(dir, file)).href);
  for (const [name, fn] of Object.entries(mod.scenarios || {})) {
    const world = new World(browser, server.base);
    const label = `${file.replace(".mjs", "")} › ${name}`;
    try {
      await fn(world);
      if (world.consoleErrors.length) throw new Error("Ошибки в консоли:\n" + world.consoleErrors.join("\n"));
      passed++;
      console.log(`  ok   ${label}`);
    } catch (e) {
      failed++;
      console.log(`  FAIL ${label}\n       ${String(e.stack || e).split("\n").slice(0, 8).join("\n       ")}`);
      for (const [i, c] of world.contexts.entries()) {
        for (const p of c.pages()) {
          await p.screenshot({ path: path.join(outDir, `${file}-${name.replace(/\W+/g, "_")}-${i}.png`) }).catch(() => {});
        }
      }
    } finally {
      await world.close();
    }
  }
}
await browser.close();
await server.close();
console.log(`\nE2E: ${passed} прошло, ${failed} упало`);
process.exit(failed ? 1 : 0);
