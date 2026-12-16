// The colour tokens of both modes. `tokens.css` carries the same values (a test compares them) and the contrast test
// checks every text pair against WCAG 2.2 AA.

export const TOKEN_NAMES = [
  "ink",
  "muted",
  "paper",
  "surface",
  "primary",
  "on-primary",
  "primary-text",
  "danger",
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];
export type Palette = Readonly<Record<TokenName, string>>;

export const LIGHT: Palette = {
  ink: "#1a1a1a",
  muted: "#595e66",
  paper: "#ffffff",
  surface: "#f3f4f6",
  primary: "#1a5fb4",
  "on-primary": "#ffffff",
  "primary-text": "#1a5fb4",
  danger: "#a1260d",
};

export const DARK: Palette = {
  ink: "#eceef1",
  muted: "#a9afb8",
  paper: "#16181d",
  surface: "#21252c",
  primary: "#8ab4f8",
  "on-primary": "#0b1a30",
  "primary-text": "#8ab4f8",
  danger: "#ff9b8a",
};

/** The pairs that carry text or a control, with the contrast each must reach: 4.5 for text, 3 for a control's edge. */
export const PAIRS: readonly { foreground: TokenName; background: TokenName; minimum: number }[] = [
  { foreground: "ink", background: "paper", minimum: 4.5 },
  { foreground: "ink", background: "surface", minimum: 4.5 },
  { foreground: "muted", background: "paper", minimum: 4.5 },
  { foreground: "muted", background: "surface", minimum: 4.5 },
  { foreground: "primary-text", background: "paper", minimum: 4.5 },
  { foreground: "primary-text", background: "surface", minimum: 4.5 },
  { foreground: "on-primary", background: "primary", minimum: 4.5 },
  { foreground: "danger", background: "paper", minimum: 4.5 },
  { foreground: "danger", background: "surface", minimum: 4.5 },
  { foreground: "primary", background: "paper", minimum: 3 },
];

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance of `#rrggbb`. */
export function luminance(hex: string): number {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!found) {
    throw new Error(`not a #rrggbb colour: ${hex}`);
  }
  const [r, g, b] = [found[1], found[2], found[3]].map((part) => channel(Number.parseInt(part ?? "0", 16)));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** WCAG contrast ratio of two `#rrggbb` colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}
