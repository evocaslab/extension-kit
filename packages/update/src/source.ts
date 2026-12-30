// Where the files of a release are read from. Every source ends as "give me the file of this name", so the checks that
// follow are the same for all of them.
import { fetchPrivately, openSession, parseFolderUrl, readFile } from "../../nextcloud/src/index";
import { UpdateError } from "./errors";
import type { UpdateErrorCode, UpdateErrorParams } from "./errors";

export type UpdateSource =
  /** A folder of the signed-in person, by the address the browser shows for it in Nextcloud Files. */
  | { kind: "nextcloud"; address: string }
  /** Any folder on the web: a file is `<address>/<name>`, asked with these headers and without cookies. A redirect to another origin is refused when there are headers. */
  | { kind: "base"; address: string; headers?: Readonly<Record<string, string>> };

export type ReadFile = (name: string) => Promise<Response>;

/** A `fetch` that stops an answer over the limit while it is read, and remembers what went wrong with the last request. */
export interface Watched {
  fetch: typeof fetch;
  trouble: UpdateError | undefined;
}

function codeOf(status: number): UpdateErrorCode {
  if (status === 404) {
    return "missing";
  }
  return status === 401 || status === 403 ? "refused" : "server_error";
}

export function watch(ask: typeof fetch, maxBytes: number): Watched {
  const watched: Watched = {
    trouble: undefined,
    fetch: async (input, init) => {
      const address = input instanceof Request ? input.url : String(input);
      const fail = (code: UpdateErrorCode, params: UpdateErrorParams = {}, cause?: unknown): UpdateError => {
        const error = new UpdateError(code, { address, ...params }, cause);
        watched.trouble ??= error;
        return error;
      };
      watched.trouble = undefined;
      let answer: Response;
      try {
        answer = await ask(input, init);
      } catch (cause) {
        throw fail("unreachable", {}, cause);
      }
      if (answer.type === "opaqueredirect") {
        return answer;
      }
      if (!answer.ok) {
        // Only noted: the Nextcloud client still reads the server's reason from the answer.
        fail(codeOf(answer.status), { status: answer.status });
      }
      if (!answer.body) {
        return answer;
      }
      const reader = answer.body.getReader();
      let total = 0;
      const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
        async pull(controller) {
          try {
            const { done, value } = await reader.read();
            if (done) {
              controller.close();
              return;
            }
            total += value.length;
            if (total <= maxBytes) {
              controller.enqueue(value);
              return;
            }
          } catch (cause) {
            controller.error(fail("unreachable", {}, cause));
            return;
          }
          // The length the server names is not trusted: this counts what really came.
          controller.error(fail("too_large", { detail: `larger than ${String(maxBytes)} bytes` }));
          await reader.cancel().catch(() => undefined);
        },
        cancel: (reason) => reader.cancel(reason),
      });
      const limited = new Response(body, { status: answer.status, headers: answer.headers });
      // Where the answer came from, which a made response does not know.
      return Object.defineProperty(limited, "url", { value: answer.url });
    },
  };
  return watched;
}

/** https only (http for this computer), and nothing in the address that joining a file name would break. */
function baseAddress(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch (cause) {
    throw new UpdateError("bad_address", {}, cause);
  }
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  // `search` and `hash` are empty for a bare `?` or `#`, which `href` still carries.
  if ((url.protocol !== "https:" && !local) || url.username + url.password !== "" || /[?#]/.test(url.href)) {
    throw new UpdateError("bad_address");
  }
  let base = url.href;
  while (base.endsWith("/")) {
    base = base.slice(0, -1);
  }
  return base;
}

export async function openSource(source: UpdateSource, watched: Watched): Promise<ReadFile> {
  const options = { fetch: watched.fetch };
  if (source.kind === "nextcloud") {
    const folder = parseFolderUrl(source.address);
    const session = await openSession(folder, options);
    return async (name) => new Response(new Uint8Array(await readFile(folder, session, name, options)));
  }
  const base = baseAddress(source.address);
  const headers = { ...source.headers };
  const init: RequestInit = { headers, credentials: "omit", cache: "no-store" };
  // Without headers there is nothing to keep from another server, and the release proves itself by its signature.
  const ask = Object.keys(headers).length === 0 ? watched.fetch : (url: string, more: RequestInit) => fetchPrivately(url, more, watched.fetch);
  return (name) => ask(`${base}/${encodeURIComponent(name)}`, init);
}

/** The three files a person chose: exactly one of each, and none over the limit. */
export function openFiles(files: readonly File[], maxBytes: number): ReadFile {
  const chosen = [
    files.filter((file) => file.name === "release.json"),
    files.filter((file) => file.name === "release.json.sig"),
    files.filter((file) => file.name.toLowerCase().endsWith(".zip")),
  ];
  if (chosen.some((found) => found.length !== 1)) {
    throw new UpdateError("files_incomplete");
  }
  const byName = new Map(chosen.flat().map((file) => [file.name, file]));
  return (name) => {
    const file = byName.get(name);
    if (!file) {
      return Promise.reject(new UpdateError("unknown_artifact", { detail: name }));
    }
    if (file.size > maxBytes) {
      return Promise.reject(new UpdateError("too_large", { detail: name }));
    }
    return Promise.resolve(new Response(file));
  };
}
