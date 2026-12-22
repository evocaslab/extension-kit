// Which release files to delete from a folder so that only the newest `keep` versions stay.

const SEMVER_PART = String.raw`(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?`;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

interface Parsed {
  version: string;
  nums: [number, number, number];
  pre: string | undefined;
}

function compareIdentifiers(a: string, b: string): number {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum) return Number(a) - Number(b);
  if (aNum) return -1;
  if (bNum) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function compare(a: Parsed, b: Parsed): number {
  for (let index = 0; index < 3; index += 1) {
    const diff = (a.nums[index] ?? 0) - (b.nums[index] ?? 0);
    if (diff !== 0) return diff;
  }
  if (a.pre === b.pre) return 0;
  if (a.pre === undefined) return 1;
  if (b.pre === undefined) return -1;
  const left = a.pre.split(".");
  const right = b.pre.split(".");
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const l = left[index];
    const r = right[index];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    const diff = compareIdentifiers(l, r);
    if (diff !== 0) return diff;
  }
  return 0;
}

export interface RetentionPlan {
  /** Versions that stay (newest first). */
  keep: string[];
  /** File names to delete: each `.zip` with its `.zip.sig`, together. */
  remove: string[];
}

/**
 * Plans the cleanup of `<package>-<semver>.zip` and `<package>-<semver>.zip.sig` files. Other names are never touched.
 * `keep` is clamped to 1..3; `justWrittenVersion` is never deleted, even when it is old.
 */
export function planRetention(
  filenames: readonly string[],
  packageName: string,
  keep: number,
  justWrittenVersion: string,
): RetentionPlan {
  const limit = Math.min(3, Math.max(1, Math.floor(Number.isFinite(keep) ? keep : 1)));
  const pattern = new RegExp(`^${escapeRegExp(packageName)}-${SEMVER_PART}\\.zip(\\.sig)?$`);
  const byVersion = new Map<string, { parsed: Parsed; names: string[] }>();
  for (const name of filenames) {
    const match = pattern.exec(name);
    if (match === null) continue;
    const major = match[1] ?? "0";
    const minor = match[2] ?? "0";
    const patch = match[3] ?? "0";
    const pre = match[4];
    const version = `${major}.${minor}.${patch}${pre === undefined ? "" : `-${pre}`}`;
    const entry = byVersion.get(version) ?? {
      parsed: { version, nums: [Number(major), Number(minor), Number(patch)], pre },
      names: [],
    };
    entry.names.push(name);
    byVersion.set(version, entry);
  }
  const ordered = [...byVersion.values()].sort((a, b) => compare(b.parsed, a.parsed));
  const kept = new Set<string>(ordered.slice(0, limit).map((entry) => entry.parsed.version));
  if (byVersion.has(justWrittenVersion)) kept.add(justWrittenVersion);
  const remove = ordered
    .filter((entry) => !kept.has(entry.parsed.version))
    .reverse()
    .flatMap((entry) => entry.names.sort());
  return { keep: ordered.filter((entry) => kept.has(entry.parsed.version)).map((entry) => entry.parsed.version), remove };
}
