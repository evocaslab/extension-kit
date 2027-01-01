import { describe, expect, it } from "vitest";

import {
  catalogueTexts,
  createTranslator,
  expectLocaleParity,
  genericEn,
  genericUk,
  LANGUAGES,
  localeParityProblems,
  pickLocale,
  renderMessage,
} from "./index";

const defaults = { "a.title": "Hello {name}", "a.bye": "Bye" };

describe("createTranslator", () => {
  it("fills placeholders and keeps an unknown one as written", () => {
    let locale = "en";
    const t = createTranslator({ defaults, locales: { uk: { "a.title": "Привіт {name}" } }, locale: () => locale });
    expect(t("a.title", { name: "Ann" })).toBe("Hello Ann");
    expect(t("a.title")).toBe("Hello {name}");
    locale = "uk";
    expect(t("a.title", { name: "Ann" })).toBe("Привіт Ann");
  });

  it("keeps a placeholder named like a member of every object", () => {
    const t = createTranslator({ defaults: { odd: "{toString} {constructor}" }, locales: {}, locale: () => "en" });
    expect(t("odd", {})).toBe("{toString} {constructor}");
    expect(t("odd", { toString: "a", constructor: 2 })).toBe("a 2");
  });

  it("falls back to English for a missing key and for an unknown language", () => {
    let locale = "uk";
    const t = createTranslator({ defaults, locales: { uk: {} }, locale: () => locale });
    expect(t("a.bye")).toBe("Bye");
    locale = "fr";
    expect(t("a.bye")).toBe("Bye");
  });
});

describe("renderMessage", () => {
  it("words nested messages first", () => {
    const t = createTranslator({
      defaults: { outer: "Failed: {why}.", inner: "no space ({n})" },
      locales: {},
      locale: () => "en",
    });
    expect(renderMessage(t, { key: "outer", params: { why: { key: "inner", params: { n: 3 } } } })).toBe(
      "Failed: no space (3).",
    );
  });
});

describe("pickLocale", () => {
  const supported = LANGUAGES.map((language) => language.code);

  it("prefers the choice, then the browser, then English", () => {
    expect(pickLocale(supported, ["de", "uk-UA"], "en")).toBe("en");
    expect(pickLocale(supported, ["de", "uk-UA"], null)).toBe("uk");
    expect(pickLocale(supported, ["de-AT"], "xx")).toBe("en");
    expect(pickLocale(supported, [], undefined, "uk")).toBe("uk");
  });
});

describe("locale parity", () => {
  it("passes when the languages agree", () => {
    expect(() => {
      expectLocaleParity(defaults, { uk: { "a.title": "Привіт {name}", "a.bye": "Бувай" } });
    }).not.toThrow();
  });

  it("names a missing key, an extra key, an empty text and a different placeholder", () => {
    const problems = localeParityProblems(defaults, { uk: { "a.title": "Привіт {who}", extra: "x" } });
    expect(problems).toEqual([
      "uk: a.title has placeholders {who}, the default has {name}",
      "uk: missing key a.bye",
      "uk: extra key extra (not in the default language)",
    ]);
    expect(localeParityProblems({ a: "x" }, { uk: { a: " " } })).toEqual(["uk: empty text for a"]);
    expect(() => {
      expectLocaleParity(defaults, { uk: {} });
    }).toThrow(/missing key a\.bye/);
  });

  it("reads a manifest catalogue", () => {
    expect(catalogueTexts({ name: { message: "App" }, bad: 3, none: null })).toEqual({ name: "App" });
  });
});

describe("the kit's own words", () => {
  it("exist in every language", () => {
    expect(() => {
      expectLocaleParity(genericEn, { uk: genericUk });
    }).not.toThrow();
  });
});
