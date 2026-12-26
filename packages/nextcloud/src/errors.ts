// Errors carry a message key and values, never a finished sentence: the app words them in the language in use. The keys
// are in `messages.ts` (English and Ukrainian); an app adds them to its own dictionaries.

export type NextcloudKey =
  | "error.url"
  | "error.https"
  | "error.notFiles"
  | "error.path"
  | "error.saveServer"
  | "error.unreachable"
  | "error.redirected"
  | "error.redirectedSave"
  | "error.redirectedUnknown"
  | "error.signIn"
  | "error.list"
  | "error.read"
  | "error.save"
  | "error.exists"
  | "error.folder"
  | "error.createFolder"
  | "error.delete"
  | "error.withReason"
  | "why.401"
  | "why.403"
  | "why.save403"
  | "why.404"
  | "why.412"
  | "why.413"
  | "why.423"
  | "why.507"
  | "why.other";

/** The same shape as the `i18n` package's `Message`, so `renderMessage` words it. */
export interface Message {
  key: NextcloudKey;
  params?: Readonly<Record<string, string | number | Message>>;
}

export class NextcloudError extends Error {
  readonly text: Message;

  constructor(key: NextcloudKey, params?: Message["params"]) {
    super(key);
    this.name = "NextcloudError";
    this.text = params ? { key, params } : { key };
  }
}
