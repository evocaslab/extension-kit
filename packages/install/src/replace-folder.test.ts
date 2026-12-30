import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../replace-folder.sh", import.meta.url));

let work = "";
let build = "";

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "replace-folder-"));
  build = join(work, "the build");
  mkdirSync(build);
  writeFileSync(join(build, "manifest.json"), "new");
});

afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

function run(...args: string[]) {
  return spawnSync("bash", [SCRIPT, ...args], { cwd: work, encoding: "utf8" });
}

const install = (to: string, ...more: string[]) => run("--from", build, "--to", to, "--marker", ".app-folder", ...more);

function folder(name: string, files: Record<string, string>): string {
  const path = join(work, name);
  mkdirSync(path);
  for (const [file, text] of Object.entries(files)) {
    writeFileSync(join(path, file), text);
  }
  return path;
}

describe("replace-folder.sh", () => {
  it("fills a new folder, also given relative and with a space", () => {
    const result = install("my extension");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Load unpacked");
    expect(readdirSync(join(work, "my extension")).sort()).toEqual([".app-folder", "manifest.json"]);
  });

  it("replaces everything in a folder it made before", () => {
    const to = folder("installed", { ".app-folder": "", "manifest.json": "old", "gone.js": "", ".hidden": "" });
    const result = install(to);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Updated");
    expect(readdirSync(to).sort()).toEqual([".app-folder", "manifest.json"]);
    expect(readFileSync(join(to, "manifest.json"), "utf8")).toBe("new");
  });

  it("takes a folder with the former marker and gives it the new one", () => {
    const to = folder("renamed", { ".old-folder": "", "manifest.json": "old" });
    expect(install(to, "--former-marker", ".old-folder").status).toBe(0);
    expect(readdirSync(to).sort()).toEqual([".app-folder", "manifest.json"]);
  });

  // Every folder holds `.` and `..`, and a pattern would spare more than the marker when the old files go.
  it.each([".", "..", "*", "?etter.txt", "[l]etter.txt", "a\\b"])("refuses %j as either marker", (name) => {
    const to = folder("documents", { "letter.txt": "keep" });
    expect(install(to, "--former-marker", name).status).toBe(2);
    expect(run("--from", build, "--to", to, "--marker", name).status).toBe(2);
    expect(readdirSync(to)).toEqual(["letter.txt"]);
    expect(readFileSync(join(to, "letter.txt"), "utf8")).toBe("keep");
  });

  it("takes an empty folder", () => {
    expect(install(folder("empty", {})).status).toBe(0);
  });

  it.each(["install", "--check"])("leaves a folder of someone else alone (%s)", (mode) => {
    const to = folder("documents", { "letter.txt": "keep" });
    const result = mode === "--check" ? run("--check", "--to", to, "--marker", ".app-folder") : install(to);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("was not made by this script");
    expect(readdirSync(to)).toEqual(["letter.txt"]);
  });

  it("refuses a file in the folder's place", () => {
    writeFileSync(join(work, "file"), "keep");
    expect(install("file").status).toBe(1);
    expect(readFileSync(join(work, "file"), "utf8")).toBe("keep");
  });

  it("keeps the installed copy when the build is missing", () => {
    const to = folder("installed", { ".app-folder": "", "manifest.json": "old" });
    rmSync(join(build, "manifest.json"));
    expect(install(to).status).toBe(1);
    expect(readFileSync(join(to, "manifest.json"), "utf8")).toBe("old");
  });

  it("creates nothing on --check", () => {
    expect(run("--check", "--to", "later", "--marker", ".app-folder").status).toBe(0);
    expect(existsSync(join(work, "later"))).toBe(false);
  });

  it.each([
    ["no folder", ["--marker", ".m", "--check"]],
    ["no marker", ["--to", "x", "--check"]],
    ["a marker path", ["--to", "x", "--marker", "a/b", "--check"]],
    ["neither build nor check", ["--to", "x", "--marker", ".m"]],
    ["an unknown argument", ["--force"]],
  ])("stops on %s", (_name, args) => {
    expect(run(...args).status).toBe(2);
  });
});
