// Requests that carry something meant for one server only: a request token, an authorization, a document. A redirect is
// never followed with them.
import { NextcloudError } from "./errors";

const READS: readonly string[] = ["GET", "HEAD", "PROPFIND"];
const REDIRECTS: readonly number[] = [301, 302, 303, 307, 308];

/** With `redirect: "manual"` a browser shows only that there was a redirect; other runtimes show its status. */
export function isRedirect(answer: Response): boolean {
  return answer.type === "opaqueredirect" || REDIRECTS.includes(answer.status);
}

export const originOf = (address: string): string => new URL(address).origin;

/** The address without its query, for a person to read. */
function shown(address: string): string {
  const { origin, pathname } = new URL(address);
  return origin + pathname;
}

const lastName = (address: string): string => new URL(address).pathname.split("/").filter((part) => part !== "").at(-1) ?? "";

/** Where a request ends when it is asked as a stranger: no headers, no cookies, no body. */
async function finalAddress(url: string, ask: typeof fetch): Promise<string | undefined> {
  try {
    const answer = await ask(url, { credentials: "omit", cache: "no-store" });
    await answer.body?.cancel();
    return answer.url === "" || answer.url === url ? undefined : answer.url;
  } catch {
    return undefined;
  }
}

/**
 * `fetch` for a request with secrets in its headers, cookies or body. A redirected read is repeated once when the
 * same file is at another address of the same origin; anything else is refused with a `NextcloudError` that names the
 * address found (`error.redirected`, `error.redirectedSave`, `error.redirectedUnknown`). A failed connection rejects as
 * `fetch` does.
 */
export async function fetchPrivately(
  url: string,
  init: RequestInit = {},
  ask: typeof fetch = (input, options) => fetch(input, options),
): Promise<Response> {
  const once: RequestInit = { ...init, redirect: "manual" };
  const answer = await ask(url, once);
  if (!isRedirect(answer)) {
    return answer;
  }
  const from = originOf(url);
  const target = await finalAddress(url, ask);
  if (target === undefined) {
    throw new NextcloudError("error.redirectedUnknown", { from });
  }
  if (!READS.includes((init.method ?? "GET").toUpperCase())) {
    throw new NextcloudError("error.redirectedSave", { from, to: shown(target) });
  }
  if (originOf(target) !== from) {
    throw new NextcloudError("error.redirected", { from, to: originOf(target) });
  }
  // Another name is another thing, most likely a sign-in page: it must not be taken for the file.
  if (lastName(target) !== lastName(url)) {
    throw new NextcloudError("error.redirected", { from, to: shown(target) });
  }
  const repeated = await ask(target, once);
  if (isRedirect(repeated)) {
    throw new NextcloudError("error.redirectedUnknown", { from });
  }
  return repeated;
}
