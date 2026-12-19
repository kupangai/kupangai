export type Message = string | { one: string; other: string };

export const en = {
  "language.label": "Language",
  "language.auto": "Automatic (browser language)",
  "language.en": "English",
  "language.fr": "Français",
  "language.description": "Language of the Kupangai interface. AI-generated folders, notes and tags follow the language of your existing folders.",
} satisfies Record<string, Message>;

export type MessageKey = keyof typeof en;
