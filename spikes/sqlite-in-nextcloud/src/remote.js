// The folder on the server, through the kit's Nextcloud part. The kit has no ETag yet: reading one and replacing a file
// only if it is still that version are written here, and belong into the kit if this goes on.
import {
  createFile,
  createFolder,
  davUrl,
  deleteFile,
  fetchPrivately,
  listFiles,
  NextcloudError,
  openSession,
  parseFolderUrl,
} from "../../../packages/nextcloud/src/index";

const refused = (what, name, status) => new Error(`${what} ${name}: status ${status}`);

export async function openRemote(address) {
  const folder = parseFolderUrl(address);
  const session = await openSession(folder);
  await createFolder(folder, session);
  const ask = (name, init) =>
    fetchPrivately(davUrl(folder, session.user, name), {
      ...init,
      headers: { requesttoken: session.token, ...init.headers },
      credentials: "include",
      cache: "no-store",
    });

  return {
    list: () => listFiles(folder, session),
    remove: (name) => deleteFile(folder, session, name),

    /** `{ bytes, etag }`, or `undefined` for a file that is not there. */
    async read(name) {
      const res = await ask(name, { method: "GET" });
      if (res.status === 404) return undefined;
      if (!res.ok) throw refused("read", name, res.status);
      return { bytes: new Uint8Array(await res.arrayBuffer()), etag: res.headers.get("ETag") };
    },

    /** False when a file of that name exists (`If-None-Match: *`). */
    async create(name, bytes) {
      try {
        await createFile(folder, session, name, bytes);
        return true;
      } catch (error) {
        if (error instanceof NextcloudError && error.text.key === "error.exists") return false;
        throw error;
      }
    },

    /** False when the file is no longer the version with this ETag. */
    async replace(name, bytes, etag) {
      // Without a strong ETag there is no condition to send, and an unconditional write is never made.
      if (!etag || etag.startsWith("W/")) throw new Error(`${name}: the server gave no strong ETag`);
      const res = await ask(name, { method: "PUT", headers: { "If-Match": etag }, body: new Blob([bytes]) });
      if (res.status === 412) return false;
      if (!res.ok) throw refused("replace", name, res.status);
      return true;
    },
  };
}
