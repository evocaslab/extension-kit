import { describe, expect, it } from "vitest";

import { createFile, listFiles, mayCreate, openSession, readFile } from "./index";
import { fetchPrivately } from "./send";

const HOME = "https://cloud.example.org";
const OTHER = "https://other.example.net";
const FILE = "/remote.php/dav/files/u/Shared/a.txt";
const SECRET = { requesttoken: "t0k" };
const folder = { base: HOME, dir: "/Shared" };
const session = { user: "u", token: "t0k" };

interface Asked {
  url: string;
  method: string;
  secret: boolean;
}

/** A browser before servers that send `moved` addresses on; one in `closed` cannot be opened by the extension. */
function network(moved: Record<string, string>, closed: readonly string[] = []) {
  const asked: Asked[] = [];
  const ask = ((start: string, init: RequestInit = {}) => {
    let url = start;
    for (let hop = 0; hop < 5; hop += 1) {
      if (closed.some((origin) => url.startsWith(origin))) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      const secret = init.headers !== undefined || (init.body ?? undefined) !== undefined || init.credentials === "include";
      asked.push({ url, method: init.method ?? "GET", secret });
      const next = moved[url];
      if (next === undefined) {
        return Promise.resolve(Object.defineProperty(new Response("content"), "url", { value: url }));
      }
      if (init.redirect === "manual") {
        return Promise.resolve(Object.defineProperty(new Response(null), "type", { value: "opaqueredirect" }));
      }
      url = next;
    }
    return Promise.reject(new TypeError("Too many redirects"));
  }) as typeof fetch;
  /** What got something secret. */
  const trusted = () => asked.filter(({ secret }) => secret).map(({ url }) => url);
  return { ask, asked, trusted };
}

const refusal = (key: string, params: object) => ({ name: "NextcloudError", text: { key, params } });

describe("fetchPrivately", () => {
  it("asks once when there is no redirect", async () => {
    const net = network({});
    expect(await (await fetchPrivately(HOME + FILE, { headers: SECRET }, net.ask)).text()).toBe("content");
    expect(net.asked).toHaveLength(1);
  });

  it("refuses another origin and names it, having asked it as a stranger only", async () => {
    const net = network({ [HOME + FILE]: OTHER + FILE });
    await expect(fetchPrivately(HOME + FILE, { headers: SECRET }, net.ask)).rejects.toMatchObject(
      refusal("error.redirected", { from: HOME, to: OTHER }),
    );
    expect(net.trusted()).toEqual([HOME + FILE]);
  });

  it("takes https on the same host for another origin", async () => {
    const plain = "http://localhost";
    const net = network({ [plain + FILE]: `https://localhost${FILE}` });
    await expect(fetchPrivately(plain + FILE, { headers: SECRET }, net.ask)).rejects.toMatchObject(
      refusal("error.redirected", { from: plain, to: "https://localhost" }),
    );
  });

  it("repeats a read at the file's other address on the same origin", async () => {
    const net = network({ [HOME + FILE]: `${HOME}/cloud${FILE}` });
    const answer = await fetchPrivately(HOME + FILE, { method: "PROPFIND", headers: SECRET }, net.ask);
    expect(answer.url).toBe(`${HOME}/cloud${FILE}`);
    expect(net.trusted()).toEqual([HOME + FILE, `${HOME}/cloud${FILE}`]);
    expect(net.asked.at(-1)?.method).toBe("PROPFIND");
  });

  it("does not take a sign-in page for the file", async () => {
    const net = network({ [HOME + FILE]: `${HOME}/login?back=a.txt` });
    await expect(fetchPrivately(HOME + FILE, { headers: SECRET }, net.ask)).rejects.toMatchObject(
      refusal("error.redirected", { from: HOME, to: `${HOME}/login` }),
    );
    expect(net.trusted()).toEqual([HOME + FILE]);
  });

  it("follows no second redirect of the repeated read", async () => {
    const second = `${HOME}/cloud${FILE}`;
    const net = network({ [HOME + FILE]: second });
    const ask = ((url: string, init: RequestInit) =>
      url === second && init.headers
        ? Promise.resolve(new Response(null, { status: 302 }))
        : net.ask(url, init)) as typeof fetch;
    await expect(fetchPrivately(HOME + FILE, { headers: SECRET }, ask)).rejects.toMatchObject(
      refusal("error.redirectedUnknown", { from: HOME }),
    );
  });

  it.each([OTHER, `${HOME}/cloud`])("never repeats a write, and names the address found (%s)", async (base) => {
    const net = network({ [HOME + FILE]: `${base}${FILE}?x=1` });
    await expect(
      fetchPrivately(HOME + FILE, { method: "PUT", headers: SECRET, body: "document" }, net.ask),
    ).rejects.toMatchObject(refusal("error.redirectedSave", { from: HOME, to: base + FILE }));
    expect(net.asked.filter(({ method }) => method === "PUT").map(({ url }) => url)).toEqual([HOME + FILE]);
    expect(net.trusted()).toEqual([HOME + FILE]);
  });

  it("says so when the browser may not see where the redirect goes", async () => {
    const net = network({ [HOME + FILE]: OTHER + FILE }, [OTHER]);
    await expect(fetchPrivately(HOME + FILE, { headers: SECRET }, net.ask)).rejects.toMatchObject(
      refusal("error.redirectedUnknown", { from: HOME }),
    );
  });

  it("leaves a failed connection as it is", async () => {
    await expect(fetchPrivately(HOME + FILE, {}, network({}, [HOME]).ask)).rejects.toBeInstanceOf(TypeError);
  });
});

describe("the Nextcloud client before a redirect to another origin", () => {
  const dav = `${HOME}/remote.php/dav/files/u/Shared/`;
  it.each([
    { name: "listFiles", work: (ask: typeof fetch) => listFiles(folder, session, { fetch: ask }), key: "error.redirected" },
    { name: "readFile", work: (ask: typeof fetch) => readFile(folder, session, "a.txt", { fetch: ask }), key: "error.redirected" },
    {
      name: "createFile",
      work: (ask: typeof fetch) => createFile(folder, session, "a.txt", new Uint8Array([1]), "text/plain", { fetch: ask }),
      key: "error.redirectedSave",
    },
  ])("$name gives it nothing", async ({ work, key }) => {
    const net = network({ [dav]: `${OTHER}/`, [`${dav}a.txt`]: `${OTHER}/a.txt` });
    await expect(work(net.ask)).rejects.toMatchObject({ text: { key } });
    expect(net.trusted().every((url) => url.startsWith(HOME))).toBe(true);
  });

  it("mayCreate gives it nothing", async () => {
    const net = network({ [dav]: `${OTHER}/` });
    await expect(mayCreate(folder, session, { fetch: net.ask })).rejects.toMatchObject(
      refusal("error.redirected", { from: HOME, to: OTHER }),
    );
    expect(net.trusted()).toEqual([dav]);
  });
});

describe("the Files page", () => {
  const page = `${HOME}/index.php/apps/files/`;

  it("is followed within its origin", async () => {
    const net = network({ [page]: `${HOME}/apps/files/` });
    await expect(openSession(folder, { fetch: net.ask })).rejects.toMatchObject({ text: { key: "error.signIn" } });
  });

  it("of another origin is not read", async () => {
    const net = network({ [page]: `${OTHER}/apps/files/` });
    await expect(openSession(folder, { fetch: net.ask })).rejects.toMatchObject(
      refusal("error.redirected", { from: HOME, to: OTHER }),
    );
  });

  it("behind a redirect that cannot be opened is told from a server that is away", async () => {
    const hidden = network({ [page]: `${OTHER}/apps/files/` }, [OTHER]);
    await expect(openSession(folder, { fetch: hidden.ask })).rejects.toMatchObject(
      refusal("error.redirectedUnknown", { from: HOME }),
    );
    await expect(openSession(folder, { fetch: network({}, [HOME]).ask })).rejects.toMatchObject({
      text: { key: "error.unreachable" },
    });
  });
});
