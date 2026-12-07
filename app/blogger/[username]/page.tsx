import { notFound } from "next/navigation";
import { getPublicRoleProfile } from "@/lib/public-profile";
import BloggerProfileContent from "./profile-content";

export default async function BloggerProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getPublicRoleProfile(username, "blogger");
  if (!data) notFound();

  return <BloggerProfileContent key={data.username} {...data} />;
}
