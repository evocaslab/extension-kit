// Which language to show: what the person chose, else the browser's languages, else the fallback.

export interface Language {
  code: string;
  /** The language's own name, for the switch. */
  label: string;
  /** A short form for a narrow switch. */
  short: string;
}

export const LANGUAGES: readonly Language[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "uk", label: "Українська", short: "УКР" },
];

export const FALLBACK_LOCALE = "en";

const primary = (tag: string) => tag.toLowerCase().split(/[-_]/)[0] ?? "";

/**
 * The language code to use. `chosen` (kept by the app) wins when it is supported; else the first of `preferred`
 * (`navigator.languages`) whose primary subtag is supported; else `fallback`.
 */
export function pickLocale(
  supported: readonly string[],
  preferred: readonly string[],
  chosen?: string | null,
  fallback: string = FALLBACK_LOCALE,
): string {
  if (chosen && supported.includes(chosen)) {
    return chosen;
  }
  for (const tag of preferred) {
    const code = supported.find((candidate) => candidate === primary(tag));
    if (code) {
      return code;
    }
  }
  return fallback;
}
