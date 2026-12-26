// Builds the test extension into dist/app/ (load it unpacked), and dist/no-csp/ without the content-security line, which the
// browser test uses to see whether WebAssembly needs it.
import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const root = import.meta.dirname;
const dist = join(root, "dist", "app");
rmSync(join(root, "dist"), { recursive: true, force: true });

await build({
  entryPoints: ["app.js", "background.js", "offscreen.js", "db-worker.js"].map((name) => join(root, "extension", name)),
  outdir: dist,
  bundle: true,
  minify: true,
  format: "esm",
  target: "chrome116",
});
for (const name of ["manifest.json", "app.html", "offscreen.html"]) {
  copyFileSync(join(root, "extension", name), join(dist, name));
}
const sqlite = dirname(createRequire(import.meta.url).resolve("@sqlite.org/sqlite-wasm"));
copyFileSync(join(sqlite, "sqlite3.wasm"), join(dist, "sqlite3.wasm"));

const without = join(root, "dist", "no-csp");
cpSync(dist, without, { recursive: true });
const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
delete manifest.content_security_policy;
writeFileSync(join(without, "manifest.json"), JSON.stringify(manifest, null, 2));
