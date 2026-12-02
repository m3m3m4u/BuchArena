import { ObjectId } from "mongodb";
import { notFound } from "next/navigation";
import { getBlogCollection } from "@/lib/blog";
import BlogDetailClient from "./blog-detail-client";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function BlogDetailPage({ params }: PageProps) {
  const { id } = await params;
  if (!id || !ObjectId.isValid(id)) {
    notFound();
  }

  const col = await getBlogCollection();
  const post = await col.findOne({ _id: new ObjectId(id), status: "approved" });

  if (!post) {
    notFound();
  }

  return (
    <BlogDetailClient
      initialPost={{
        _id: post._id!.toString(),
        title: post.title,
        htmlContent: post.htmlContent,
        authorUsername: post.authorUsername,
        authorDisplayName: post.authorDisplayName ?? post.authorUsername,
        createdAt:
          post.createdAt instanceof Date
            ? post.createdAt.toISOString()
            : String(post.createdAt ?? ""),
      }}
    />
  );
}
