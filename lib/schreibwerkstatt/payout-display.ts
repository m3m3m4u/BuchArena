import type {
  CreatorPayoutDueStatus,
  CreatorPayoutFilter,
  CreatorPayoutPeriod,
  CreatorPayoutSchedule,
} from "@/lib/schreibwerkstatt/domain/creator-payouts";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";

export const payoutEuro = (cents: number) => formatMoney(cents, "de");

export const payoutDateShort = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" }) : "–";

export const payoutStatusLabelDe: Record<CreatorPayoutDueStatus, string> = {
  month_end_due: "Monatsende fällig",
  year_end_due: "Jahresende fällig",
  below_threshold: "Unter 100 €",
  settled: "Ausgeglichen",
  negative_balance: "Negativer Saldo",
};

export const payoutPeriodLabelDe: Record<CreatorPayoutPeriod, string> = {
  month_end: "Monatsende (ab 100 €)",
  year_end: "Jahresende",
  manual: "Sonderabrechnung",
};

export const payoutFiltersDe: { id: CreatorPayoutFilter; label: string }[] = [
  { id: "all", label: "Alle" },
  { id: "due", label: "Jetzt fällig" },
  { id: "open", label: "Offener Saldo" },
  { id: "settled", label: "Ausgeglichen" },
];

export function parseEuroToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const cents = Math.round(Number(cleaned) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function formatScheduleNoteDe(schedule: CreatorPayoutSchedule): string {
  if (schedule.status === "month_end_due") {
    return `Nächstes Monatsende: ${payoutDateShort(schedule.nextPayoutDate)}`;
  }
  if (schedule.status === "year_end_due") {
    return schedule.priorYearUnpaidCents > 0
      ? `Vorjahresrest (${payoutEuro(schedule.priorYearUnpaidCents)}) seit ${payoutDateShort(schedule.nextPayoutDate)}`
      : `Jahresende: ${payoutDateShort(schedule.nextPayoutDate)}`;
  }
  if (schedule.status === "below_threshold") {
    return `Noch ${payoutEuro(schedule.remainingToThresholdCents)} bis 100 € · spätestens ${payoutDateShort(schedule.nextPayoutDate)}`;
  }
  if (schedule.status === "negative_balance") {
    return "Wird mit künftigen Verkäufen verrechnet";
  }
  return "Kein offener Betrag";
}
