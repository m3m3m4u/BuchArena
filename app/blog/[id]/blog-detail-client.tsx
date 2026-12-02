"use client";

import Link from "next/link";
import { sanitizeHtml } from "@/lib/sanitize-html";

export type BlogPostDto = {
  _id: string;
  title: string;
  htmlContent: string;
  authorUsername: string;
  authorDisplayName: string;
  createdAt: string;
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export default function BlogDetailClient({
  initialPost,
}: {
  initialPost: BlogPostDto;
}) {
  const post = initialPost;

  return (
    <main className="top-centered-main">
      <section className="card gap-4">
        <Link href="/blog" className="text-sm text-arena-blue hover:underline">
          ← Zurück zur Übersicht
        </Link>

        <h1 className="text-2xl font-bold text-arena-blue">{post.title}</h1>
        <p className="text-xs text-gray-400">
          von{" "}
          <Link href={`/profil?user=${encodeURIComponent(post.authorUsername)}`} className="hover:underline">
            {post.authorDisplayName}
          </Link>
          {" "}· {formatDate(post.createdAt)}
        </p>
        <div
          className="ProseMirror text-[0.93rem] leading-relaxed text-gray-700 mt-2"
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.htmlContent) }}
        />
      </section>
    </main>
  );
}
