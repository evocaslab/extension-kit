// A small GitHub Releases reader: the latest release and its named assets. `fetch` and the token are arguments;
// a private repository needs a fine-grained token with read-only "Contents" access.

export type GithubFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface GithubOptions {
  /** `owner/repo`. */
  repo: string;
  fetch: GithubFetch;
  /** Optional fine-grained read-only token (needed for a private repository). */
  token?: string;
  /** Defaults to `https://api.github.com`. */
  apiBase?: string;
}

export interface ReleaseAsset {
  id: number;
  name: string;
  size: number;
  /** API URL; download it with `Accept: application/octet-stream`. */
  url: string;
}

export interface LatestRelease {
  tag: string;
  name: string;
  assets: ReleaseAsset[];
}

export type GithubReason = "repo" | "http" | "shape" | "asset";

export class GithubError extends Error {
  readonly reason: GithubReason;
  readonly status: number | undefined;
  constructor(reason: GithubReason, detail: string, status?: number) {
    super(`${reason}: ${detail}`);
    this.name = "GithubError";
    this.reason = reason;
    this.status = status;
  }
}

function base(options: GithubOptions): string {
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(options.repo)) throw new GithubError("repo", "expected owner/repo");
  return trimTrailingSlashes(options.apiBase ?? "https://api.github.com");
}

// A loop, not `/\/+$/`: that expression takes quadratic time on a long run of slashes followed by another character.
function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end -= 1;
  return url.slice(0, end);
}

function headers(options: GithubOptions, accept: string): Record<string, string> {
  const result: Record<string, string> = { Accept: accept, "X-GitHub-Api-Version": "2022-11-28" };
  if (options.token !== undefined && options.token !== "") result.Authorization = `Bearer ${options.token}`;
  return result;
}

function parseAsset(value: unknown): ReleaseAsset {
  const item = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (typeof item.id !== "number" || typeof item.name !== "string" || typeof item.url !== "string") {
    throw new GithubError("shape", "asset without id, name or url");
  }
  return { id: item.id, name: item.name, size: typeof item.size === "number" ? item.size : 0, url: item.url };
}

/** Reads the latest published release of the repository. */
export async function latestRelease(options: GithubOptions): Promise<LatestRelease> {
  const response = await options.fetch(`${base(options)}/repos/${options.repo}/releases/latest`, {
    headers: headers(options, "application/vnd.github+json"),
  });
  if (!response.ok) throw new GithubError("http", `latest release answered ${String(response.status)}`, response.status);
  const body = (await response.json()) as Record<string, unknown>;
  if (typeof body.tag_name !== "string" || !Array.isArray(body.assets)) throw new GithubError("shape", "no tag or assets");
  return {
    tag: body.tag_name,
    name: typeof body.name === "string" ? body.name : body.tag_name,
    assets: body.assets.map(parseAsset),
  };
}

/** Downloads the bytes of the asset called `name` from `release`; throws `asset` when it is not there. */
export async function downloadAsset(
  options: GithubOptions,
  release: LatestRelease,
  name: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const asset = release.assets.find((candidate) => candidate.name === name);
  if (asset === undefined) throw new GithubError("asset", `${name} is not in ${release.tag}`);
  const response = await options.fetch(asset.url, { headers: headers(options, "application/octet-stream") });
  if (!response.ok) throw new GithubError("http", `${name} answered ${String(response.status)}`, response.status);
  return new Uint8Array(await response.arrayBuffer());
}
