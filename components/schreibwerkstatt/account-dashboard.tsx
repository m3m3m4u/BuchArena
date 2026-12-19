"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { fetchAccountSnapshot, type AccountUser, type DraftSummary } from "@/lib/schreibwerkstatt/account-client";
import { CreatorProfileEditor } from "./creator-profile-editor";
import { LearningLibrary } from "./learning-library";
import { CertificateLibrary } from "./certificates";
import { AccountSections, visibleAccountSections, type AccountSection } from "./account-sections";
import { AuthorOverview } from "./author-overview";
import { clearStoredAccount } from "@/lib/client-account";
import { AffiliateDashboard } from "./affiliate-dashboard";

import { MessageCenter } from "./message-center";
export function AccountDashboard({ section = "overview", coursesOnly = false, labels, authLabels, roles, learningLabels, mediaLabels, certificateLabels }: { section?: AccountSection; coursesOnly?: boolean; labels: Dictionary["account"]; authLabels: Dictionary["auth"]; roles: Dictionary["roles"]; learningLabels: Dictionary["learning"]; mediaLabels: Dictionary["media"]; certificateLabels: Dictionary["certificates"] }) {
  const locale = ("de" as const);
  const ov = getDictionary(locale).workshop.overview;
  const [user, setUser] = useState<AccountUser | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [draftCounts, setDraftCounts] = useState({ all: 0, published: 0 });
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const router = useRouter();
  async function load() {
    setPending(true); setError("");
    try {
      const { user, drafts, counts } = await fetchAccountSnapshot({ drafts: section === "overview" ? "recent" : section === "profile" ? "published" : false }); setUser(user); setDrafts(drafts); setDraftCounts(counts);
    } catch { setError(labels.unavailable); }
    finally { setPending(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetchAccountSnapshot({ drafts: section === "overview" ? "recent" : section === "profile" ? "published" : false, signal: controller.signal }).then(({ user, drafts, counts }) => { if (!controller.signal.aborted) { setUser(user); setDrafts(drafts); setDraftCounts(counts); setPending(false); } }).catch(() => { if (!controller.signal.aborted) { setError(labels.unavailable); setPending(false); } });
    return () => controller.abort();
  }, [labels.unavailable, section]);
  async function activate() {
    setPending(true); setError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/account/creator", { method: "POST" });
      if (!response.ok) throw new Error();
      await load();
    } catch { setError(labels.unavailable); setPending(false); }
  }
  async function signOut() {
    setPending(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      clearStoredAccount();
      router.push("/auth?redirect=/schreibwerkstatt"); router.refresh();
    } catch { setError(labels.unavailable); setPending(false); }
  }
  if (pending && !user) return <p role="status">{labels.loading}</p>;
  if (coursesOnly && user) return <LearningLibrary key={user.id} labels={learningLabels} />;
  const creator = Boolean(user?.roles.some((role) => role === "creator" || role === "admin"));
  return <div className="account-dashboard">
    {error && <p role="alert" className="form-error">{error}</p>}
    {!user ? <div><p>{labels.signInRequired}</p><div className="account-actions"><Link className="button button-primary" href="/auth?redirect=/schreibwerkstatt">{authLabels.signIn}</Link><Link className="button button-secondary" href="/auth?redirect=/schreibwerkstatt">{authLabels.signUp}</Link></div></div> : <>
      {section !== "profile" && section !== "sales" && section !== "students" && <section className="account-identity"><div><h2>{user.name}</h2><p>{user.email}</p><p className="muted">{user.roles.map((role) => roles[role]).join(" · ")}</p></div><button type="button" className="text-button" onClick={signOut} disabled={pending}>{labels.signOut}</button></section>}
      <AccountSections active={section} creator={creator} managedStudent={user.managedStudent} ov={ov} />
      {section === "affiliates" && !user.managedStudent && <AffiliateDashboard />}
      {user.managedStudent && section !== "overview" && section !== "learning" && section !== "messages" && <p>{ov.managedPrefix} <Link className="underlined-link" href="/schreibwerkstatt/konto/lernen">{ov.managedLink}</Link>.</p>}
      {user.roles.includes("admin") && <p><Link className="underlined-link" href="/admin/schreibwerkstatt">{ov.adminLink}</Link></p>}
      {section === "overview" && <>
        <div className="account-shortcuts">{visibleAccountSections(creator, user.managedStudent, ov).filter(item => item.id !== "overview").map((item) => <Link href={item.href} className="account-shortcut" key={item.id}><h2>{item.title}</h2><p>{item.description}</p>{item.id === "courses" && creator && <small>{ov.savedDrafts.replace("{all}", String(draftCounts.all)).replace("{published}", String(draftCounts.published))}</small>}</Link>)}</div>
        <LearningLibrary key={user.id} labels={learningLabels} limit={3} />
        {creator && drafts.length > 0 && <section><h2>{ov.recentlyEdited}</h2><ul className="account-draft-list">{drafts.slice(0, 3).map((draft) => <li key={draft.id}><h3>{draft.title || labels.untitled}</h3><Link href={`/schreibwerkstatt/werkstatt/bearbeiten?entwurf=${draft.id}`} className="underlined-link">{labels.open}</Link></li>)}</ul></section>}
      </>}
      {section === "learning" && <><LearningLibrary key={user.id} labels={learningLabels} /><CertificateLibrary labels={certificateLabels} /></>}
      {section === "messages" && <SuspendedMessages user={user} loadingLabel={ov.messagesLoading} />}
      {(section === "profile" || section === "sales") && !creator && !user.managedStudent && <section><p>{labels.activateNote}</p><button className="button button-primary" type="button" disabled={pending} onClick={activate}>{labels.activate}</button></section>}
      {section === "sales" && creator && <AuthorOverview />}
      {section === "profile" && creator && <CreatorProfileEditor key={user.id} labels={labels.profile} mediaLabels={mediaLabels} hasPublicCourses={drafts.some((draft) => draft.publication?.status === "published")} />}
    </>}
  </div>;
}

function SuspendedMessages({ user, loadingLabel }: { user: AccountUser; loadingLabel: string }) {
  return <Suspense fallback={<p role="status">{loadingLabel}</p>}><MessageCenter user={user} /></Suspense>;
}
