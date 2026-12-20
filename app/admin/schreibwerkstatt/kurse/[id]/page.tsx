import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireSwAdmin } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { readAdminCoursePreview } from "@/lib/schreibwerkstatt/db/admin";
import { AdminError } from "@/lib/schreibwerkstatt/domain/admin";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { AdminCoursePreview } from "@/components/schreibwerkstatt/admin-course-preview";

export const dynamic = "force-dynamic";

export default async function AdminCoursePreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requireSwAdmin();
  if (!identity) redirect("/auth?redirect=/admin/schreibwerkstatt");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  let course;
  try {
    course = await readAdminCoursePreview(await getSwDatabase(), identity, id);
  } catch (error) {
    if (error instanceof AdminError && error.status === 404) notFound();
    throw error;
  }

  const dict = getDictionary("de");
  return (
    <AdminCoursePreview
      course={course}
      labels={dict.workshop}
      playerLabels={dict.player}
      courseLabels={dict.course}
      publicationIssueLabels={dict.account.publication.issues}
    />
  );
}
