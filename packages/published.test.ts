import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface Packed {
  files: { path: string }[];
}

/** The paths a consumer gets: npm and pnpm both pack a git dependency by `files` in package.json. */
function packedPaths(): string[] {
  const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: resolve(import.meta.dirname, ".."),
    encoding: "utf8",
  });
  // Older npm prints a list, newer npm an object keyed by the package name.
  const report = JSON.parse(output) as Packed[] | Record<string, Packed>;
  return Object.values(report).flatMap((packed) => packed.files.map((file) => file.path));
}

describe("the published package", () => {
  it("carries the sources and none of the kit's tests", () => {
    const paths = packedPaths();

    expect(paths).toContain("packages/shell/src/index.ts");
    expect(paths.filter((path) => path.endsWith(".test.ts"))).toEqual([]);
  });
});
