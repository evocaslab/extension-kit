import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const packagesDir = import.meta.dirname;

/** Module specifiers of every static import, re-export and dynamic import in a source text. */
export function specifiersOf(source: string): string[] {
  const found: string[] = [];
  const pattern = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1];
    if (specifier !== undefined) found.push(specifier);
  }
  return found;
}

/** The imports of `file` (inside package `owner`) that reach another package, by relative path or by name. */
export function crossImports(owner: string, file: string, source: string, root: string): string[] {
  return specifiersOf(source).filter((specifier) => {
    if (specifier.startsWith("@evocaslab/extension-kit")) return true;
    if (!specifier.startsWith(".")) return false;
    const target = relative(root, resolve(file, "..", specifier));
    const targetPackage = target.split(sep)[0];
    return targetPackage !== owner;
  });
}

function sourcesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesOf(path);
    return /\.(ts|vue)$/.test(entry.name) && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("package independence", () => {
  it("finds a deliberate cross import", () => {
    const file = join(packagesDir, "shell", "src", "x.ts");
    expect(crossImports("shell", file, 'import { a } from "../../nextcloud/src/index";', packagesDir)).toEqual([
      "../../nextcloud/src/index",
    ]);
    expect(crossImports("shell", file, 'export * from "@evocaslab/extension-kit/i18n";', packagesDir)).toHaveLength(1);
    expect(crossImports("shell", file, 'import { a } from "./local"; import "vue";', packagesDir)).toEqual([]);
  });

  const owners = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const importsOf = (owner: string) =>
    sourcesOf(join(packagesDir, owner)).flatMap((file) =>
      crossImports(owner, file, readFileSync(file, "utf8"), packagesDir).map((specifier) => ({ file, specifier })),
    );

  it("keeps every package's own sources free of the other packages", () => {
    expect(owners).toEqual(["i18n", "install", "nextcloud", "shell", "theme", "update"]);
    const leaks = owners
      .filter((owner) => owner !== "update")
      .flatMap((owner) => importsOf(owner).map(({ file, specifier }) => `${relative(packagesDir, file)} imports ${specifier}`));
    expect(leaks).toEqual([]);
  });

  it("lets only update build on others: Nextcloud and the folder writer, which needs no Vue", () => {
    const targets = importsOf("update").map(({ file, specifier }) => relative(packagesDir, resolve(file, "..", specifier)));
    expect([...new Set(targets)].sort()).toEqual([join("nextcloud", "src", "index"), join("shell", "src", "release")]);
  });

  it("needs the store client for update alone", () => {
    const users = owners.filter((owner) =>
      sourcesOf(join(packagesDir, owner)).some((file) =>
        specifiersOf(readFileSync(file, "utf8")).includes("@evocaslab/extension-store-client"),
      ),
    );
    expect(users).toEqual(["update"]);
  });
});
