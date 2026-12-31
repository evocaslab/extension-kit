// Nextcloud through the person's own signed-in session: the session cookies of this browser plus the request token
// that the Files page carries, the same way the web interface calls WebDAV. No password, app password or API key, and
// `cache: "no-store"` keeps the documents out of the browser's disk cache.

import { NextcloudError } from "./errors";
import type { Message, NextcloudKey } from "./errors";
import { fetchPrivately, isRedirect, originOf } from "./send";

export interface Folder {
  /** Server address including a sub-path, without a trailing slash. */
  base: string;
  /** Folder inside the person's files: `/` or `/Reports/2026`. */
  dir: string;
}

export interface Entry {
  name: string;
  size: number;
  modified: string;
}

export interface Session {
  user: string;
  token: string;
}

/** What the calls may be given instead of the browser's own. */
export interface Options {
  /** Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Defaults to `DOMParser`; without one (a service worker) `listFiles` reads the answer itself. */
  parseXml?: (text: string) => Document;
  /** `createFile` only: replace a file of that name (default off: an existing file is refused as `error.exists`). */
  overwrite?: boolean;
}

/** The folder behind an address copied from the browser while the folder is open in Nextcloud Files. */
export function parseFolderUrl(input: string): Folder {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new NextcloudError("error.url");
  }
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) {
    throw new NextcloudError("error.https");
  }
  const found = /^(.*?)(?:\/index\.php)?\/apps\/files(?:\/|$)/.exec(url.pathname);
  if (!found) {
    throw new NextcloudError("error.notFiles");
  }
  const parts = (url.searchParams.get("dir") ?? "/").split("/").filter((p) => p !== "");
  if (parts.some((p) => p === "." || p === "..")) {
    throw new NextcloudError("error.path");
  }
  return { base: `${url.origin}${found[1] ?? ""}`, dir: `/${parts.join("/")}` };
}

/** Where a result goes: the folder itself, or with an address another folder of the same server. */
export function saveFolder(source: Folder, address: string): Folder {
  if (address.trim() === "") {
    return source;
  }
  const target = parseFolderUrl(address);
  if (target.base !== source.base) {
    throw new NextcloudError("error.saveServer");
  }
  return target;
}

/** The host permission to ask for: this server only. */
export function originPattern(folder: Folder): string {
  const url = new URL(folder.base);
  return `${url.protocol}//${url.hostname}/*`;
}

export function unescapeHtml(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, code: string) => {
    if (code.startsWith("#")) {
      const hex = code[1]?.toLowerCase() === "x";
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return point <= 0x10ffff ? String.fromCodePoint(point) : all;
    }
    const name = code.toLowerCase();
    return (Object.hasOwn(named, name) ? named[name] : undefined) ?? all;
  });
}

/** The user and request token of a Files page's `<head>`; nothing for a sign-in page. */
export function parseSession(html: string): Session | undefined {
  const head = /<head\b[^>]*>/i.exec(html)?.[0] ?? "";
  const token = /\sdata-requesttoken="([^"]*)"/.exec(head)?.[1];
  const user = /\sdata-user="([^"]*)"/.exec(head)?.[1];
  return token && user ? { token: unescapeHtml(token), user: unescapeHtml(user) } : undefined;
}

export function davUrl(folder: Folder, user: string, name = ""): string {
  const parts = [user, ...folder.dir.split("/"), name].filter((p) => p !== "").map(encodeURIComponent);
  return `${folder.base}/remote.php/dav/files/${parts.join("/")}${name === "" ? "/" : ""}`;
}

/** Every request with the token goes to the folder's own server only. */
async function send(url: string, init: RequestInit, options: Options): Promise<Response> {
  try {
    return await fetchPrivately(url, { ...init, credentials: "include", cache: "no-store" }, options.fetch);
  } catch (error) {
    throw error instanceof NextcloudError ? error : new NextcloudError("error.unreachable");
  }
}

/**
 * The Files page. It is asked with cookies alone, which the browser keeps to their own host, so redirects are followed:
 * where a signed-in person ends is not where a stranger does. What another origin answers is not read.
 */
async function filesPage(folder: Folder, ask: typeof fetch): Promise<Response> {
  const url = `${folder.base}/index.php/apps/files/`;
  const init: RequestInit = { method: "GET", credentials: "include", cache: "no-store" };
  const from = originOf(url);
  let page: Response;
  try {
    page = await ask(url, init);
  } catch {
    // The browser fails alike without a connection and when it may not open the address of a redirect.
    const first = await ask(url, { ...init, redirect: "manual" }).catch(() => undefined);
    throw first && isRedirect(first)
      ? new NextcloudError("error.redirectedUnknown", { from })
      : new NextcloudError("error.unreachable");
  }
  if (page.url !== "" && originOf(page.url) !== from) {
    await page.body?.cancel();
    throw new NextcloudError("error.redirected", { from, to: originOf(page.url) });
  }
  return page;
}

function why(status: number, saving = false): Message {
  switch (status) {
    case 401:
      return { key: "why.401" };
    case 403:
      return { key: saving ? "why.save403" : "why.403" };
    case 404:
      return { key: "why.404" };
    case 412:
      return { key: "why.412" };
    case 413:
      return { key: "why.413" };
    case 423:
      return { key: "why.423" };
    case 507:
      return { key: "why.507" };
    default:
      return { key: "why.other", params: { status } };
  }
}

/**
 * The reason in a Sabre error body (`<s:message>`), on one line, without the request token or anything else that looks
 * like a token; `undefined` for an empty reason and for any other body (a proxy's error page).
 */
export function serverReason(body: string, token: string): string | undefined {
  // The Sabre namespace as a declared xmlns value, not a substring anywhere in the body
  if (!/\sxmlns(?::[\w-]+)?\s*=\s*(["'])http:\/\/sabredav\.org\/ns\1/.test(body)) {
    return undefined;
  }
  // Neither attributes nor text hold a raw "<" in XML: stopping there keeps the match linear on a hostile body.
  const found = /<(?:[\w-]+:)?message(?:\s[^<>]*)?(?<!\/)>([^<]*)<\/(?:[\w-]+:)?message>/.exec(body)?.[1];
  const reason = unescapeHtml(found ?? "")
    .replaceAll(token, "[...]")
    .replace(/[\w+/=:-]{32,}/g, (run) => (/[A-Za-z0-9+=]{32}/.test(run) ? "[...]" : run))
    .replace(/\s+/g, " ")
    .trim();
  return reason === "" ? undefined : reason.slice(0, 300);
}

/** The error of a refused request: what happened and what to do, followed by the server's own reason if it gave one. */
async function refused(res: Response, session: Session, key: NextcloudKey, params: NonNullable<Message["params"]>) {
  // 412 is the "do not overwrite" condition: the server's wording about it helps nobody.
  const reason = res.status === 412 ? undefined : serverReason(await res.text().catch(() => ""), session.token);
  return reason === undefined
    ? new NextcloudError(key, params)
    : new NextcloudError("error.withReason", { error: { key, params }, reason });
}

/** Opens the session of the signed-in person from the Files page. */
export async function openSession(folder: Folder, options: Options = {}): Promise<Session> {
  const page = await filesPage(folder, options.fetch ?? ((input, init) => fetch(input, init)));
  const session = page.ok ? parseSession(await page.text()) : undefined;
  if (!session) {
    throw new NextcloudError("error.signIn");
  }
  return session;
}

/** One `<response>` of a multistatus, as far as a listing needs it. */
interface Listed {
  href: string;
  collection: boolean;
  size: string;
  modified: string;
}

function fromDocument(xml: Document): Listed[] {
  return Array.from(xml.getElementsByTagNameNS("DAV:", "response"), (item) => {
    const field = (tag: string) => item.getElementsByTagNameNS("DAV:", tag)[0]?.textContent ?? "";
    return {
      href: field("href"),
      collection: item.getElementsByTagNameNS("DAV:", "collection").length > 0,
      size: field("getcontentlength"),
      modified: field("getlastmodified"),
    };
  });
}

/** The same without a DOM. Split at the closing tags, so that a hostile body is still read in linear time. */
function fromText(text: string): Listed[] {
  return text
    .split(/<\/(?:[\w-]+:)?response\s*>/)
    .slice(0, -1)
    .map((item) => {
      const field = (tag: string) =>
        unescapeHtml(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^<>]*)?(?<!/)>([^<]*)<`).exec(item)?.[1] ?? "");
      return {
        href: field("href"),
        collection: /<(?:[\w-]+:)?collection[\s/>]/.test(item),
        size: field("getcontentlength"),
        modified: field("getlastmodified"),
      };
    });
}

function listed(text: string, parseXml: Options["parseXml"]): Listed[] {
  if (parseXml) {
    return fromDocument(parseXml(text));
  }
  return typeof DOMParser === "undefined"
    ? fromText(text)
    : fromDocument(new DOMParser().parseFromString(text, "application/xml"));
}

/** The files of the folder, by name (natural order). `~$name` lock files of desktop editors are left out. */
export async function listFiles(folder: Folder, session: Session, options: Options = {}): Promise<Entry[]> {
  const res = await send(
    davUrl(folder, session.user),
    {
      method: "PROPFIND",
      headers: { requesttoken: session.token, Depth: "1", "Content-Type": "application/xml" },
      body:
        '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop>' +
        "<d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>",
    },
    options,
  );
  if (res.status !== 207) {
    throw await refused(res, session, "error.list", { why: why(res.status) });
  }
  const entries: Entry[] = [];
  for (const { href, collection, size, modified } of listed(await res.text(), options.parseXml)) {
    if (collection || href.endsWith("/")) {
      continue;
    }
    const name = decodeURIComponent(href.slice(href.lastIndexOf("/") + 1));
    if (!name.startsWith("~$")) {
      entries.push({ name, size: Number(size), modified });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** The entries whose name ends with one of the extensions (`[".docx"]`), compared without case. */
export function withExtension(entries: readonly Entry[], extensions: readonly string[]): Entry[] {
  const endings = extensions.map((extension) => extension.toLowerCase());
  return entries.filter((entry) => endings.some((ending) => entry.name.toLowerCase().endsWith(ending)));
}

export async function readFile(
  folder: Folder,
  session: Session,
  name: string,
  options: Options = {},
): Promise<Uint8Array> {
  const res = await send(
    davUrl(folder, session.user, name),
    { method: "GET", headers: { requesttoken: session.token } },
    options,
  );
  if (!res.ok) {
    throw await refused(res, session, "error.read", { name, why: why(res.status) });
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Like `readFile`, but `undefined` for a file that is not there (`404`). */
export async function readFileIfExists(
  folder: Folder,
  session: Session,
  name: string,
  options: Options = {},
): Promise<Uint8Array | undefined> {
  const res = await send(
    davUrl(folder, session.user, name),
    { method: "GET", headers: { requesttoken: session.token } },
    options,
  );
  if (res.status === 404) {
    return undefined;
  }
  if (!res.ok) {
    throw await refused(res, session, "error.read", { name, why: why(res.status) });
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Creates the folder itself (its parent must exist); a folder that is already there is fine. */
export async function createFolder(folder: Folder, session: Session, options: Options = {}): Promise<void> {
  const res = await send(
    davUrl(folder, session.user),
    { method: "MKCOL", headers: { requesttoken: session.token } },
    options,
  );
  // 405 is Nextcloud's answer for a folder that exists.
  if (res.status !== 201 && res.status !== 405) {
    throw await refused(res, session, "error.createFolder", { dir: folder.dir, why: why(res.status, true) });
  }
}

/** Deletes one file of the folder; a file that is already gone is fine. */
export async function deleteFile(
  folder: Folder,
  session: Session,
  name: string,
  options: Options = {},
): Promise<void> {
  // These addresses name the folder itself or its parent, and DELETE takes a folder with everything in it.
  if (name === "" || name === "." || name === "..") {
    throw new NextcloudError("error.path");
  }
  const res = await send(
    davUrl(folder, session.user, name),
    { method: "DELETE", headers: { requesttoken: session.token } },
    options,
  );
  if (res.status !== 204 && res.status !== 404) {
    throw await refused(res, session, "error.delete", { name, why: why(res.status) });
  }
}

/** Upload a file; an existing file of that name is refused (`error.exists`) unless `options.overwrite` is true. */
export async function createFile(
  folder: Folder,
  session: Session,
  name: string,
  data: Uint8Array,
  contentType = "application/octet-stream",
  options: Options = {},
): Promise<void> {
  const res = await send(
    davUrl(folder, session.user, name),
    {
      method: "PUT",
      headers: {
        requesttoken: session.token,
        ...(options.overwrite ? {} : { "If-None-Match": "*" }),
        "Content-Type": contentType,
      },
      body: new Blob([data.slice()]),
    },
    options,
  );
  if (res.status === 412 && !options.overwrite) {
    throw new NextcloudError("error.exists", { name });
  }
  if (res.status !== 201 && res.status !== 204) {
    throw await refused(res, session, "error.save", { name, why: why(res.status, true) });
  }
}

/**
 * Whether this account may create files in the folder (`oc:permissions` of the folder itself holds `C`);
 * `undefined` when the server does not say.
 */
export async function mayCreate(folder: Folder, session: Session, options: Options = {}): Promise<boolean | undefined> {
  const res = await send(
    davUrl(folder, session.user),
    {
      method: "PROPFIND",
      headers: { requesttoken: session.token, Depth: "0", "Content-Type": "application/xml" },
      body:
        '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop>' +
        "<oc:permissions/></d:prop></d:propfind>",
    },
    options,
  );
  if (res.status !== 207) {
    throw await refused(res, session, "error.folder", { dir: folder.dir, why: why(res.status) });
  }
  const letters = /<(?:[\w-]+:)?permissions(?:\s[^>]*)?(?<!\/)>([A-Z]+)</.exec(await res.text())?.[1];
  return letters?.includes("C");
}
