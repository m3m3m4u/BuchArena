import { defaultLocale } from "./config";
import { getDictionary, type Dictionary } from "./dictionary";

export async function getRequestLocale(): Promise<"de"> {
  return defaultLocale;
}

export async function getRequestDictionary(): Promise<Dictionary> {
  return getDictionary(defaultLocale);
}
