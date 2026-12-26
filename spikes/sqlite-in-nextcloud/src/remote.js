// The folder on the server, through the kit's Nextcloud part. Files are only created, never replaced, so no version
// (ETag) has to be compared: a proxy that changes ETags does no harm.
import {
  createFile,
  createFolder,
  deleteFile,
  listFiles,
  NextcloudError,
  openSession,
  parseFolderUrl,
  readFileIfExists,
} from "../../../packages/nextcloud/src/index";

export async function openRemote(address) {
  const folder = parseFolderUrl(address);
  const session = await openSession(folder);
  return {
    /** Server, account and folder: a database belongs to one of them (`Store.bind`). */
    place: JSON.stringify([folder.base, session.user, folder.dir]),
    prepare: () => createFolder(folder, session),
    list: () => listFiles(folder, session),
    read: (name) => readFileIfExists(folder, session, name),
    remove: (name) => deleteFile(folder, session, name),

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
  };
}
