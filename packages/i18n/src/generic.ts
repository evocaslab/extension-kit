// The words every app page needs, in the two languages. An app spreads these into its own dictionaries; its own
// texts stay in the app.

export const genericEn = {
  "kit.close": "Close",
  "kit.cancel": "Cancel",
  "kit.copy": "Copy",
  "kit.copied": "Copied",
  "kit.copyFailed": "Could not copy",
  "kit.language": "Language",
  "kit.theme": "Theme",
  "kit.themeSystem": "System",
  "kit.themeLight": "Light",
  "kit.themeDark": "Dark",
} as const;

export type GenericKey = keyof typeof genericEn;

export const genericUk: Readonly<Record<GenericKey, string>> = {
  "kit.close": "Закрити",
  "kit.cancel": "Скасувати",
  "kit.copy": "Копіювати",
  "kit.copied": "Скопійовано",
  "kit.copyFailed": "Не вдалося скопіювати",
  "kit.language": "Мова",
  "kit.theme": "Тема",
  "kit.themeSystem": "Системна",
  "kit.themeLight": "Світла",
  "kit.themeDark": "Темна",
};
