import { notFound } from "next/navigation";
import { getPublicRoleProfile } from "@/lib/public-profile";
import LektorenProfileContent from "./profile-content";

export default async function LektorenProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getPublicRoleProfile(username, "lektoren");
  if (!data) notFound();

  return <LektorenProfileContent key={data.username} {...data} />;
}
