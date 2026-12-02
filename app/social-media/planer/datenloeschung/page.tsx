import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LegacySocialDeletionRedirect({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  const trimmed = (code ?? "").trim();
  if (trimmed) {
    redirect(`/datenschutz/social-media-loeschung?code=${encodeURIComponent(trimmed)}`);
  }
  redirect("/datenschutz/social-media-loeschung");
}
