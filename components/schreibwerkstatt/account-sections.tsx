"use client";

import Link from "next/link";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export type AccountSection = "overview" | "learning" | "courses" | "profile" | "media" | "sales" | "students" | "messages" | "affiliates";

/** Static section metadata (hrefs only). Titles and descriptions come from the dictionary `ov`. */
export const accountSectionIds = ["overview", "learning", "messages", "courses", "sales", "affiliates", "media", "profile"] as const;

export const accountSectionHrefs: Record<AccountSection, string> = {
  overview: "/schreibwerkstatt/konto",
  learning: "/schreibwerkstatt/konto/lernen",
  messages: "/schreibwerkstatt/konto/nachrichten",
  students: "/schreibwerkstatt/konto/lernende",
  courses: "/schreibwerkstatt/werkstatt",
  sales: "/schreibwerkstatt/konto/verkaeufe",
  affiliates: "/schreibwerkstatt/konto/affiliates",
  media: "/schreibwerkstatt/medien",
  profile: "/schreibwerkstatt/konto/profil",
};

type OvWithSections = Pick<Dictionary["workshop"]["overview"], "sections" | "sectionDescriptions" | "navLabel">;

export function buildAccountSections(ov: OvWithSections = getDictionary().workshop.overview) {
  return accountSectionIds.map(id => ({
    id,
    href: accountSectionHrefs[id],
    title: ov.sections[id],
    description: ov.sectionDescriptions[id],
  }));
}

export const accountSections = buildAccountSections();

export function visibleAccountSectionIds(creator: boolean, managedStudent = false): readonly AccountSection[] {
  return accountSectionIds.filter(id =>
    managedStudent
      ? id === "overview" || id === "learning" || id === "messages"
      : creator || (id !== "media" && id !== "sales" && id !== "profile")
  );
}

export function visibleAccountSections(creator: boolean, managedStudent = false, ov?: OvWithSections) {
  const sections = ov ? buildAccountSections(ov) : accountSections;
  const visible = new Set(visibleAccountSectionIds(creator, managedStudent));
  return sections.filter(item => visible.has(item.id));
}

export function AccountSections({ active, creator = true, managedStudent = false, ov }: { active: AccountSection; creator?: boolean; managedStudent?: boolean; ov?: OvWithSections }) {
  const locale = ("de" as const);
  const labels = ov ?? getDictionary(locale).workshop.overview;
  const ids = visibleAccountSectionIds(creator, managedStudent);
  return (
    <nav className="account-section-nav" aria-label={labels.navLabel}>
      {ids.map(id => (
        <Link key={id} href={accountSectionHrefs[id]} aria-current={id === active ? "page" : undefined}>
          {labels.sections[id]}
        </Link>
      ))}
    </nav>
  );
}
