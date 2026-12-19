import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import Link from "next/link";
import { AccountDashboard } from "./account-dashboard";
import type { AccountSection } from "./account-sections";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";

async function LocalizedAccountPageContent({ section = "overview", coursesOnly = false }: { section?: AccountSection; coursesOnly?: boolean }) {
  const t = await getRequestDictionary();
  const ov = t.workshop.overview;
  if (coursesOnly) {
    return <main id="main-content" tabIndex={-1} className="container account-page">
      <header><h1>{t.navigation.myCourses}</h1><p className="muted">{ov.enrolledCoursesSubtitle}</p></header>
      <Link href="/schreibwerkstatt/konto/rechnungen" className="underlined-link">{t.platformUi.payments.invoices}</Link>
      <AccountDashboard section="learning" coursesOnly labels={t.account} authLabels={t.auth} roles={t.roles} learningLabels={t.learning} mediaLabels={t.media} certificateLabels={t.certificates} />
    </main>;
  }
  return <main id="main-content" tabIndex={-1} className={`container account-page${section === "profile" ? " account-profile-page" : section === "sales" ? " account-author-page" : section === "students" ? " learner-manager-page" : ""}`}>
    <header><p className="eyebrow">{t.account.title}</p><h1>{section === "overview" ? ov.nextStep : ov.sections[section]}</h1><p className="muted">{ov.sectionDescriptions[section]}</p></header>
    {(section === "overview" || section === "learning") && <Link href="/schreibwerkstatt/konto/rechnungen" className="underlined-link">{t.platformUi.payments.invoices}</Link>}
    <AccountDashboard section={section} labels={t.account} authLabels={t.auth} roles={t.roles} learningLabels={t.learning} mediaLabels={t.media} certificateLabels={t.certificates} />
  </main>;
}

export function AccountPageContent({ section = "overview", coursesOnly = false }: { section?: AccountSection; coursesOnly?: boolean }) {
  return (
    <Suspense fallback={<main id="main-content" tabIndex={-1} className="container account-page"><LocalizedLoading kind="account" /></main>}>
      <LocalizedAccountPageContent section={section} coursesOnly={coursesOnly} />
    </Suspense>
  );
}
