import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { Suspense } from "react";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { CourseTrash } from "@/components/schreibwerkstatt/course-trash";

export const dynamic = "force-dynamic";

async function LocalizedCourseTrash() {
  const dictionary = await getRequestDictionary();
  const trash = dictionary.workshop.overview.trashPage;
  return <>
    <Link className="back-link" href="/schreibwerkstatt/werkstatt">{trash.backToOverview}</Link>
    <header className="workshop-header"><h1 className="detail-title">{trash.title}</h1></header>
    <CourseTrash />
  </>;
}

export default function CourseTrashPage() {
  return <main tabIndex={-1} className="container workshop-overview-page"><Suspense fallback={<LocalizedLoading kind="trash" />}><LocalizedCourseTrash /></Suspense></main>;
}
