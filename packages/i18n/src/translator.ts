// Messages as data: an error or a status carries a key and values, and the page words it in the language in use.

/** A message key with its values; a value that is itself a message is worded first. */
export interface Message<K extends string = string> {
  key: K;
  params?: Readonly<Record<string, string | number | Message<K>>>;
}

export type Params = Readonly<Record<string, string | number>>;
export type Translate<K extends string = string> = (key: K, params?: Params) => string;

export interface TranslatorOptions<K extends string> {
  /** The default language (English): every key is here, and it answers when another language lacks a key. */
  defaults: Readonly<Record<K, string>>;
  /** The other languages by code; a language may lack keys. */
  locales: Readonly<Record<string, Readonly<Partial<Record<K, string>>>>>;
  /** The code in use, read at every call so a switch takes effect at once (`() => locale.value` in Vue). */
  locale: () => string;
}

/** Puts `{name}` placeholders in; an unknown name stays as written. */
export function fill(text: string, params: Params = {}): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String((Object.hasOwn(params, name) ? params[name] : undefined) ?? whole));
}

/** The translator of a language: its text, else the default's, with the placeholders filled in. */
export function createTranslator<K extends string>(options: TranslatorOptions<K>): Translate<K> {
  return (key, params) => {
    const text = options.locales[options.locale()]?.[key] ?? options.defaults[key];
    return fill(text, params);
  };
}

/** The sentence of a message, nested messages first. */
export function renderMessage<K extends string>(t: Translate<K>, message: Message<K>): string {
  const params: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(message.params ?? {})) {
    params[name] = typeof value === "object" ? renderMessage(t, value) : value;
  }
  return t(message.key, params);
}
