import { notFound } from "next/navigation";
import { getPublicRoleProfile } from "@/lib/public-profile";
import TestleserProfileContent from "./profile-content";

export default async function TestleserProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getPublicRoleProfile(username, "testleser");
  if (!data) notFound();

  return <TestleserProfileContent key={data.username} {...data} />;
}
