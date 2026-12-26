// Bundles the entries an extension imports, with and without Vue installed.
import { join } from "node:path";
import { build } from "vite";
import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";

const packagesDir = import.meta.dirname;

/** Stands for a project without Vue: the import cannot be found. */
const withoutVue: Plugin = {
  name: "without-vue",
  enforce: "pre",
  resolveId(source) {
    if (source === "vue") {
      throw new Error("vue is not installed");
    }
    return null;
  },
};

async function bundle(entry: string, plugins: Plugin[] = []): Promise<void> {
  await build({
    configFile: false,
    logLevel: "silent",
    plugins,
    build: { write: false, lib: { entry: join(packagesDir, entry), formats: ["es"] } },
  });
}

describe("an extension's bundle", () => {
  it.each(["shell/src/index.ts", "theme/src/index.ts", "i18n/src/index.ts", "nextcloud/src/index.ts"])(
    "takes %s without Vue",
    async (entry) => {
      await expect(bundle(entry, [withoutVue])).resolves.toBeUndefined();
    },
  );

  it("takes the Vue part of shell when Vue is installed, and only then", async () => {
    await expect(bundle("shell/src/vue.ts")).resolves.toBeUndefined();
    await expect(bundle("shell/src/vue.ts", [withoutVue])).rejects.toThrow("vue is not installed");
  });
});
