import { notFound, permanentRedirect } from "next/navigation";
import { getPublicBookDetail } from "@/lib/book-detail";
import BookDetailClient from "./book-detail-client";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function BookDetailPage({ params }: PageProps) {
  const { id } = await params;
  const data = await getPublicBookDetail(id);

  if (!data) {
    notFound();
  }
  if (id !== data.book.id) permanentRedirect(`/buch/${data.book.id}`);

  return (
    <BookDetailClient
      initialBookId={id}
      initialBook={data.book}
      initialAuthor={data.author}
      initialCoAuthors={data.coAuthors}
      initialAuthorBooks={data.authorBooks}
    />
  );
}
