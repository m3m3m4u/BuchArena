import { notFound, permanentRedirect } from "next/navigation";
import { getPublicAuthorDetail } from "@/lib/author-detail";
import AuthorProfileClient from "./author-profile-client";

type PageProps = {
  params: Promise<{ username: string }>;
};

export default async function AuthorProfilePage({ params }: PageProps) {
  const { username } = await params;
  const author = await getPublicAuthorDetail(username);

  if (!author) {
    notFound();
  }
  // Der Routenparameter kann noch URL-kodiert sein, etwa bei Leerzeichen.
  const profileName = author.profileSlug || author.username;
  const matchesProfile = [author.username, profileName].some(
    (name) => username === name || username === encodeURIComponent(name),
  );
  if (!matchesProfile) {
    permanentRedirect(`/autor/${encodeURIComponent(profileName)}`);
  }

  return (
    <AuthorProfileClient
      initialUsername={profileName}
      initialAuthor={author}
    />
  );
}
