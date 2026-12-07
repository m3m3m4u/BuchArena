import { notFound } from "next/navigation";
import { getPublicRoleProfile } from "@/lib/public-profile";
import SpeakerProfileContent from "./profile-content";

export default async function SpeakerProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getPublicRoleProfile(username, "sprecher");
  if (!data) notFound();

  return <SpeakerProfileContent key={data.username} {...data} />;
}
