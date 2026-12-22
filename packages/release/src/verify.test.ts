import { describe, expect, it } from "vitest";
import { fromBase64, isSemver, parseReleaseMeta, sha256Hex, verifyRelease, VerifyError } from "./verify";
import type { ReleaseMeta } from "./verify";

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

async function signed(zip: Uint8Array<ArrayBuffer>) {
  // A throwaway keypair made in the test; nothing real is used.
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, zip));
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const meta: ReleaseMeta = {
    version: "1.2.3",
    package: "demo",
    sha256: await sha256Hex(zip),
    signature: toBase64(signature),
  };
  return { meta, publicKey };
}

const zip = new Uint8Array([80, 75, 3, 4, 1, 2, 3, 4]);

describe("parseReleaseMeta", () => {
  const good = { version: "1.0.0", package: "demo", sha256: "a".repeat(64), signature: "QUJD" };

  it("accepts text and objects, and lower-cases the digest", () => {
    expect(parseReleaseMeta(JSON.stringify(good))).toEqual(good);
    expect(parseReleaseMeta({ ...good, sha256: "A".repeat(64) }).sha256).toBe("a".repeat(64));
  });

  it.each([
    ["not json", "{"],
    ["an array", []],
    ["null", null],
    ["no version", { ...good, version: undefined }],
    ["bad version", { ...good, version: "1.0" }],
    ["bad package", { ...good, package: "../x" }],
    ["short digest", { ...good, sha256: "abc" }],
    ["bad signature", { ...good, signature: "not base64!" }],
    ["number signature", { ...good, signature: 5 }],
  ])("rejects %s", (_name, input) => {
    expect(() => parseReleaseMeta(input)).toThrow(VerifyError);
  });
});

describe("isSemver", () => {
  it("accepts versions and refuses other text", () => {
    expect(isSemver("1.2.3")).toBe(true);
    expect(isSemver("1.2.3-rc.1")).toBe(true);
    expect(isSemver("1.2")).toBe(false);
    expect(isSemver("v1.2.3")).toBe(false);
  });
});

describe("base64 and digest", () => {
  it("decodes base64", () => {
    expect([...fromBase64("AQID")]).toEqual([1, 2, 3]);
  });

  it("hashes the empty input to the known SHA-256", async () => {
    expect(await sha256Hex(new Uint8Array(0))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});

describe("verifyRelease", () => {
  it("accepts a good zip with a raw key and with a base64 key", async () => {
    const { meta, publicKey } = await signed(zip);
    expect(await verifyRelease(zip, meta, publicKey)).toEqual(meta);
    expect(await verifyRelease(zip, meta, toBase64(publicKey))).toEqual(meta);
  });

  it("uses an injected subtle", async () => {
    const { meta, publicKey } = await signed(zip);
    const used: string[] = [];
    const real = crypto.subtle;
    const subtle = {
      digest: (...args: Parameters<SubtleCrypto["digest"]>) => (used.push("digest"), real.digest(...args)),
      importKey: (...args: Parameters<SubtleCrypto["importKey"]>) => (used.push("importKey"), real.importKey(...args)),
      verify: (...args: Parameters<SubtleCrypto["verify"]>) => (used.push("verify"), real.verify(...args)),
    } as unknown as SubtleCrypto;
    await verifyRelease(zip, meta, publicKey, { subtle });
    expect(used).toEqual(["digest", "importKey", "verify"]);
  });

  it("refuses changed bytes as a digest error", async () => {
    const { meta, publicKey } = await signed(zip);
    const other = new Uint8Array([...zip, 9]);
    await expect(verifyRelease(other, meta, publicKey)).rejects.toMatchObject({ reason: "digest" });
  });

  it("refuses a signature from another key", async () => {
    const { meta } = await signed(zip);
    const { publicKey: stranger } = await signed(zip);
    await expect(verifyRelease(zip, meta, stranger)).rejects.toMatchObject({ reason: "signature" });
  });

  it("refuses a wrong signature with a matching digest", async () => {
    const { meta, publicKey } = await signed(zip);
    const bad = { ...meta, signature: toBase64(new Uint8Array(64)) };
    await expect(verifyRelease(zip, bad, publicKey)).rejects.toMatchObject({ reason: "signature" });
  });

  it("refuses a malformed key", async () => {
    const { meta } = await signed(zip);
    await expect(verifyRelease(zip, meta, new Uint8Array(3))).rejects.toMatchObject({ reason: "key" });
  });
});
