import { describe, expect, it } from "vitest";
import { downloadAsset, GithubError, latestRelease } from "./github";
import type { GithubFetch } from "./github";

interface Call {
  url: string;
  headers: Record<string, string>;
}

function fake(answers: Response[]): { fetch: GithubFetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: GithubFetch = (url, init) => {
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const next = answers.shift();
    if (next === undefined) throw new Error("no more answers");
    return Promise.resolve(next);
  };
  return { fetch, calls };
}

const releaseBody = {
  tag_name: "v1.2.3",
  name: "Version 1.2.3",
  assets: [
    { id: 1, name: "demo-1.2.3.zip", size: 3, url: "https://api.github.com/repos/o/r/releases/assets/1" },
    { id: 2, name: "release.json", url: "https://api.github.com/repos/o/r/releases/assets/2" },
  ],
};

describe("latestRelease", () => {
  it("reads the tag and assets, with a bearer token when given", async () => {
    const { fetch, calls } = fake([Response.json(releaseBody)]);
    const release = await latestRelease({ repo: "o/r", fetch, token: "test-token" });
    expect(release.tag).toBe("v1.2.3");
    expect(release.assets.map((a) => a.name)).toEqual(["demo-1.2.3.zip", "release.json"]);
    expect(release.assets[1]?.size).toBe(0);
    expect(calls[0]?.url).toBe("https://api.github.com/repos/o/r/releases/latest");
    expect(calls[0]?.headers.Authorization).toBe("Bearer test-token");
  });

  it("sends no Authorization header without a token and honours apiBase", async () => {
    const { fetch, calls } = fake([Response.json(releaseBody)]);
    await latestRelease({ repo: "o/r", fetch, apiBase: "https://ghe.example/api/v3/" });
    expect(calls[0]?.url).toBe("https://ghe.example/api/v3/repos/o/r/releases/latest");
    expect(calls[0]?.headers.Authorization).toBeUndefined();
  });

  it("trims every trailing slash of apiBase and keeps the inner ones", async () => {
    const { fetch, calls } = fake([Response.json(releaseBody)]);
    await latestRelease({ repo: "o/r", fetch, apiBase: "https://ghe.example//api///" });
    expect(calls[0]?.url).toBe("https://ghe.example//api/repos/o/r/releases/latest");
  });

  it("throws http with the status", async () => {
    const { fetch } = fake([new Response("no", { status: 404 })]);
    await expect(latestRelease({ repo: "o/r", fetch })).rejects.toMatchObject({ reason: "http", status: 404 });
  });

  it("throws shape on an odd body", async () => {
    const { fetch } = fake([Response.json({ tag_name: 5 })]);
    await expect(latestRelease({ repo: "o/r", fetch })).rejects.toMatchObject({ reason: "shape" });
    const second = fake([Response.json({ tag_name: "v1", assets: [{ id: "x" }] })]);
    await expect(latestRelease({ repo: "o/r", fetch: second.fetch })).rejects.toMatchObject({ reason: "shape" });
  });

  it("refuses a repo that is not owner/repo", async () => {
    const { fetch, calls } = fake([]);
    await expect(latestRelease({ repo: "../x", fetch })).rejects.toBeInstanceOf(GithubError);
    expect(calls).toHaveLength(0);
  });
});

describe("downloadAsset", () => {
  const release = { tag: "v1.2.3", name: "n", assets: [{ id: 1, name: "demo-1.2.3.zip", size: 3, url: "https://api.github.com/a/1" }] };

  it("downloads the named asset as octet-stream", async () => {
    const { fetch, calls } = fake([new Response(new Uint8Array([1, 2, 3]))]);
    const bytes = await downloadAsset({ repo: "o/r", fetch, token: "test-token" }, release, "demo-1.2.3.zip");
    expect([...bytes]).toEqual([1, 2, 3]);
    expect(calls[0]?.url).toBe("https://api.github.com/a/1");
    expect(calls[0]?.headers.Accept).toBe("application/octet-stream");
    expect(calls[0]?.headers.Authorization).toBe("Bearer test-token");
  });

  it("throws asset when the name is missing, without a request", async () => {
    const { fetch, calls } = fake([]);
    await expect(downloadAsset({ repo: "o/r", fetch }, release, "nope.zip")).rejects.toMatchObject({ reason: "asset" });
    expect(calls).toHaveLength(0);
  });

  it("throws http on a refused download", async () => {
    const { fetch } = fake([new Response("", { status: 403 })]);
    await expect(downloadAsset({ repo: "o/r", fetch }, release, "demo-1.2.3.zip")).rejects.toMatchObject({
      reason: "http",
      status: 403,
    });
  });
});
