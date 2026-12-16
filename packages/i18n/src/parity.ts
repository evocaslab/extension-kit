// A check for a consumer's own locale files: every language has every key of the default, no extra keys, and the same
// `{placeholders}`. Call it from a test of the app.

type Dictionary = Readonly<Record<string, string>>;

const placeholders = (text: string): string =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? ""))].sort().join(",");

/** What is wrong, one line each; empty when the languages agree with the default. */
export function localeParityProblems(defaults: Dictionary, locales: Readonly<Record<string, Dictionary>>): string[] {
  const problems: string[] = [];
  for (const [code, dictionary] of Object.entries(locales)) {
    for (const [key, text] of Object.entries(defaults)) {
      const other = dictionary[key];
      if (other === undefined) {
        problems.push(`${code}: missing key ${key}`);
      } else if (other.trim() === "") {
        problems.push(`${code}: empty text for ${key}`);
      } else if (placeholders(other) !== placeholders(text)) {
        problems.push(`${code}: ${key} has placeholders {${placeholders(other)}}, the default has {${placeholders(text)}}`);
      }
    }
    for (const key of Object.keys(dictionary)) {
      if (!(key in defaults)) {
        problems.push(`${code}: extra key ${key} (not in the default language)`);
      }
    }
  }
  return problems;
}

/** Throws one error that lists every problem. */
export function expectLocaleParity(defaults: Dictionary, locales: Readonly<Record<string, Dictionary>>): void {
  const problems = localeParityProblems(defaults, locales);
  if (problems.length > 0) {
    throw new Error(`locale files disagree:\n${problems.join("\n")}`);
  }
}

/** A browser extension's `_locales/<code>/messages.json` as plain `key: text`, to check it the same way. */
export function catalogueTexts(catalogue: unknown): Record<string, string> {
  const entries =
    typeof catalogue === "object" && catalogue !== null ? Object.entries(catalogue as Record<string, unknown>) : [];
  return Object.fromEntries(
    entries.flatMap(([key, value]): [string, string][] => {
      const message = (value as { message?: unknown } | null)?.message;
      return typeof message === "string" ? [[key, message]] : [];
    }),
  );
}
