import { notFound } from "next/navigation";
import { getPublicAuthorDetail } from "@/lib/author-detail";
import AuthorProfileClient from "./author-profile-client";

type PageProps = {
  params: Promise<{ username: string }>;
};

export default async function AuthorProfilePage({ params }: PageProps) {
  const { username } = await params;
  const decodedUsername = decodeURIComponent(username);
  const author = await getPublicAuthorDetail(decodedUsername);

  if (!author) {
    notFound();
  }

  return (
    <AuthorProfileClient
      initialUsername={decodedUsername}
      initialAuthor={author}
    />
  );
}
