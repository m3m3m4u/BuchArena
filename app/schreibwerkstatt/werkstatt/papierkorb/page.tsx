import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { CourseTrash } from "@/components/schreibwerkstatt/course-trash";
import { CreatorAccessNotice } from "@/components/schreibwerkstatt/creator-access-notice";

export const dynamic = "force-dynamic";

async function LocalizedCourseTrash() {
  const [dictionary, user] = await Promise.all([getRequestDictionary(), currentUser(await headers())]);
  const isCreator = Boolean(user?.roles.some((role) => role === "creator" || role === "admin"));
  const trash = dictionary.workshop.overview.trashPage;
  return <>
    <Link className="back-link" href="/schreibwerkstatt/werkstatt">{trash.backToOverview}</Link>
    <header className="workshop-header"><h1 className="detail-title">{trash.title}</h1></header>
    {isCreator ? (
      <CourseTrash />
    ) : (
      <CreatorAccessNotice signedIn={Boolean(user)} redirectPath="/schreibwerkstatt/werkstatt/papierkorb" />
    )}
  </>;
}

export default function CourseTrashPage() {
  return <main tabIndex={-1} className="container workshop-overview-page"><Suspense fallback={<LocalizedLoading kind="trash" />}><LocalizedCourseTrash /></Suspense></main>;
}
