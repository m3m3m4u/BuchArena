import { formatLocale, formatMoney, type Locale } from "@/lib/schreibwerkstatt/i18n/config";

export const authorDate = (
  value: string | null,
  locale: Locale = "de",
  noActivityLabel = "Noch keine Aktivität",
) =>
  value
    ? new Date(value).toLocaleString(formatLocale(locale), {
        timeZone: "Europe/Vienna",
        dateStyle: "short",
        timeStyle: "short",
      })
    : noActivityLabel;

export const authorAmount = (
  value: number | null,
  notProvidedLabel = "Nicht hinterlegt",
  locale: Locale = "de",
) => (value === null ? notProvidedLabel : formatMoney(value, locale));

export const paymentLabels = { pending: "Ausstehend", paid: "Bezahlt", refunded: "Erstattet", cancelled: "Storniert" } as const;
export const payoutLabels = { pending: "Noch offen", paid: "Ausgezahlt", not_applicable: "Nicht vorgesehen" } as const;
