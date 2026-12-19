import de from "./de.json";
import { defaultLocale, type Locale } from "./config";

export type Dictionary = typeof de;

export function getDictionary(_locale?: Locale | string | null): Dictionary {
  return de;
}

export { defaultLocale };
