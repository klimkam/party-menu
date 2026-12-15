// Собирает Firebase SDK в один ES-модуль (js/vendor/firebase.js) и копирует шрифты в fonts/.
// Результат коммитится, поэтому у сайта нет шага сборки: GitHub Pages просто отдаёт файлы.
import { build } from "esbuild";
import { mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [path.join(root, "scripts/vendor-entry.js")],
  outfile: path.join(root, "js/vendor/firebase.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  minify: true,
  legalComments: "none",
  logLevel: "info",
});

const fonts = [
  ["unbounded", ["cyrillic", "latin"]],
  ["manrope", ["cyrillic", "latin"]],
];
await mkdir(path.join(root, "fonts"), { recursive: true });
for (const [name, subsets] of fonts) {
  for (const subset of subsets) {
    const file = `${name}-${subset}-wght-normal.woff2`;
    await copyFile(
      path.join(root, "node_modules/@fontsource-variable", name, "files", file),
      path.join(root, "fonts", file),
    );
  }
}
console.log("vendor bundle and fonts ready");
