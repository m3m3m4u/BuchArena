import "server-only";
import { defaultLocale, type SupportedLocale } from "./i18n/config";
import { missingLegalDetails, resolveLegalDetails, type LegalDetails } from "./domain/legal";

export function legalDetails(locale: SupportedLocale = defaultLocale): LegalDetails {
  return resolveLegalDetails(process.env, locale);
}

export { missingLegalDetails, type LegalDetails };
