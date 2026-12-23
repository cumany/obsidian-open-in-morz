import { getLanguage } from "obsidian";

import {
  localeForLanguage,
  translate,
  type Locale,
  type MessageKey,
  type MessageParams,
} from "./messages";

/** Map Obsidian's UI language to a bundled locale; unknown languages use English. */
export function currentLocale(): Locale {
  try {
    return localeForLanguage(getLanguage());
  } catch {
    return "en";
  }
}

export function t(key: MessageKey, params?: MessageParams): string {
  return translate(currentLocale(), key, params);
}
