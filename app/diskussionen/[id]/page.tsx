"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { getStoredAccount } from "@/lib/client-account";
import { showLesezeichenToast } from "@/app/components/lesezeichen-toast";
import { CommentToolbar } from "@/app/components/comment-toolbar";
import PinIcon from "@/app/components/pin-icon";

type ReactionItem = {
  username: string;
  emoji: string;
};

type ReplyItem = {
  id: string;
  authorUsername: string;
  displayName?: string;
  body: string;
  createdAt: string;
  reactions: ReactionItem[];
  parentReplyId?: string | null;
  hasProfile?: boolean;
  hasSpeakerProfile?: boolean;
  hasBloggerProfile?: boolean;
  isAdmin?: boolean;
  isPinned?: boolean;
  pinnedAt?: string;
  pinnedBy?: string;
};

type DiscussionDetail = {
  id: string;
  authorUsername: string;
  displayName?: string;
  title: string;
  body: string;
  replyCount: number;
  lastActivityAt: string;
  createdAt: string;
  readAt?: string | null;
  replies: ReplyItem[];
  reactions: ReactionItem[];
  hasProfile?: boolean;
  hasSpeakerProfile?: boolean;
  hasBloggerProfile?: boolean;
  isAdmin?: boolean;
  isPinned?: boolean;
  pinnedAt?: string;
  pinnedBy?: string;
};

function formatBody(text: string) {
  // 1) Bilder ![alt](url) vor HTML-Escaping extrahieren
  // URL kann absolut (https://) oder relativ (/api/...) sein
  const imageTokens: string[] = [];
  let processed = text.replace(
    /!\[([^\]]{0,200})\]\(((?:https?:\/\/|\/)[^\s)]{1,1000})\)/g,
    (_, alt: string, url: string) => {
      const safeAlt = alt.replace(/[<>"&]/g, "");
      const safeUrl = url.replace(/[<>"]/g, "");
      const token = `\u0000IMG${imageTokens.length}\u0000`;
      imageTokens.push(
        `<img src="${safeUrl}" alt="${safeAlt}" class="max-w-full rounded my-1" style="max-height:400px;display:block;" loading="lazy" />`
      );
      return token;
    }
  );

  // 2) YouTube-URLs vor HTML-Escaping extrahieren
  const youtubeTokens: string[] = [];
  processed = processed.replace(
    /(https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})[^\s]*)/g,
    (fullMatch: string, _: string, videoId: string) => {
      const isShort = fullMatch.includes("/shorts/");
      const token = `\u0000YT${youtubeTokens.length}\u0000`;
      if (isShort) {
        // 9:16 – Hochformat (max 315px breit wie YouTube Shorts)
        youtubeTokens.push(
          `<div class="my-2" style="max-width:315px;position:relative;padding-bottom:177.78%;height:0;overflow:hidden;">` +
          `<iframe src="https://www.youtube-nocookie.com/embed/${videoId}" frameborder="0" ` +
          `allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" ` +
          `allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"></iframe></div>`
        );
      } else {
        // 16:9 – Querformat
        youtubeTokens.push(
          `<div class="my-2" style="max-width:560px;position:relative;padding-bottom:56.25%;height:0;overflow:hidden;">` +
          `<iframe src="https://www.youtube-nocookie.com/embed/${videoId}" frameborder="0" ` +
          `allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" ` +
          `allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"></iframe></div>`
        );
      }
      return token;
    }
  );

  // 3) HTML-Escaping
  const escaped = processed
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

  const linkStyle = 'color:#2563eb;text-decoration:underline;overflow-wrap:break-word;word-break:break-word;';

  // 4) Markdown-Formatierung
  let formatted = escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      `<a href="$2" target="_blank" rel="noreferrer noopener" style="${linkStyle}">$1</a>`
    )
    .replace(
      /(^|\s)(https?:\/\/[^\s<>"]+?)([.,):;!?'"]*(?:\s|$))/gm,
      `$1<a href="$2" target="_blank" rel="noreferrer noopener" style="${linkStyle}">$2</a>$3`
    )
    .replace(/\n/g, "<br />");

  // 5) Tokens wiederherstellen
  imageTokens.forEach((img, i) => {
    formatted = formatted.split(`\u0000IMG${i}\u0000`).join(img);
  });
  youtubeTokens.forEach((yt, i) => {
    formatted = formatted.split(`\u0000YT${i}\u0000`).join(yt);
  });

  return formatted;
}

function timeAgo(dateString: string): string {
  const now = Date.now();
  const then = new Date(dateString).getTime();
  const diffMs = now - then;
  const minutes = Math.floor(diffMs / 60000);

  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `vor ${days} Tag${days > 1 ? "en" : ""}`;

  const months = Math.floor(days / 30);
  return `vor ${months} Monat${months > 1 ? "en" : ""}`;
}

function RoleBadges({ username, hasProfile, hasSpeakerProfile, hasBloggerProfile, isAdmin }: { username: string; hasProfile?: boolean; hasSpeakerProfile?: boolean; hasBloggerProfile?: boolean; isAdmin?: boolean }) {
  const badges: { label: string; href: string }[] = [];
  if (hasProfile) badges.push({ label: "Autor", href: `/autor/${encodeURIComponent(username)}` });
  if (hasBloggerProfile) badges.push({ label: "Blogger", href: `/blogger/${encodeURIComponent(username)}` });
  if (hasSpeakerProfile) badges.push({ label: "Sprecher", href: `/sprecher/${encodeURIComponent(username)}` });
  if (isAdmin) badges.push({ label: "Admin", href: `/nachrichten?to=${encodeURIComponent(username)}` });
  if (badges.length === 0) return null;
  return (
    <span className="text-xs text-arena-muted">
      ({badges.map((b, i) => (
        <span key={b.label}>
          {i > 0 && ", "}
          <Link
            href={b.href}
            className="underline hover:text-arena-text"
          >
            {b.label}
          </Link>
        </span>
      ))})
    </span>
  );
}

function ReactionBar({
  reactions,
  emojis,
  username,
  onReact,
}: {
  reactions: ReactionItem[];
  emojis: string[];
  username: string;
  onReact: (emoji: string) => void;
}) {
  // Group reactions by emoji
  const grouped = new Map<string, string[]>();
  for (const r of reactions) {
    const list = grouped.get(r.emoji) ?? [];
    list.push(r.username);
    grouped.set(r.emoji, list);
  }

  const userLower = username.trim().toLowerCase();

  return (
    <div className="flex flex-wrap gap-1.5 mt-2.5 items-center">
      {/* Existing reactions */}
      {[...grouped.entries()].map(([emoji, users]) => {
        const active = userLower !== "" && users.some((u) => u.trim().toLowerCase() === userLower);
        return (
          <button
            key={emoji}
            onClick={() => onReact(emoji)}
            title={users.join(", ")}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-sm border cursor-pointer transition-colors ${
              active
                ? "bg-arena-blue/10 border-arena-blue text-arena-blue font-semibold"
                : "bg-gray-50 border-arena-border-light text-arena-text hover:bg-gray-100"
            }`}
          >
            <span>{emoji}</span>
            <span className="text-xs font-medium">{users.length}</span>
          </button>
        );
      })}

      {/* Add reaction picker */}
      <EmojiPicker emojis={emojis} grouped={grouped} onReact={onReact} />
    </div>
  );
}

function EmojiPicker({
  emojis,
  grouped,
  onReact,
}: {
  emojis: string[];
  grouped: Map<string, string[]>;
  onReact: (emoji: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-dashed border-arena-border-light bg-transparent cursor-pointer text-arena-muted hover:bg-gray-100 hover:text-arena-text transition-colors"
        title="Reaktion hinzufügen"
      >
        +
      </button>
      {open && (
        <div className="absolute bottom-full left-0 max-sm:right-0 max-sm:left-auto mb-1.5 flex gap-1 bg-white border border-arena-border-light rounded-lg p-1.5 shadow-lg z-10">
          {emojis.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                onReact(emoji);
                setOpen(false);
              }}
              className={`w-9 h-9 flex items-center justify-center rounded-md cursor-pointer border-none text-lg transition-colors ${
                grouped.has(emoji) ? "bg-arena-blue/10" : "bg-transparent hover:bg-gray-100"
              }`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DiskussionDetailPage() {
  const params = useParams();
  const discussionId = params.id as string;

  const [discussion, setDiscussion] = useState<DiscussionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [username, setUsername] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; author: string } | null>(null);
  const [inlineReplyId, setInlineReplyId] = useState<string | null>(null);
  const [inlineReplyBody, setInlineReplyBody] = useState("");
  const [lastReadAt, setLastReadAt] = useState<Date | null>(null);

  // Editing state for replies
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editingReplyBody, setEditingReplyBody] = useState("");
  const [isUpdatingReply, setIsUpdatingReply] = useState(false);

  // Editing state for the discussion itself
  const [isEditingDiscussion, setIsEditingDiscussion] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);

  // Refs für Toolbar-Integration
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const inlineReplyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const editReplyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const EMOJIS = ["👍", "😊", "❤️", "😂", "🎉", "🤔", "👎"];

  async function handleReact(emoji: string, replyId?: string) {
    if (!username || !discussion) return;

    const uname = username.trim().toLowerCase();

    // Optimistic update: toggle the reaction in local state immediately
    setDiscussion((prev) => {
      if (!prev) return prev;
      const toggle = (reactions: ReactionItem[]) => {
        const existing = reactions.find(
          (r) => r.username.trim().toLowerCase() === uname && r.emoji === emoji
        );
        if (existing) {
          return reactions.filter((r) => !(r.username.trim().toLowerCase() === uname && r.emoji === emoji));
        }
        return [...reactions, { username, emoji }];
      };

      if (replyId) {
        return {
          ...prev,
          replies: prev.replies.map((r) =>
            r.id === replyId ? { ...r, reactions: toggle(r.reactions) } : r
          ),
        };
      }
      return { ...prev, reactions: toggle(prev.reactions) };
    });

    // Sync with server in background
    try {
      const payload: { discussionId: string; emoji: string; replyId?: string } = {
        discussionId,
        emoji,
      };
      if (replyId) payload.replyId = replyId;

      const response = await fetch("/api/discussions/react", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        // Revert optimistic update on error
        await loadDiscussion(true);
      }
    } catch {
      // Revert optimistic update on network error
      await loadDiscussion(true);
    }
  }

  useEffect(() => {
    const account = getStoredAccount();
    if (account) {
      setUsername(account.username);
      setIsAdmin(account.role === "ADMIN" || account.role === "SUPERADMIN");
    }
  }, []);

  const loadDiscussion = useCallback(async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
    }
    setMessage("");

    // Letzten Lesezeitpunkt aus localStorage holen als Fallback
    const stored = typeof window !== "undefined" ? localStorage.getItem(`discussion-read-${discussionId}`) : null;
    const localReadAt = stored ? new Date(stored) : null;

    try {
      const response = await fetch("/api/discussions/get", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: discussionId }),
      });

      const data = (await response.json()) as {
        discussion?: DiscussionDetail;
        message?: string;
      };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Laden.");
      }

      const dbReadAt = data.discussion?.readAt ? new Date(data.discussion.readAt) : null;
      const prevReadAt = dbReadAt || localReadAt;

      setLastReadAt(prevReadAt);
      setDiscussion(data.discussion ?? null);
      // Als gelesen markieren
      if (data.discussion?.id) {
        if (typeof window !== "undefined") {
          localStorage.setItem(`discussion-read-${discussionId}`, new Date().toISOString());
        }
        fetch("/api/discussions/mark-read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ discussionId: data.discussion.id }),
        }).catch(() => {});
      }
    } catch {
      setMessage("Diskussion konnte nicht geladen werden.");
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  }, [discussionId]);

  useEffect(() => {
    void loadDiscussion();
  }, [loadDiscussion]);

  async function handleReply() {
    if (!replyBody.trim()) return;

    setIsSending(true);

    try {
      const payload: { discussionId: string; authorUsername: string; body: string; parentReplyId?: string } = {
        discussionId,
        authorUsername: username,
        body: replyBody.trim(),
      };
      if (replyingTo) payload.parentReplyId = replyingTo.id;

      const response = await fetch("/api/discussions/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as { message?: string; lesezeichen?: number };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Antworten.");
      }

      if (data.lesezeichen) showLesezeichenToast(data.lesezeichen);
      setReplyBody("");
      setReplyingTo(null);
      await loadDiscussion(true);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Antwort konnte nicht gesendet werden."
      );
    } finally {
      setIsSending(false);
    }
  }

  async function handleInlineReply(parentReplyId: string) {
    if (!inlineReplyBody.trim()) return;
    setIsSending(true);
    try {
      const response = await fetch("/api/discussions/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          discussionId,
          authorUsername: username,
          body: inlineReplyBody.trim(),
          parentReplyId,
        }),
      });
      const data = (await response.json()) as { message?: string; lesezeichen?: number };
      if (!response.ok) throw new Error(data.message ?? "Fehler");
      if (data.lesezeichen) showLesezeichenToast(data.lesezeichen);
      setInlineReplyBody("");
      setInlineReplyId(null);
      await loadDiscussion(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Antwort konnte nicht gesendet werden.");
    } finally {
      setIsSending(false);
    }
  }

  async function handleDeleteReply(replyId: string) {
    try {
      const response = await fetch("/api/discussions/delete-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          discussionId,
          replyId,
          authorUsername: username,
        }),
      });

      const data = (await response.json()) as { message?: string };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Löschen.");
      }

      await loadDiscussion(true);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Antwort konnte nicht gelöscht werden."
      );
    }
  }

  async function handleDeleteDiscussion() {
    try {
      const response = await fetch("/api/discussions/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: discussionId,
          authorUsername: username,
        }),
      });

      const data = (await response.json()) as { message?: string };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Löschen.");
      }

      window.location.href = "/diskussionen";
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Diskussion konnte nicht gelöscht werden."
      );
    }
  }

  async function handleTogglePin() {
    if (!discussion) return;
    const targetState = !discussion.isPinned;
    try {
      const response = await fetch("/api/discussions/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: discussionId,
          pinned: targetState,
        }),
      });
      const data = (await response.json()) as { message?: string; success?: boolean; isPinned?: boolean };
      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Anpinnen/Lösen.");
      }
      setDiscussion((prev) => (prev ? { ...prev, isPinned: targetState } : null));
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Fehler beim Anpinnen/Lösen."
      );
    }
  }

  function openEditReply(reply: ReplyItem) {
    setEditingReplyId(reply.id);
    setEditingReplyBody(reply.body);
  }

  async function handleUpdateReply(replyId: string) {
    if (!editingReplyBody.trim()) return;
    setIsUpdatingReply(true);
    try {
      const response = await fetch("/api/discussions/update-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          discussionId,
          replyId,
          body: editingReplyBody.trim(),
        }),
      });
      const data = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "Fehler beim Aktualisieren.");
      setEditingReplyId(null);
      setEditingReplyBody("");
      await loadDiscussion(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Antwort konnte nicht aktualisiert werden.");
    } finally {
      setIsUpdatingReply(false);
    }
  }

  function openEditDiscussion() {
    if (!discussion) return;
    setEditTitle(discussion.title);
    setEditBody(discussion.body);
    setIsEditingDiscussion(true);
  }

  async function handleUpdateDiscussion() {
    if (!editTitle.trim() || !editBody.trim()) return;
    setIsUpdating(true);

    try {
      const response = await fetch("/api/discussions/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: discussionId,
          authorUsername: username,
          title: editTitle.trim(),
          body: editBody.trim(),
        }),
      });

      const data = (await response.json()) as { message?: string };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Aktualisieren.");
      }

      setIsEditingDiscussion(false);
      await loadDiscussion(true);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Diskussion konnte nicht aktualisiert werden."
      );
    } finally {
      setIsUpdating(false);
    }
  }

  if (!username) {
    return (
      <main className="top-centered-main">
        <section className="card">
          <h1 className="page-title">Diskussion</h1>
          <p>
            Bitte <Link href="/auth">melde dich an</Link>, um an Diskussionen
            teilzunehmen.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="top-centered-main">
      <section className="card">
        <Link href="/diskussionen" className="btn btn-sm inline-block mb-4">
          ← Zurück zur Übersicht
        </Link>

        {message && <p className="text-red-700">{message}</p>}

        {isLoading ? (
          <p>Lade Diskussion ...</p>
        ) : !discussion ? (
          <p>Diskussion nicht gefunden.</p>
        ) : (
          <>
            {/* Discussion topic */}
            <article className="grid gap-3">
              <div className="grid gap-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="page-title">{discussion.title}</h1>
                  {discussion.isPinned && (
                    <span className="font-sans inline-flex items-center gap-1.5 text-xs bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap">
                      <PinIcon className="w-3 h-3 text-amber-800" filled />
                      Oben angepinnt
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-arena-muted">
                  <span className="min-w-0">
                    von <strong>{discussion.displayName || discussion.authorUsername}</strong>{" "}
                    <RoleBadges username={discussion.authorUsername} hasProfile={discussion.hasProfile} hasSpeakerProfile={discussion.hasSpeakerProfile} hasBloggerProfile={discussion.hasBloggerProfile} isAdmin={discussion.isAdmin} />
                  </span>
                  <span className="text-xs text-arena-muted flex-shrink-0">
                    {timeAgo(discussion.createdAt)}
                  </span>
                </div>
              </div>

              <div
                className="discussion-body mt-1 text-[0.95rem] leading-relaxed [overflow-wrap:break-word]" style={{ wordBreak: "break-word" }}
                dangerouslySetInnerHTML={{
                  __html: formatBody(discussion.body),
                }}
              />

              <div className="flex flex-wrap gap-2 mt-3 items-center">
                {(isAdmin || discussion.authorUsername === username) && (
                  <button
                    className={`btn btn-sm inline-flex items-center gap-1.5 ${
                      discussion.isPinned
                        ? "bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200"
                        : "btn-secondary"
                    }`}
                    onClick={handleTogglePin}
                  >
                    <PinIcon className="w-3.5 h-3.5" filled={discussion.isPinned} />
                    {discussion.isPinned ? "Oben lösen" : "Oben anpinnen"}
                  </button>
                )}

                {discussion.authorUsername === username && (
                  <button
                    className="btn btn-sm"
                    onClick={openEditDiscussion}
                  >
                    Bearbeiten
                  </button>
                )}

                {isAdmin && (
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={handleDeleteDiscussion}
                  >
                    Löschen
                  </button>
                )}
              </div>

              {/* Reactions on the discussion */}
              <ReactionBar
                reactions={discussion.reactions}
                emojis={EMOJIS}
                username={username}
                onReact={(emoji) => handleReact(emoji)}
              />
            </article>

            {/* Reply form – direkt unter der Frage */}
            <div className="grid gap-2 mt-2 border-t border-arena-border-light pt-4">
              <p className="text-xs text-arena-muted m-0">
                Formatierung: **fett**, *kursiv*, direkte URLs und Links werden erkannt. Bilder und YouTube-Videos können über die Symbole unten eingefügt werden.
              </p>
              <textarea
                ref={replyTextareaRef}
                className="input-base"
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                maxLength={3000}
                rows={3}
                placeholder="Deine Antwort zur Diskussion …"
              />
              <CommentToolbar
                textareaRef={replyTextareaRef}
                value={replyBody}
                onChange={setReplyBody}
              />
              <button
                className="btn self-start"
                onClick={handleReply}
                disabled={isSending || !replyBody.trim()}
              >
                {isSending ? "Wird gesendet …" : "Antworten"}
              </button>
            </div>

            {/* Replies */}
            <div className="grid gap-3 mt-4">
              <h2>
                {discussion.replies.length}{" "}
                {discussion.replies.length === 1 ? "Antwort" : "Antworten"}
              </h2>

              {discussion.replies.length === 0 ? (
                <p className="text-arena-muted">
                  Noch keine Antworten. Sei der Erste!
                </p>
              ) : (
                <div className="grid gap-3">
                  {(() => {
                    // Build tree: top-level + children
                    const topLevel = discussion.replies.filter((r) => !r.parentReplyId);
                    const childrenMap = new Map<string, ReplyItem[]>();
                    const replyMap = new Map<string, ReplyItem>();
                    for (const r of discussion.replies) {
                      replyMap.set(r.id, r);
                      if (r.parentReplyId) {
                        const list = childrenMap.get(r.parentReplyId) ?? [];
                        list.push(r);
                        childrenMap.set(r.parentReplyId, list);
                      }
                    }

                    function renderReply(reply: ReplyItem, depth: number) {
                      const children = childrenMap.get(reply.id) ?? [];
                      const parentReply = reply.parentReplyId ? (replyMap.get(reply.parentReplyId) ?? null) : null;
                      return (
                        <div key={reply.id} style={{ paddingLeft: depth > 0 ? Math.min(depth * 16, 40) : 0 }}>
                          <article className="rounded-lg border border-arena-border-light p-3">
                            {parentReply && (
                              <div className="flex items-start gap-1.5 mb-2 pl-2 border-l-2 border-arena-border text-xs text-arena-muted rounded-sm min-w-0">
                                <span className="font-semibold shrink-0 max-w-[50%] truncate">{parentReply.displayName || parentReply.authorUsername}:</span>
                                <span className="line-clamp-1 italic min-w-0">{parentReply.body.replace(/\*\*/g, "").replace(/\*/g, "").slice(0, 100)}{parentReply.body.length > 100 ? "…" : ""}</span>
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="flex items-center gap-1.5 flex-wrap">
                                <strong>{reply.displayName || reply.authorUsername}</strong>{" "}
                                <RoleBadges username={reply.authorUsername} hasProfile={reply.hasProfile} hasSpeakerProfile={reply.hasSpeakerProfile} hasBloggerProfile={reply.hasBloggerProfile} isAdmin={reply.isAdmin} />
                                {lastReadAt && new Date(reply.createdAt) > lastReadAt && (
                                  <span className="text-xs bg-arena-yellow text-arena-blue px-1.5 py-0.5 rounded font-medium">Neu</span>
                                )}
                              </span>
                              <span className="text-xs text-arena-muted">
                                {timeAgo(reply.createdAt)}
                              </span>
                            </div>
                            <div
                              className="discussion-body mt-1 text-[0.95rem] leading-relaxed [overflow-wrap:break-word]" style={{ wordBreak: "break-word" }}
                              dangerouslySetInnerHTML={{
                                __html: formatBody(reply.body),
                              }}
                            />
                            <div className="flex gap-2 mt-3 items-center">
                              <button
                                className="btn btn-sm text-xs"
                                onClick={() => {
                                  if (inlineReplyId === reply.id) {
                                    setInlineReplyId(null);
                                    setInlineReplyBody("");
                                  } else {
                                    setInlineReplyId(reply.id);
                                    setInlineReplyBody("");
                                    setEditingReplyId(null);
                                  }
                                }}
                              >
                                {inlineReplyId === reply.id ? "Abbrechen" : "Antworten"}
                              </button>
                              {reply.authorUsername === username && (
                                <>
                                  <button
                                    className="btn btn-sm text-xs"
                                    onClick={() => {
                                      if (editingReplyId === reply.id) {
                                        setEditingReplyId(null);
                                        setEditingReplyBody("");
                                      } else {
                                        openEditReply(reply);
                                        setInlineReplyId(null);
                                        setInlineReplyBody("");
                                      }
                                    }}
                                  >
                                    {editingReplyId === reply.id ? "Abbrechen" : "Bearbeiten"}
                                  </button>
                                  <button
                                    className="btn btn-sm btn-danger text-xs"
                                    onClick={() => handleDeleteReply(reply.id)}
                                  >
                                    Löschen
                                  </button>
                                </>
                              )}
                            </div>

                            {/* Reactions on reply */}
                            <ReactionBar
                              reactions={reply.reactions}
                              emojis={EMOJIS}
                              username={username}
                              onReact={(emoji) => handleReact(emoji, reply.id)}
                            />
                          </article>

                          {/* Inline Bearbeitungsformular */}
                          {editingReplyId === reply.id && (
                            <div className="mt-2 sm:ml-6 pl-3 border-l-2 border-arena-blue/30 grid gap-2">
                              <textarea
                                ref={editReplyTextareaRef}
                                className="input-base text-sm"
                                value={editingReplyBody}
                                onChange={(e) => setEditingReplyBody(e.target.value)}
                                maxLength={3000}
                                rows={3}
                                autoFocus
                              />
                              <CommentToolbar
                                textareaRef={editReplyTextareaRef}
                                value={editingReplyBody}
                                onChange={setEditingReplyBody}
                              />
                              <div className="flex gap-2">
                                <button
                                  className="btn btn-sm"
                                  onClick={() => handleUpdateReply(reply.id)}
                                  disabled={isUpdatingReply || !editingReplyBody.trim()}
                                >
                                  {isUpdatingReply ? "Wird gespeichert …" : "Speichern"}
                                </button>
                                <button
                                  className="btn btn-sm"
                                  onClick={() => { setEditingReplyId(null); setEditingReplyBody(""); }}
                                >
                                  Abbrechen
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Inline Antwortformular */}
                          {inlineReplyId === reply.id && (
                            <div className="mt-2 sm:ml-6 pl-3 border-l-2 border-arena-blue/30 grid gap-2">
                              <textarea
                                ref={inlineReplyTextareaRef}
                                className="input-base text-sm"
                                value={inlineReplyBody}
                                onChange={(e) => setInlineReplyBody(e.target.value)}
                                maxLength={3000}
                                rows={3}
                                placeholder={`Antwort an ${reply.displayName || reply.authorUsername} …`}
                                autoFocus
                              />
                              <CommentToolbar
                                textareaRef={inlineReplyTextareaRef}
                                value={inlineReplyBody}
                                onChange={setInlineReplyBody}
                              />
                              <div className="flex gap-2">
                                <button
                                  className="btn btn-sm"
                                  onClick={() => handleInlineReply(reply.id)}
                                  disabled={isSending || !inlineReplyBody.trim()}
                                >
                                  {isSending ? "Sende …" : "Absenden"}
                                </button>
                                <button
                                  className="btn btn-sm"
                                  onClick={() => { setInlineReplyId(null); setInlineReplyBody(""); }}
                                >
                                  Abbrechen
                                </button>
                              </div>
                            </div>
                          )}

                          {children.length > 0 && (
                            <div className="grid gap-3 mt-3">
                              {children.map((child) => renderReply(child, depth + 1))}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return topLevel.map((reply) => renderReply(reply, 0));
                  })()}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Edit discussion overlay */}
      {isEditingDiscussion && (
        <div
          className="overlay-backdrop"
          onClick={() => setIsEditingDiscussion(false)}
        >
          <div
            className="w-[min(660px,100%)] bg-white rounded-xl p-4 box-border grid gap-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Diskussion bearbeiten</h2>

            <label className="grid gap-1 text-[0.95rem]">
              Titel
              <input
                className="input-base"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                maxLength={200}
              />
            </label>

            <label className="grid gap-1 text-[0.95rem]">
              Beschreibung
              <textarea
                className="input-base"
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                maxLength={5000}
                rows={8}
              />
            </label>

            <div className="flex gap-2 justify-end">
              <button
                className="btn"
                onClick={handleUpdateDiscussion}
                disabled={
                  isUpdating || !editTitle.trim() || !editBody.trim()
                }
              >
                {isUpdating ? "Wird gespeichert ..." : "Speichern"}
              </button>
              <button
                className="btn"
                onClick={() => setIsEditingDiscussion(false)}
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
