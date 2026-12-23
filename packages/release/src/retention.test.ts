import { describe, expect, it } from "vitest";
import { planRetention } from "./retention";

const files = (versions: string[]) => versions.flatMap((v) => [`demo-${v}.zip`, `demo-${v}.zip.sig`]);

describe("planRetention", () => {
  it("keeps the newest N versions and removes each zip with its sig", () => {
    const plan = planRetention(files(["1.0.0", "1.1.0", "1.10.0", "1.2.0"]), "demo", 2, "1.10.0");
    expect(plan.keep).toEqual(["1.10.0", "1.2.0"]);
    expect(plan.remove).toEqual(["demo-1.0.0.zip", "demo-1.0.0.zip.sig", "demo-1.1.0.zip", "demo-1.1.0.zip.sig"]);
  });

  it("clamps keep to 1..3", () => {
    const names = files(["1.0.0", "2.0.0", "3.0.0", "4.0.0", "5.0.0"]);
    expect(planRetention(names, "demo", 0, "5.0.0").keep).toEqual(["5.0.0"]);
    expect(planRetention(names, "demo", -4, "5.0.0").keep).toEqual(["5.0.0"]);
    expect(planRetention(names, "demo", 99, "5.0.0").keep).toEqual(["5.0.0", "4.0.0", "3.0.0"]);
    expect(planRetention(names, "demo", Number.NaN, "5.0.0").keep).toEqual(["5.0.0"]);
  });

  it("never deletes the version just written, even when old", () => {
    const plan = planRetention(files(["1.0.0", "2.0.0", "3.0.0"]), "demo", 1, "1.0.0");
    expect(plan.keep).toEqual(["3.0.0", "1.0.0"]);
    expect(plan.remove).toEqual(["demo-2.0.0.zip", "demo-2.0.0.zip.sig"]);
  });

  it("deletes a lone zip or a lone sig together with nothing else of other versions", () => {
    const plan = planRetention(["demo-1.0.0.zip", "demo-2.0.0.zip.sig", "demo-3.0.0.zip", "demo-3.0.0.zip.sig"], "demo", 1, "3.0.0");
    expect(plan.remove).toEqual(["demo-1.0.0.zip", "demo-2.0.0.zip.sig"]);
  });

  it("matches only exact names", () => {
    const names = [
      "demo-1.0.0.zip",
      "other-1.0.0.zip",
      "demo-extra-1.0.0.zip",
      "demo-1.0.zip",
      "demo-1.0.0.zip.bak",
      "xdemo-1.0.0.zip",
      "demo-1.0.0.tar",
      "notes.txt",
      "demo-2.0.0.zip",
    ];
    const plan = planRetention(names, "demo", 1, "2.0.0");
    expect(plan.remove).toEqual(["demo-1.0.0.zip"]);
  });

  it("escapes the package name", () => {
    const plan = planRetention(["a.b-1.0.0.zip", "aXb-1.0.0.zip", "a.b-2.0.0.zip"], "a.b", 1, "2.0.0");
    expect(plan.remove).toEqual(["a.b-1.0.0.zip"]);
  });

  it("orders a pre-release before its release", () => {
    const plan = planRetention(files(["1.0.0-rc.1", "1.0.0", "1.0.0-rc.2"]), "demo", 1, "1.0.0");
    expect(plan.keep).toEqual(["1.0.0"]);
    expect(plan.remove).toHaveLength(4);
    expect(planRetention(files(["1.0.0-rc.1", "1.0.0-rc.2", "1.0.0-rc.10"]), "demo", 1, "none").keep).toEqual(["1.0.0-rc.10"]);
  });

  it("returns an empty plan for no files", () => {
    expect(planRetention([], "demo", 3, "1.0.0")).toEqual({ keep: [], remove: [] });
  });
});
