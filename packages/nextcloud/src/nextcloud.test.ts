import { describe, expect, it } from "vitest";

import { expectLocaleParity, renderMessage } from "../../i18n/src/index";
import type { Translate } from "../../i18n/src/index";
import {
  createFile,
  createFolder,
  davUrl,
  deleteFile,
  forgetListing,
  listFiles,
  mayCreate,
  nextcloudEn,
  nextcloudUk,
  NextcloudError,
  openSession,
  originPattern,
  parseFolderUrl,
  parseSession,
  readFile,
  readFileIfExists,
  readListing,
  saveFolder,
  saveListing,
  serverReason,
  unescapeHtml,
  withExtension,
} from "./index";
import type { NextcloudKey, Options, StorageArea } from "./index";

const t: Translate<NextcloudKey> = (key, params = {}) =>
  nextcloudEn[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole));
const sentence = (error: unknown): string =>
  error instanceof NextcloudError ? renderMessage(t, error.text) : String(error);

const TOKEN = "q9Zr1v+Ab/cd=:Xy3k";
const folder = { base: "https://example.org", dir: "/Shared" };
const session = { user: "u", token: TOKEN };

function sabre(message: string): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?><d:error xmlns:d="DAV:" xmlns:s="http://sabredav.org/ns">' +
    `<s:exception>Sabre\\DAV\\Exception\\Forbidden</s:exception>${message}</d:error>`
  );
}

/** A fetch that answers every request the same way and remembers the last one. */
function answer(status: number, body: string) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchFn = ((url: string, init: RequestInit) => {
    seen.push({ url, init });
    return Promise.resolve(new Response(body, { status }));
  }) as unknown as typeof fetch;
  return { options: { fetch: fetchFn } satisfies Options, seen };
}

function key(work: () => unknown): string {
  try {
    work();
  } catch (error) {
    return error instanceof NextcloudError ? error.text.key : "not a NextcloudError";
  }
  return "nothing thrown";
}

describe("messages", () => {
  it("exist in both languages with the same placeholders", () => {
    expect(() => {
      expectLocaleParity(nextcloudEn, { uk: nextcloudUk });
    }).not.toThrow();
  });
});

describe("parseFolderUrl", () => {
  it("reads the server and the folder from a copied address", () => {
    expect(parseFolderUrl("https://cloud.example.org/apps/files/files/12?dir=/Daily%20reports/2026")).toEqual({
      base: "https://cloud.example.org",
      dir: "/Daily reports/2026",
    });
  });

  it("keeps a sub-path and drops index.php", () => {
    expect(parseFolderUrl("https://example.org/nc/index.php/apps/files/?dir=%2F")).toEqual({
      base: "https://example.org/nc",
      dir: "/",
    });
  });

  it.each(["ftp://localhost", "file://localhost", "file://127.0.0.1", "ws://127.0.0.1"])("takes only http for %s", (origin) => {
    expect(key(() => parseFolderUrl(`${origin}/apps/files/`))).toBe("error.https");
  });

  it("takes plain http on this computer", () => {
    expect(parseFolderUrl("http://localhost:8080/apps/files/").base).toBe("http://localhost:8080");
  });

  it("refuses other addresses, plain http and dot segments", () => {
    expect(key(() => parseFolderUrl("Reports"))).toBe("error.url");
    expect(key(() => parseFolderUrl("https://example.org/s/AbCd"))).toBe("error.notFiles");
    expect(key(() => parseFolderUrl("http://example.org/apps/files/"))).toBe("error.https");
    expect(key(() => parseFolderUrl("https://example.org/apps/files/?dir=/a/../b"))).toBe("error.path");
  });
});

describe("addresses", () => {
  const odd = { base: "https://example.org:8443/nc", dir: "/A & B" };

  it("asks for this host only", () => {
    expect(originPattern(odd)).toBe("https://example.org/*");
  });

  it("escapes every segment", () => {
    expect(davUrl(odd, "a@b")).toBe("https://example.org:8443/nc/remote.php/dav/files/a%40b/A%20%26%20B/");
    expect(davUrl(odd, "u", "#1?.docx")).toBe(
      "https://example.org:8443/nc/remote.php/dav/files/u/A%20%26%20B/%231%3F.docx",
    );
  });
});

describe("the session", () => {
  it("reads the token and user the Files page carries", () => {
    const html = '<html><head data-user="o&#039;neil" data-requesttoken="abc+/=:def"><title></title></head>';
    expect(parseSession(html)).toEqual({ user: "o'neil", token: "abc+/=:def" });
  });

  it.each(["&#abc;", "&#123abc;", "&#9999999;", "&#x110000;", "&constructor;", "&toString;"])("leaves %s as written", (text) => {
    expect(unescapeHtml(text)).toBe(text);
  });

  it("unescapes decimal, hexadecimal and named references", () => {
    expect(unescapeHtml("&#65;&#x41;&#X41;&AMP;&#x10FFFF;")).toBe("AAA&\u{10ffff}");
  });

  it("is empty on a sign-in page", () => {
    expect(parseSession('<html><head data-requesttoken="x"></head>')).toBeUndefined();
  });

  it("opens from the Files page and refuses a sign-in page", async () => {
    const page = '<html><head data-user="u" data-requesttoken="tok"></head>';
    const ok = answer(200, page);
    await expect(openSession(folder, ok.options)).resolves.toEqual({ user: "u", token: "tok" });
    expect(ok.seen[0]?.url).toBe("https://example.org/index.php/apps/files/");
    expect(ok.seen[0]?.init).toMatchObject({ credentials: "include", cache: "no-store" });
    await expect(openSession(folder, answer(200, "<html><head></head>").options)).rejects.toMatchObject({
      text: { key: "error.signIn" },
    });
  });

  it("says the server is unreachable when the request fails", async () => {
    const options = { fetch: (() => Promise.reject(new Error("offline"))) as typeof fetch };
    await expect(openSession(folder, options)).rejects.toMatchObject({ text: { key: "error.unreachable" } });
  });
});

describe("a refused save", () => {
  async function failure(status: number, body: string): Promise<string> {
    try {
      await createFile(folder, session, "report.pdf", new Uint8Array([1]), "application/pdf", answer(status, body).options);
    } catch (error) {
      return sentence(error);
    }
    return "saved";
  }

  it("sends the token, never overwrites and names the content type", async () => {
    const fake = answer(201, "");
    await createFile(folder, session, "a.pdf", new Uint8Array([1]), "application/pdf", fake.options);
    expect(fake.seen[0]?.init.headers).toEqual({
      requesttoken: TOKEN,
      "If-None-Match": "*",
      "Content-Type": "application/pdf",
    });
  });

  it("says what to do on a 403 without a reason", async () => {
    const text = await failure(403, sabre("<s:message></s:message>"));
    expect(text).toContain("Could not save report.pdf: the server does not allow it");
    expect(text).not.toContain("The server says");
  });

  it("shows the server's reason", async () => {
    const text = await failure(403, sabre("<s:message>Access denied by access control</s:message>"));
    expect(text).toMatch(/permission\. The server says: Access denied by access control$/);
  });

  it("trusts the Sabre namespace only as a declared xmlns, not as text in the body", () => {
    const page = "<html><p>see http://sabredav.org/ns</p><message>not from Sabre</message></html>";
    expect(serverReason(page, TOKEN)).toBeUndefined();
    expect(serverReason(sabre("<s:message>Denied</s:message>"), TOKEN)).toBe("Denied");
  });

  it("never shows a token from the server's answer", async () => {
    const other = "Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFy:c2VjcmV0";
    const text = await failure(403, sabre(`<s:message>bad ${TOKEN} and ${other}</s:message>`));
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("c2VjcmV0");
    expect(text).toContain("The server says: bad [...] and [...]");
  });

  it("leaves a proxy's page and an empty element out", () => {
    expect(serverReason("<html><message>nginx</message></html>", TOKEN)).toBeUndefined();
    expect(serverReason(sabre("<s:message/><s:x>y</s:x>"), TOKEN)).toBeUndefined();
  });

  it("reads a hostile body in linear time", () => {
    const openTags = sabre("<message ".repeat(100_000));
    const unclosed = sabre("<message>".repeat(100_000));
    const longRuns = sabre(`<s:message>${"abc/".repeat(100_000)}</s:message>`);
    const started = performance.now();
    expect(serverReason(openTags, TOKEN)).toBeUndefined();
    expect(serverReason(unclosed, TOKEN)).toBeUndefined();
    expect(serverReason(longRuns, TOKEN)).toHaveLength(300);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("reports a name clash as its own error kind, in our own wording", async () => {
    const body = sabre("<s:message>An If-None-Match header was specified</s:message>");
    expect(await failure(412, body)).toBe("Could not save report.pdf: a file with that name already exists.");
    await expect(
      createFile(folder, session, "report.pdf", new Uint8Array([1]), "application/pdf", answer(412, body).options),
    ).rejects.toMatchObject({ text: { key: "error.exists", params: { name: "report.pdf" } } });
  });

  it("overwrites only when asked: no If-None-Match header", async () => {
    const fake = answer(201, "");
    await createFile(folder, session, "a.pdf", new Uint8Array([1]), "application/pdf", {
      ...fake.options,
      overwrite: true,
    });
    expect(fake.seen[0]?.init.headers).toEqual({ requesttoken: TOKEN, "Content-Type": "application/pdf" });
  });
});

describe("reading", () => {
  it("returns the bytes", async () => {
    await expect(readFile(folder, session, "a.bin", answer(200, "ab").options)).resolves.toEqual(
      new Uint8Array([97, 98]),
    );
  });

  it("names the file it could not read", async () => {
    await expect(readFile(folder, session, "a.bin", answer(404, "").options)).rejects.toMatchObject({
      text: { key: "error.read", params: { name: "a.bin" } },
    });
  });
});

describe("mayCreate", () => {
  const listing = (prop: string) =>
    `<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:response><d:propstat><d:prop>${prop}` +
    "</d:prop></d:propstat></d:response></d:multistatus>";

  it("reads C from the folder's permissions", async () => {
    await expect(mayCreate(folder, session, answer(207, listing("<oc:permissions>RGDNVCK</oc:permissions>")).options)).resolves.toBe(true);
    await expect(mayCreate(folder, session, answer(207, listing("<oc:permissions>SRGDNVW</oc:permissions>")).options)).resolves.toBe(false);
  });

  it("does not know when the server does not say", async () => {
    await expect(mayCreate(folder, session, answer(207, listing("<oc:permissions/>")).options)).resolves.toBeUndefined();
  });

  it("names the folder it could not check", async () => {
    await expect(mayCreate(folder, session, answer(404, "").options)).rejects.toMatchObject({
      text: { key: "error.folder" },
    });
  });
});

describe("listFiles", () => {
  /** A multistatus as the parts of a DOM that `listFiles` reads. */
  function fakeXml(items: { href: string; folder?: boolean; size?: string }[]): Document {
    const node = (text: string) => ({ textContent: text });
    const response = (item: (typeof items)[number]) => ({
      getElementsByTagNameNS: (_: string, tag: string) =>
        tag === "collection" ? (item.folder ? [node("")] : []) : [node(tag === "href" ? item.href : (item.size ?? "7"))],
    });
    return { getElementsByTagNameNS: () => items.map(response) } as unknown as Document;
  }

  it("lists files in natural order, without folders and editor lock files", async () => {
    const xml = fakeXml([
      { href: "/remote.php/dav/files/u/Shared/", folder: true },
      { href: "/remote.php/dav/files/u/Shared/b10.docx" },
      { href: "/remote.php/dav/files/u/Shared/b9.docx", size: "3" },
      { href: "/remote.php/dav/files/u/Shared/~$b9.docx" },
      { href: "/remote.php/dav/files/u/Shared/sub/", folder: true },
      { href: "/remote.php/dav/files/u/Shared/na%20me.txt" },
    ]);
    const options = { ...answer(207, "<x/>").options, parseXml: () => xml };
    const entries = await listFiles(folder, session, options);
    expect(entries.map((entry) => entry.name)).toEqual(["b9.docx", "b10.docx", "na me.txt"]);
    expect(entries[0]?.size).toBe(3);
    expect(withExtension(entries, [".DOCX".toLowerCase()]).map((entry) => entry.name)).toEqual(["b9.docx", "b10.docx"]);
  });

  it("reads the answer itself where there is no DOMParser", async () => {
    const response = (href: string, props: string) =>
      `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop></d:propstat></d:response>`;
    const body =
      '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">' +
      response("/remote.php/dav/files/u/Shared/", "<d:resourcetype><d:collection/></d:resourcetype>") +
      response(
        "/remote.php/dav/files/u/Shared/a%20&amp;b.zip",
        "<d:resourcetype/><d:getcontentlength>12</d:getcontentlength><d:getlastmodified>today</d:getlastmodified>",
      ) +
      response("/remote.php/dav/files/u/Shared/sub", "<d:resourcetype><d:collection /></d:resourcetype>") +
      "</d:multistatus>";
    expect(typeof DOMParser).toBe("undefined");
    expect(await listFiles(folder, session, answer(207, body).options)).toEqual([
      { name: "a &b.zip", size: 12, modified: "today" },
    ]);
  });

  it("names the folder it could not list", async () => {
    await expect(listFiles(folder, session, answer(401, "").options)).rejects.toMatchObject({
      text: { key: "error.list" },
    });
  });
});

/** A status that allows no body, unlike `answer`. */
function bare(status: number) {
  const seen: { url: string; method: string | undefined }[] = [];
  const fetchFn = ((url: string, init: RequestInit) => {
    seen.push({ url, method: init.method });
    return Promise.resolve(new Response(null, { status }));
  }) as unknown as typeof fetch;
  return { options: { fetch: fetchFn } satisfies Options, seen };
}

describe("readFileIfExists", () => {
  it("is undefined for a file that is not there, and fails for any other refusal", async () => {
    expect(await readFileIfExists(folder, session, "a.zip", answer(404, "").options)).toBeUndefined();
    expect(await readFileIfExists(folder, session, "a.zip", answer(200, "ab").options)).toEqual(
      new TextEncoder().encode("ab"),
    );
    await expect(readFileIfExists(folder, session, "a.zip", answer(403, "").options)).rejects.toMatchObject({
      text: { key: "error.read" },
    });
  });
});

describe("createFolder", () => {
  it("accepts a new and an existing folder", async () => {
    const made = bare(201);
    await createFolder(folder, session, made.options);
    expect(made.seen).toEqual([{ url: "https://example.org/remote.php/dav/files/u/Shared/", method: "MKCOL" }]);
    await expect(createFolder(folder, session, answer(405, "").options)).resolves.toBeUndefined();
    await expect(createFolder(folder, session, answer(409, "").options)).rejects.toMatchObject({
      text: { key: "error.createFolder" },
    });
  });
});

describe("deleteFile", () => {
  it("accepts a deleted and a missing file", async () => {
    const gone = bare(204);
    await deleteFile(folder, session, "a b.zip", gone.options);
    expect(gone.seen).toEqual([
      { url: "https://example.org/remote.php/dav/files/u/Shared/a%20b.zip", method: "DELETE" },
    ]);
    await expect(deleteFile(folder, session, "a.zip", answer(404, "").options)).resolves.toBeUndefined();
    await expect(deleteFile(folder, session, "a.zip", answer(423, "").options)).rejects.toMatchObject({
      text: { key: "error.delete" },
    });
  });

  it("never asks to delete the folder or its parent", async () => {
    const none = bare(204);
    for (const name of ["", ".", ".."]) {
      await expect(deleteFile(folder, session, name, none.options)).rejects.toMatchObject({
        text: { key: "error.path" },
      });
    }
    expect(none.seen).toEqual([]);
  });
});

describe("saveFolder", () => {
  it("is the source folder unless another one is given", () => {
    expect(saveFolder(folder, "  ")).toBe(folder);
    expect(saveFolder(folder, "https://example.org/apps/files/?dir=/Mine")).toEqual({ ...folder, dir: "/Mine" });
  });

  it("stays on the same server", () => {
    expect(key(() => saveFolder(folder, "https://other.example.org/apps/files/?dir=/Mine"))).toBe("error.saveServer");
    expect(key(() => saveFolder(folder, "https://example.org/nc/apps/files/"))).toBe("error.saveServer");
  });
});

describe("the folder listing kept per profile", () => {
  function memory(): StorageArea & { data: Record<string, unknown> } {
    const data: Record<string, unknown> = {};
    return {
      data,
      get: (name) => Promise.resolve(name in data ? { [name]: data[name] } : {}),
      set: (items) => {
        Object.assign(data, items);
        return Promise.resolve();
      },
    };
  }

  it("saves, reads and forgets", async () => {
    const area = memory();
    await saveListing(area, "listing", "p1", "/Shared", ["a.docx"]);
    await saveListing(area, "listing", "p2", "/Other", ["b.docx"]);
    expect(readListing(area.data.listing, "p1")).toEqual({ folder: "/Shared", names: ["a.docx"] });
    await forgetListing(area, "listing", "p1");
    expect(readListing(area.data.listing, "p1")).toBeUndefined();
    expect(readListing(area.data.listing, "p2")?.folder).toBe("/Other");
  });

  it("keeps both of two changes made at once", async () => {
    const area = memory();
    await Promise.all([
      saveListing(area, "listing", "p1", "/Shared", ["a.docx"]),
      saveListing(area, "listing", "p2", "/Other", ["b.docx"]),
    ]);
    expect(readListing(area.data.listing, "p1")?.folder).toBe("/Shared");
    expect(readListing(area.data.listing, "p2")?.folder).toBe("/Other");
  });

  it("goes on after a change that failed", async () => {
    const area = memory();
    const set = area.set.bind(area);
    let failing = true;
    area.set = (items) => {
      if (failing) {
        failing = false;
        return Promise.reject(new Error("full"));
      }
      return set(items);
    };
    const first = saveListing(area, "listing", "p1", "/Shared", []);
    const second = saveListing(area, "listing", "p2", "/Other", []);
    await expect(first).rejects.toThrow("full");
    await second;
    expect(readListing(area.data.listing, "p2")?.folder).toBe("/Other");
  });

  it("ignores anything that is not a listing", () => {
    expect(readListing({ p: { folder: 3, names: [] } }, "p")).toBeUndefined();
    expect(readListing({ p: { folder: "/a", names: ["x", 4] } }, "p")).toEqual({ folder: "/a", names: ["x"] });
    expect(readListing(undefined, "p")).toBeUndefined();
  });
});
