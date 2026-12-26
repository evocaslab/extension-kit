// The one error of the updater. It carries a stable code and values, never a sentence: the app words it.
import { StoreError } from "@evocaslab/extension-store-client";
import type { ErrorCode } from "@evocaslab/extension-store-client";

import { NextcloudError } from "../../nextcloud/src/index";
import type { NextcloudKey } from "../../nextcloud/src/index";

export type UpdateErrorCode =
  /** The release or its package was refused (the codes of the store client's release check). */
  | Exclude<ErrorCode, "fetch_failed">
  /** The address of the source cannot be used; for a Nextcloud folder `cause` is the `NextcloudError`. */
  | "bad_address"
  /** The person did not allow the extension to reach the server. */
  | "access_denied"
  /** No answer, or the connection broke while reading (`address`). */
  | "unreachable"
  /** The Nextcloud server did not show a signed-in person (`address` and `status` when it refused the request). */
  | "sign_in"
  /** The server has no such file: 404 (`address`, `status`). */
  | "missing"
  /** The server sends the request on, which was not followed (`address`, and `to` when it is known); `cause` words it. */
  | "redirected"
  /** The server refused access: 401 or 403 (`address`, `status`). */
  | "refused"
  /** Any other failed answer (`address`, `status`). */
  | "server_error"
  /** The chosen files are not exactly one `release.json`, one `release.json.sig` and one zip. */
  | "files_incomplete"
  /** This browser has no folder picker. */
  | "no_picker"
  /** The person closed the folder picker. */
  | "no_folder"
  /** The person did not allow writing to the folder. */
  | "folder_denied"
  /** The folder is not the one this extension runs from. */
  | "wrong_folder"
  /** Writing stopped (`path` when a file of the release was being written, `detail`). Running it again repairs it. */
  | "write_failed"
  /** Anything else, for example the browser's own storage (`detail`, `cause`). */
  | "other";

export interface UpdateErrorParams {
  /** The address that was asked, as it was asked: mask it before showing when the address itself is a secret. */
  address?: string;
  status?: number;
  /** Where the server sent the request on to. */
  to?: string;
  path?: string;
  /** Technical text in English, for a details view. */
  detail?: string;
}

export class UpdateError extends Error {
  constructor(
    readonly code: UpdateErrorCode,
    readonly params: Readonly<UpdateErrorParams> = {},
    cause?: unknown,
  ) {
    super(params.detail === undefined ? code : `${code}: ${params.detail}`, cause === undefined ? {} : { cause });
    this.name = "UpdateError";
  }
}

export function detailOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const REDIRECT_KEYS: readonly NextcloudKey[] = ["error.redirected", "error.redirectedUnknown"];
const ADDRESS_KEYS: readonly NextcloudKey[] = ["error.url", "error.https", "error.notFiles", "error.path"];

/** Whatever was thrown as an `UpdateError`; `trouble` is what went wrong with a request on the way, if anything did. */
export function toUpdateError(error: unknown, trouble?: UpdateError): UpdateError {
  if (error instanceof UpdateError) {
    return error;
  }
  if (error instanceof StoreError && error.code !== "fetch_failed") {
    // The store client gives no reason for this one: its limits are the signed size and a cap for the release's own files.
    const detail = error.code === "too_large" ? "larger than the release allows" : error.message;
    return new UpdateError(error.code, { detail }, error);
  }
  if (error instanceof NextcloudError) {
    if (REDIRECT_KEYS.includes(error.text.key)) {
      const { from, to } = error.text.params ?? {};
      return new UpdateError(
        "redirected",
        { ...(typeof from === "string" ? { address: from } : {}), ...(typeof to === "string" ? { to } : {}) },
        error,
      );
    }
    if (error.text.key === "error.signIn") {
      return new UpdateError("sign_in", trouble?.params, error);
    }
    if (ADDRESS_KEYS.includes(error.text.key)) {
      return new UpdateError("bad_address", {}, error);
    }
    if (trouble) {
      return new UpdateError(trouble.code, trouble.params, error);
    }
  }
  return trouble ?? new UpdateError("other", { detail: detailOf(error) }, error);
}
