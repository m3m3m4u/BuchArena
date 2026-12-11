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
  if (username !== author.username && username !== author.profileSlug) {
    permanentRedirect(`/autor/${encodeURIComponent(author.profileSlug || author.username)}`);
  }

  return (
    <AuthorProfileClient
      initialUsername={author.profileSlug || author.username}
      initialAuthor={author}
    />
  );
}
