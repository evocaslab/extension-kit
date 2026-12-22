// Release metadata (`release.json`) and the checks over the raw zip bytes: SHA-256 digest and Ed25519 signature.
// Web Crypto only; the crypto object and the public key are arguments.

export interface ReleaseMeta {
  version: string;
  package: string;
  /** Lower-case hex SHA-256 of the zip bytes. */
  sha256: string;
  /** Base64 Ed25519 signature over the zip bytes. */
  signature: string;
}

export type VerifyReason = "meta" | "digest" | "signature" | "key";

export class VerifyError extends Error {
  readonly reason: VerifyReason;
  constructor(reason: VerifyReason, detail: string) {
    super(`${reason}: ${detail}`);
    this.name = "VerifyError";
    this.reason = reason;
  }
}

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const HEX64 = /^[0-9a-f]{64}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Whether `text` is a plain semantic version (`1.2.3`, with optional pre-release and build parts). */
export function isSemver(text: string): boolean {
  return SEMVER.test(text);
}

/** Parses and validates `release.json` text (or an already parsed value); throws `VerifyError("meta")`. */
export function parseReleaseMeta(input: unknown): ReleaseMeta {
  let value = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      throw new VerifyError("meta", "not JSON");
    }
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new VerifyError("meta", "not an object");
  const record = value as Record<string, unknown>;
  const field = (name: string): string => {
    const item = record[name];
    if (typeof item !== "string" || item === "") throw new VerifyError("meta", `${name} missing`);
    return item;
  };
  const version = field("version");
  if (!isSemver(version)) throw new VerifyError("meta", "version is not semver");
  const pkg = field("package");
  if (!/^[A-Za-z0-9._-]+$/.test(pkg)) throw new VerifyError("meta", "package name is not plain");
  const sha256 = field("sha256").toLowerCase();
  if (!HEX64.test(sha256)) throw new VerifyError("meta", "sha256 is not 64 hex digits");
  const signature = field("signature");
  if (!BASE64.test(signature)) throw new VerifyError("meta", "signature is not base64");
  return { version, package: pkg, sha256, signature };
}

/** Decodes base64 (standard alphabet) to bytes. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Lower-case hex SHA-256 of `bytes`. */
export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>, subtle: SubtleCrypto = crypto.subtle): Promise<string> {
  const digest = new Uint8Array(await subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A raw 32-byte Ed25519 public key as bytes or base64 text. */
export type PublicKey = Uint8Array<ArrayBuffer> | string;

export interface VerifyOptions {
  subtle?: SubtleCrypto;
}

/**
 * Checks the zip bytes against the metadata: digest first, then the Ed25519 signature with `publicKey`.
 * Resolves with the metadata, throws `VerifyError` (`digest`, `signature` or `key`) otherwise.
 */
export async function verifyRelease(
  zip: Uint8Array<ArrayBuffer>,
  meta: ReleaseMeta,
  publicKey: PublicKey,
  options: VerifyOptions = {},
): Promise<ReleaseMeta> {
  const subtle = options.subtle ?? crypto.subtle;
  if ((await sha256Hex(zip, subtle)) !== meta.sha256.toLowerCase()) throw new VerifyError("digest", "sha256 differs");
  let key: CryptoKey;
  try {
    const raw = typeof publicKey === "string" ? fromBase64(publicKey) : publicKey;
    key = await subtle.importKey("raw", raw, { name: "Ed25519" }, false, ["verify"]);
  } catch {
    throw new VerifyError("key", "public key cannot be imported");
  }
  const ok = await subtle.verify({ name: "Ed25519" }, key, fromBase64(meta.signature), zip).catch(() => false);
  if (!ok) throw new VerifyError("signature", "Ed25519 signature does not match");
  return meta;
}
