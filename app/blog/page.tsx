"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { ProgressiveImg } from "@/app/components/progressive-image";

type NewsLayout = "text-only" | "image-left" | "image-right";

type NewsPost = {
  _id: string;
  title: string;
  layout: NewsLayout;
  htmlContent: string;
  imageUrl: string | null;
  imageRatio: number;
  createdAt: string;
};

type BlogPost = {
  _id: string;
  title: string;
  excerpt: string;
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

export default function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [newsPosts, setNewsPosts] = useState<NewsPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/news?all=true", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { posts: [] }))
      .then((d: { posts?: NewsPost[] }) => {
        if (!controller.signal.aborted) setNewsPosts(d.posts ?? []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setNewsPosts([]);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/blog?page=${page}`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error("Beiträge konnten nicht geladen werden."); return r.json(); })
      .then((d: { posts?: BlogPost[]; total?: number }) => {
        if (controller.signal.aborted) return;
        setPosts(d.posts ?? []);
        setTotal(d.total ?? 0);
      })
      .catch(() => { if (!controller.signal.aborted) setError("Die Beiträge konnten nicht geladen werden."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, retry]);

  return (
    <main className="top-centered-main">
      <section className="card gap-[1.5rem]">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="page-title">Blog &amp; News</h1>
          <Link
            href="/blog/einreichen"
            className="btn btn-primary btn-sm"
          >
            Blog einreichen
          </Link>
        </div>

        {page === 1 && newsPosts.length > 0 && (
          <section
            id="news"
            aria-labelledby="news-heading"
            className="rounded-xl border border-arena-border-light bg-slate-50/70 p-4 sm:p-5 grid gap-4"
          >
            <h2 id="news-heading" className="text-base font-bold text-arena-blue m-0">
              Neuigkeiten &amp; Ankündigungen
            </h2>
            {newsPosts.map((post, i) => (
              <article
                key={post._id}
                className={`grid gap-3 ${i > 0 ? "pt-4 border-t border-arena-border-light" : ""}`}
              >
                <div>
                  <h3 className="font-sans text-lg font-bold text-arena-blue tracking-tight m-0">
                    {post.title}
                  </h3>
                  <p className="font-sans text-xs text-arena-muted mt-0.5 m-0">
                    {formatDate(post.createdAt)}
                  </p>
                </div>

                {post.layout === "text-only" && (
                  <div
                    className="ProseMirror font-sans text-[0.93rem] leading-relaxed text-gray-700"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.htmlContent) }}
                  />
                )}

                {post.layout === "image-left" && (
                  <div className="flex gap-5 items-start flex-wrap sm:flex-nowrap">
                    <div
                      style={{ "--news-img-ratio": `${post.imageRatio}%` } as CSSProperties}
                      className="w-full sm:flex-[0_0_var(--news-img-ratio)] sm:max-w-[var(--news-img-ratio)] min-w-0"
                    >
                      {post.imageUrl && (
                        <ProgressiveImg src={post.imageUrl} alt={post.title} className="w-full rounded-lg object-cover" />
                      )}
                    </div>
                    <div
                      className="flex-1 min-w-0 ProseMirror font-sans text-[0.93rem] leading-relaxed text-gray-700"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.htmlContent) }}
                    />
                  </div>
                )}

                {post.layout === "image-right" && (
                  <div className="flex gap-5 items-start flex-wrap sm:flex-nowrap">
                    <div
                      className="flex-1 min-w-0 ProseMirror font-sans text-[0.93rem] leading-relaxed text-gray-700"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.htmlContent) }}
                    />
                    <div
                      style={{ "--news-img-ratio": `${post.imageRatio}%` } as CSSProperties}
                      className="w-full sm:flex-[0_0_var(--news-img-ratio)] sm:max-w-[var(--news-img-ratio)] min-w-0"
                    >
                      {post.imageUrl && (
                        <ProgressiveImg src={post.imageUrl} alt={post.title} className="w-full rounded-lg object-cover" />
                      )}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </section>
        )}

        {page === 1 && newsPosts.length > 0 && (
          <h2 className="text-lg font-bold text-arena-blue m-0">Blogbeiträge</h2>
        )}

        {loading && <p className="text-arena-muted text-sm">Wird geladen …</p>}

        {error && <div role="alert" className="card-info"><p>{error}</p><button type="button" className="btn btn-sm" onClick={() => { setError(""); setLoading(true); setRetry((value) => value + 1); }}>Erneut versuchen</button></div>}

        {!loading && !error && posts.length === 0 && (
          <p className="text-arena-muted text-sm">Noch keine Beiträge vorhanden.</p>
        )}

        {posts.map((post, i) => (
          <article
            key={post._id}
            className={`grid gap-1.5 ${i > 0 ? "pt-[1.5rem] border-t border-arena-border" : ""}`}
          >
            <Link
              href={`/blog/${post._id}`}
              className="text-[1.1rem] font-bold text-arena-blue hover:underline"
            >
              {post.title}
            </Link>
            <p className="text-xs text-arena-muted">
              von{" "}
              <Link href={`/profil?user=${encodeURIComponent(post.authorUsername)}`} className="hover:underline">
                {post.authorDisplayName}
              </Link>
              {" "}· {formatDate(post.createdAt)}
            </p>
            {post.excerpt && (
              <p className="text-[0.93rem] text-gray-600 leading-relaxed">{post.excerpt}</p>
            )}
            <Link
              href={`/blog/${post._id}`}
              className="text-sm text-arena-blue hover:underline mt-1 w-fit"
            >
              Weiterlesen →
            </Link>
          </article>
        ))}

        {total > 10 && (
          <div className="flex gap-2 mt-2 justify-center">
            <button
              className="btn btn-sm"
              disabled={loading || page <= 1}
              onClick={() => { setError(""); setLoading(true); setPage((p) => p - 1); }}
            >
              ← Zurück
            </button>
            <span className="text-sm text-arena-muted self-center">
              Seite {page} von {Math.ceil(total / 10)}
            </span>
            <button
              className="btn btn-sm"
              disabled={loading || page >= Math.ceil(total / 10)}
              onClick={() => { setError(""); setLoading(true); setPage((p) => p + 1); }}
            >
              Vor →
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
