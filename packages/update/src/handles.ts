// The chosen folder between visits. The browser keeps a folder handle in IndexedDB only.
import type { Dir } from "../../shell/src/release";

/** The browser's directory handle, as far as it is used here. */
export interface FolderHandle extends Dir {
  readonly name: string;
  queryPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
}

/** Where the handle is kept. Keep these names for good: another name forgets the folder of every installed copy. */
export interface HandlePlace {
  database: string;
  store: string;
  key: string;
}

export interface Handles {
  get: () => Promise<FolderHandle | undefined>;
  put: (folder: FolderHandle) => Promise<void>;
  remove: () => Promise<void>;
}

export function openHandles({ database, store, key }: HandlePlace, factory: () => IDBFactory): Handles {
  const failure = (error: DOMException | null) => error ?? new Error("IndexedDB");

  const open = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const request = factory().open(database, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(store);
      };
      request.onsuccess = () => {
        resolve(request.result);
      };
      request.onerror = () => {
        reject(failure(request.error));
      };
    });

  const run = async <T>(mode: IDBTransactionMode, work: (objects: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const request = work(transaction.objectStore(store));
        // Not at the request's success: the extension reloads right after this, and the write must be on the disk.
        transaction.oncomplete = () => {
          resolve(request.result);
        };
        transaction.onabort = () => {
          reject(failure(transaction.error));
        };
      });
    } finally {
      db.close();
    }
  };

  return {
    get: async () => (await run<unknown>("readonly", (objects) => objects.get(key))) as FolderHandle | undefined,
    put: async (folder) => {
      await run("readwrite", (objects) => objects.put(folder, key));
    },
    remove: async () => {
      await run("readwrite", (objects) => objects.delete(key));
    },
  };
}
