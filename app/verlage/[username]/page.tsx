import { notFound } from "next/navigation";
import { getPublicRoleProfile } from "@/lib/public-profile";
import VerlageProfileContent from "./profile-content";

export default async function VerlageProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getPublicRoleProfile(username, "verlage");
  if (!data) notFound();

  return <VerlageProfileContent key={data.username} {...data} />;
}
