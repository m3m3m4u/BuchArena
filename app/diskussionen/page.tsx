"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getStoredAccount } from "@/lib/client-account";
import { showLesezeichenToast } from "@/app/components/lesezeichen-toast";
import { DISCUSSION_TOPICS, GENRE_TOPICS } from "@/lib/discussions";
import { CommentToolbar } from "@/app/components/comment-toolbar";
import PinIcon from "@/app/components/pin-icon";
import { ChartBarIcon, PlusIcon, DocumentTextIcon } from "@heroicons/react/24/outline";

type DiscussionItem = {
  id: string;
  authorUsername: string;
  displayName?: string;
  title: string;
  body: string;
  topic?: string;
  replyCount: number;
  lastActivityAt: string;
  createdAt: string;
  hasProfile?: boolean;
  hasSpeakerProfile?: boolean;
  hasBloggerProfile?: boolean;
  isAdmin?: boolean;
  unread?: boolean;
  isPinned?: boolean;
  pinnedAt?: string;
  pinnedBy?: string;
};

type PollVoteItem = { username: string; optionIndex: number };

type PollReplyItem = {
  id: string;
  authorUsername: string;
  displayName?: string;
  body: string;
  createdAt: string;
};

type PollItem = {
  id: string;
  authorUsername: string;
  displayName?: string;
  question: string;
  options: string[];
  votes: PollVoteItem[];
  totalVotes: number;
  replies: PollReplyItem[];
  createdAt: string;
};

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
            onClick={(e) => e.stopPropagation()}
          >
            {b.label}
          </Link>
        </span>
      ))})
    </span>
  );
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

export default function DiskussionenPage() {
  const router = useRouter();
  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [showOverlay, setShowOverlay] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [topic, setTopic] = useState("Allgemein");
  const [isSaving, setIsSaving] = useState(false);
  const [username, setUsername] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  /* ── Genre-Filter ── */
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [showGenreOverlay, setShowGenreOverlay] = useState(false);
  const [genreEditSelection, setGenreEditSelection] = useState<string[]>([]);
  const [isSavingGenres, setIsSavingGenres] = useState(false);

  const newBodyRef = useRef<HTMLTextAreaElement>(null);

  /* ── Filter / Suche ── */
  const [searchTerm, setSearchTerm] = useState("");
  const [filterTopic, setFilterTopic] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "activity">("activity");

  /* ── Paginierung ── */
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 25;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterTopic, sortBy]);

  /* ── Poll state ── */
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [showPollOverlay, setShowPollOverlay] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [isSavingPoll, setIsSavingPoll] = useState(false);
  const [votingPoll, setVotingPoll] = useState<string | null>(null);
  const [openPollId, setOpenPollId] = useState<string | null>(null);
  const [pollReplyBody, setPollReplyBody] = useState("");
  const [isSavingPollReply, setIsSavingPollReply] = useState(false);

  useEffect(() => {
    const account = getStoredAccount();
    if (account) {
      setUsername(account.username);
      setIsAdmin(account.role === "ADMIN" || account.role === "SUPERADMIN");
      void fetch("/api/profile/genre-treffpunkt")
        .then((r) => r.json())
        .then((data: { genres?: string[] }) => {
          if (Array.isArray(data.genres)) setSelectedGenres(data.genres);
        });
    }
  }, []);

  async function saveGenres() {
    setIsSavingGenres(true);
    try {
      const res = await fetch("/api/profile/genre-treffpunkt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ genres: genreEditSelection }),
      });
      if (res.ok) {
        setSelectedGenres(genreEditSelection);
        setShowGenreOverlay(false);
      }
    } finally {
      setIsSavingGenres(false);
    }
  }

  const loadDiscussions = useCallback(async () => {
    setIsLoading(true);
    setMessage("");

    try {
      const response = await fetch("/api/discussions/list", { method: "GET" });
      const data = (await response.json()) as {
        discussions?: DiscussionItem[];
        message?: string;
      };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Laden.");
      }

      setDiscussions(data.discussions ?? []);
    } catch {
      setMessage("Diskussionen konnten nicht geladen werden.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiscussions();
  }, [loadDiscussions]);

  const loadPolls = useCallback(async () => {
    try {
      const res = await fetch("/api/discussions/polls/list");
      const data = (await res.json()) as { polls?: PollItem[] };
      setPolls(data.polls ?? []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    void loadPolls();
  }, [loadPolls]);

  async function handleCreatePoll() {
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2) return;

    setIsSavingPoll(true);
    try {
      const res = await fetch("/api/discussions/polls/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, options: opts }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Fehler");

      setPollQuestion("");
      setPollOptions(["", ""]);
      setShowPollOverlay(false);
      await loadPolls();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Abstimmung konnte nicht erstellt werden.");
    } finally {
      setIsSavingPoll(false);
    }
  }

  async function handleVote(pollId: string, optionIndex: number) {
    setVotingPoll(pollId);
    try {
      const res = await fetch("/api/discussions/polls/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId, optionIndex }),
      });
      const data = (await res.json()) as { message?: string; lesezeichen?: number };
      if (!res.ok) throw new Error(data.message ?? "Fehler");
      if (data.lesezeichen) showLesezeichenToast(data.lesezeichen);
      await loadPolls();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Stimme konnte nicht abgegeben werden.");
    } finally {
      setVotingPoll(null);
    }
  }

  async function handlePollReply(pollId: string) {
    const text = pollReplyBody.trim();
    if (!text) return;
    setIsSavingPollReply(true);
    try {
      const res = await fetch("/api/discussions/polls/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId, body: text }),
      });
      const data = (await res.json()) as { message?: string; lesezeichen?: number };
      if (!res.ok) throw new Error(data.message ?? "Fehler");
      if (data.lesezeichen) showLesezeichenToast(data.lesezeichen);
      setPollReplyBody("");
      await loadPolls();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Antwort konnte nicht gespeichert werden.");
    } finally {
      setIsSavingPollReply(false);
    }
  }

  async function handleDeletePollReply(pollId: string, replyId: string) {
    if (!confirm("Antwort wirklich löschen?")) return;
    try {
      const res = await fetch("/api/discussions/polls/delete-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId, replyId }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Fehler");
      await loadPolls();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Antwort konnte nicht gelöscht werden.");
    }
  }

  async function handleAdminDelete(id: string) {
    if (!confirm("Diskussion wirklich löschen?")) return;
    try {
      const res = await fetch("/api/discussions/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Fehler");
      await loadDiscussions();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Diskussion konnte nicht gelöscht werden.");
    }
  }

  async function handleTogglePin(id: string, pin: boolean) {
    try {
      const res = await fetch("/api/discussions/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, pinned: pin }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Fehler");
      await loadDiscussions();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Thema konnte nicht angepinnt/gelöst werden.");
    }
  }

  async function handleCreate() {

    setIsSaving(true);

    try {
      const response = await fetch("/api/discussions/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorUsername: username,
          title: title.trim(),
          body: body.trim(),
          topic,
        }),
      });

      const data = (await response.json()) as { message?: string; lesezeichen?: number };

      if (!response.ok) {
        throw new Error(data.message ?? "Fehler beim Erstellen.");
      }

      if (data.lesezeichen) showLesezeichenToast(data.lesezeichen);
      setTitle("");
      setBody("");
      setTopic("Allgemein");
      setShowOverlay(false);
      await loadDiscussions();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Diskussion konnte nicht erstellt werden."
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (!username) {
    return (
      <main className="top-centered-main">
        <section className="card">
          <h1 className="page-title">Treffpunkt</h1>
          <p>
            Bitte <Link href="/auth">melde dich an</Link>, um am Treffpunkt
            teilzunehmen.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="top-centered-main">
      <section className="card">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center justify-between gap-3 sm:gap-4">
          <h1 className="page-title">Treffpunkt</h1>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              className="btn text-sm sm:text-base"
              onClick={() => { setGenreEditSelection(selectedGenres); setShowGenreOverlay(true); }}
            >
              Meine Genres
            </button>
            <Link href="/diskussionen/genre" className="btn text-sm sm:text-base">Genre-Treffpunkt</Link>
            <Link href="/quiz" className="btn text-sm sm:text-base">Quiz</Link>
            <Link href="/tauschboerse" className="btn text-sm sm:text-base">Tauschbörse</Link>
            <Link href="/social-media" className="btn btn-sm text-sm sm:text-base no-underline flex items-center gap-1.5">
              <span>Buch-Match</span>
            </Link>
            <button className="btn text-sm sm:text-base" onClick={() => setShowPollOverlay(true)}>
              Neue Abstimmung
            </button>
            <button className="btn btn-primary text-sm sm:text-base" onClick={() => setShowOverlay(true)}>
              <PlusIcon className="h-4 w-4 mr-1.5" />
              Neues Thema
            </button>
          </div>
        </div>

        {message && <p className="text-red-700">{message}</p>}

        <p className="text-sm text-arena-muted -mt-1">
          Der Treffpunkt dient dem gegenseitigen Austausch aller BuchArena-Mitglieder. Reine Werbeposts sind nicht vorgesehen. Wir freuen uns aber, wenn du durch kompetente Beiträge auf dich aufmerksam machst und so die Diskussion bereicherst.
        </p>

        {selectedGenres.length > 0 && (
          <div className="rounded-xl border border-arena-border p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Meine Genre-Treffpunkte</span>
              <button
                className="text-xs text-arena-blue hover:underline"
                onClick={() => { setGenreEditSelection(selectedGenres); setShowGenreOverlay(true); }}
              >
                Anpassen
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedGenres.map((genre) => (
                <Link
                  key={genre}
                  href={`/diskussionen/genre/${encodeURIComponent(genre)}`}
                  className="text-xs bg-arena-blue/10 text-arena-blue px-2.5 py-1 rounded-full hover:bg-arena-blue/20 transition-colors no-underline font-medium"
                >
                  {genre}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* ═══ Such- und Filterleiste ═══ */}
        <div className="grid gap-2">
          <div className="grid gap-2 sm:flex sm:items-center">
            <input
              type="text"
              className="input-base text-sm sm:flex-1"
              placeholder="Diskussionen durchsuchen …"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <select
              className="input-base text-sm w-full sm:w-auto"
              value={filterTopic}
              onChange={(e) => setFilterTopic(e.target.value)}
            >
              <option value="">Alle Themen</option>
              {DISCUSSION_TOPICS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-arena-muted text-xs">Sortieren:</span>
            <div className="flex gap-1 border border-arena-border-light rounded-lg p-0.5">
              <button
                className={`text-xs px-2.5 py-1 rounded transition-colors ${
                  sortBy === "activity" ? "bg-arena-blue text-white font-medium" : "text-arena-muted hover:text-arena-text"
                }`}
                onClick={() => setSortBy("activity")}
              >
                Neueste Aktivität
              </button>
              <button
                className={`text-xs px-2.5 py-1 rounded transition-colors ${
                  sortBy === "newest" ? "bg-arena-blue text-white font-medium" : "text-arena-muted hover:text-arena-text"
                }`}
                onClick={() => setSortBy("newest")}
              >
                Neueste Themen
              </button>
            </div>
          </div>
        </div>

        {isLoading ? (
          <p>Lade Diskussionen ...</p>
        ) : (() => {
          // Merge discussions & polls into one sorted list
          type ListItem = { type: "discussion"; data: DiscussionItem } | { type: "poll"; data: PollItem };

          const search = searchTerm.trim().toLowerCase();

          const filteredDiscussions = discussions.filter((d) => {
            if (filterTopic === "Abstimmung") return false;
            if (filterTopic && (d.topic || "Allgemein") !== filterTopic) return false;
            if (search && !d.title.toLowerCase().includes(search) && !d.body.toLowerCase().includes(search) && !(d.displayName || d.authorUsername).toLowerCase().includes(search)) return false;
            return true;
          });

          const filteredPolls = polls.filter((p) => {
            if (filterTopic && filterTopic !== "Abstimmung") return false;
            if (search && !p.question.toLowerCase().includes(search)) return false;
            return true;
          });

          const items: ListItem[] = [
            ...filteredDiscussions.map((d) => ({ type: "discussion" as const, data: d })),
            ...filteredPolls.map((p) => ({ type: "poll" as const, data: p })),
          ].sort((a, b) => {
            const aPinned = a.type === "discussion" && Boolean(a.data.isPinned);
            const bPinned = b.type === "discussion" && Boolean(b.data.isPinned);
            if (aPinned !== bPinned) {
              return aPinned ? -1 : 1;
            }
            if (sortBy === "newest") {
              return new Date(b.data.createdAt).getTime() - new Date(a.data.createdAt).getTime();
            }
            // activity: lastActivityAt für Diskussionen, createdAt für Abstimmungen
            const aTime = a.type === "discussion"
              ? new Date((a.data as DiscussionItem).lastActivityAt ?? a.data.createdAt).getTime()
              : new Date(a.data.createdAt).getTime();
            const bTime = b.type === "discussion"
              ? new Date((b.data as DiscussionItem).lastActivityAt ?? b.data.createdAt).getTime()
              : new Date(b.data.createdAt).getTime();
            return bTime - aTime;
          });

          if (items.length === 0) {
            if (search || filterTopic) return <p className="text-arena-muted text-sm">Keine Ergebnisse für diese Filter.</p>;
            return <p>Noch keine Diskussionen vorhanden. Starte das erste Thema!</p>;
          }

          const totalPages = Math.ceil(items.length / ITEMS_PER_PAGE);
          const clampedPage = Math.min(Math.max(currentPage, 1), totalPages);
          const paginatedItems = items.slice((clampedPage - 1) * ITEMS_PER_PAGE, clampedPage * ITEMS_PER_PAGE);

          return (
            <div className="grid gap-3">
              <div className="grid gap-3">
                {paginatedItems.map((item) => {
                if (item.type === "discussion") {
                  const d = item.data;
                  return (
                    <div
                      key={`d-${d.id}`}
                      onClick={() => router.push(`/diskussionen/${d.id}`)}
                      className={`flex gap-3 items-start p-4 cursor-pointer hover:shadow-xs transition-all duration-200 no-underline text-inherit ${
                        d.isPinned
                          ? "border-2 border-amber-400/90 bg-amber-50/25 hover:bg-amber-50/45 rounded-xl shadow-xs"
                          : d.unread
                            ? "border border-arena-yellow bg-arena-yellow/5 hover:bg-arena-yellow/10 rounded-xl"
                            : "card-base hover:border-gray-500"
                      }`}
                    >
                      <div className={`p-2.5 rounded-xl flex-shrink-0 mt-0.5 ${
                        d.isPinned
                          ? "bg-amber-100 text-amber-800"
                          : d.unread
                            ? "bg-arena-yellow/20 text-arena-blue"
                            : "bg-arena-blue/5 text-arena-blue"
                      }`}>
                        <DocumentTextIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2 sm:gap-3">
                          <span className={`font-sans text-sm sm:text-base line-clamp-2 min-w-0 flex-1 ${d.unread || d.isPinned ? "font-bold" : "font-semibold"}`}>
                            {d.title}
                          </span>
                          <span className="font-sans text-xs text-arena-muted whitespace-nowrap flex-shrink-0">
                            {d.replyCount} {d.replyCount === 1 ? "Antwort" : "Antworten"}
                          </span>
                        </div>
                        <div className="font-sans flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs sm:text-sm text-arena-muted mt-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {d.isPinned && (
                              <span className="font-sans inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.5 rounded font-medium whitespace-nowrap flex-shrink-0">
                                <PinIcon className="w-3 h-3 text-amber-800" filled />
                                Angepinnt
                              </span>
                            )}
                            {d.unread && (
                              <span className="font-sans inline-flex items-center gap-1 text-xs bg-arena-yellow text-arena-blue px-1.5 py-0.5 rounded font-medium whitespace-nowrap flex-shrink-0">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-arena-blue/60" />
                                Neu
                              </span>
                            )}
                            {d.topic && d.topic !== "Allgemein" && (
                              <span className="font-sans text-xs bg-arena-blue/10 text-arena-blue px-1.5 py-0.5 rounded font-medium whitespace-nowrap flex-shrink-0">{d.topic}</span>
                            )}
                            <span className="font-sans truncate">
                              von {d.displayName || d.authorUsername}{" "}
                              <RoleBadges username={d.authorUsername} hasProfile={d.hasProfile} hasSpeakerProfile={d.hasSpeakerProfile} hasBloggerProfile={d.hasBloggerProfile} isAdmin={d.isAdmin} />
                            </span>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="font-sans text-xs text-arena-muted">
                              zuletzt aktiv {timeAgo(d.lastActivityAt)}
                            </span>
                            {(isAdmin || d.authorUsername === username) && (
                              <button
                                className={`font-sans text-xs px-2 py-0.5 rounded font-medium transition-colors inline-flex items-center gap-1 ${
                                  d.isPinned
                                    ? "text-amber-800 hover:text-amber-950 bg-amber-100/70 hover:bg-amber-200"
                                    : "text-gray-600 hover:text-arena-blue hover:bg-gray-100"
                                }`}
                                title={d.isPinned ? "Thema oben lösen" : "Thema oben anpinnen"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleTogglePin(d.id, !d.isPinned);
                                }}
                              >
                                <PinIcon className="w-3 h-3" filled={d.isPinned} />
                                {d.isPinned ? "Lösen" : "Anpinnen"}
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                className="font-sans text-xs text-red-500 hover:text-red-700 px-1.5 py-0.5 rounded hover:bg-red-50 transition-colors"
                                onClick={(e) => { e.stopPropagation(); void handleAdminDelete(d.id); }}
                              >
                                Löschen
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const poll = item.data;
                return (
                  <div
                    key={`p-${poll.id}`}
                    onClick={() => setOpenPollId(poll.id)}
                    className="card-base p-4 cursor-pointer hover:border-gray-500 hover:shadow-xs transition-all duration-200 no-underline text-inherit flex gap-3 items-start"
                  >
                    <div className="p-2.5 bg-arena-selected text-arena-blue-light rounded-xl flex-shrink-0 mt-0.5">
                      <ChartBarIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3 min-w-0">
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="font-sans text-sm sm:text-base font-semibold line-clamp-2 min-w-0">
                            {poll.question}
                          </span>
                          <p className="font-sans text-xs text-arena-muted mt-1 m-0">
                            {poll.options.length} Optionen
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1 flex-shrink-0">
                          <span className="font-sans text-xs text-arena-muted whitespace-nowrap">
                            {poll.totalVotes} {poll.totalVotes === 1 ? "Stimme" : "Stimmen"}
                          </span>
                          <span className="text-xs text-arena-muted whitespace-nowrap">
                            {poll.replies.length} {poll.replies.length === 1 ? "Kommentar" : "Kommentare"}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm text-arena-muted mt-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs bg-arena-selected text-arena-blue-light px-1.5 py-0.5 rounded font-medium whitespace-nowrap flex-shrink-0">Abstimmung</span>
                          <span>von {poll.displayName || poll.authorUsername}</span>
                        </div>
                        <span className="text-xs text-arena-muted">{timeAgo(poll.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>

              {/* Paginierung */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-4 pt-2 border-t border-arena-border-light">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={clampedPage <= 1}
                    onClick={() => setCurrentPage(clampedPage - 1)}
                  >
                    ← Zurück
                  </button>
                  <span className="text-sm text-arena-muted font-sans">
                    Seite {clampedPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={clampedPage >= totalPages}
                    onClick={() => setCurrentPage(clampedPage + 1)}
                  >
                    Weiter →
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* ═══ Poll Detail Overlay ═══ */}
      {openPollId && (() => {
        const poll = polls.find((p) => p.id === openPollId);
        if (!poll) return null;
        const isPollAuthor = Boolean(username) && poll.authorUsername === username;
        const hasVoted = Boolean(username) && poll.votes.some((v) => v.username === username);
        const myVote = username ? poll.votes.find((v) => v.username === username) : undefined;
        const canSeeResults = hasVoted || isPollAuthor;
        const total = poll.totalVotes;

        return (
          <div className="overlay-backdrop" onClick={() => { setOpenPollId(null); setPollReplyBody(""); }}>
            <div className="w-[min(600px,100%)] bg-white rounded-xl p-4 sm:p-5 box-border grid gap-3 sm:gap-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div>
                <h2 className="m-0 mb-1 text-lg font-semibold">{poll.question}</h2>
                <p className="text-sm text-arena-muted m-0">
                  von {poll.displayName || poll.authorUsername} · {timeAgo(poll.createdAt)} · {total} {total === 1 ? "Stimme" : "Stimmen"}
                </p>
              </div>

              <div className="grid gap-2">
                {poll.options.map((opt, idx) => {
                  const count = poll.votes.filter((v) => v.optionIndex === idx).length;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  const isMyVote = myVote?.optionIndex === idx;

                  if (canSeeResults && !hasVoted) {
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={votingPoll === poll.id}
                        onClick={() => handleVote(poll.id, idx)}
                        className="relative w-full text-left rounded-lg border border-arena-border hover:border-blue-400 transition-colors cursor-pointer disabled:opacity-50 overflow-hidden"
                      >
                        <div
                          className="absolute inset-0 rounded-lg transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: "rgb(229 231 235)",
                          }}
                        />
                        <div className="relative flex items-center justify-between px-3 py-2.5">
                          <span className="text-sm">{opt}</span>
                          <span className="text-sm font-medium tabular-nums">{pct}%</span>
                        </div>
                      </button>
                    );
                  }

                  if (hasVoted) {
                    return (
                      <div key={idx} className="relative">
                        <div
                          className="absolute inset-0 rounded-lg transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isMyVote ? "rgb(59 130 246 / 0.2)" : "rgb(229 231 235)",
                          }}
                        />
                        <div className={`relative flex items-center justify-between px-3 py-2.5 rounded-lg border ${isMyVote ? "border-blue-400 font-medium" : "border-transparent"}`}>
                          <span className="text-sm">
                            {isMyVote && <span className="mr-1">✓</span>}
                            {opt}
                          </span>
                          <span className="text-sm font-medium tabular-nums">{pct}%</span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={votingPoll === poll.id}
                      onClick={() => handleVote(poll.id, idx)}
                      className="w-full text-left px-3 py-2.5 rounded-lg border border-arena-border hover:border-blue-400 hover:bg-arena-selected transition-colors text-sm cursor-pointer disabled:opacity-50"
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              {hasVoted ? (
                <p className="text-xs text-arena-muted m-0">Du hast bereits abgestimmt.</p>
              ) : isPollAuthor ? (
                <p className="text-xs text-arena-muted m-0">
                  Als Initiator siehst du das Ergebnis jederzeit. Klicke auf eine Option, um selbst abzustimmen.
                </p>
              ) : null}

              {/* ── Antworten ── */}
              <div className="border-t border-arena-border-light pt-3 grid gap-3">
                <h3 className="text-base font-semibold m-0">
                  Kommentare ({poll.replies.length})
                </h3>

                {poll.replies.length > 0 && (
                  <div className="grid gap-2">
                    {poll.replies.map((r) => (
                      <div key={r.id} className="rounded-lg border border-arena-border-light p-2.5 text-sm">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-medium text-xs">{r.displayName || r.authorUsername}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-arena-muted">{timeAgo(r.createdAt)}</span>
                            {(isAdmin || r.authorUsername === username) && (
                              <button
                                className="text-xs text-red-500 hover:text-red-700"
                                onClick={() => void handleDeletePollReply(poll.id, r.id)}
                              >
                                Löschen
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="m-0 text-sm whitespace-pre-wrap">{r.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-2">
                  <textarea
                    className="input-base text-sm"
                    rows={3}
                    maxLength={3000}
                    placeholder="Kommentar schreiben …"
                    value={pollReplyBody}
                    onChange={(e) => setPollReplyBody(e.target.value)}
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      className="btn text-sm"
                      disabled={isSavingPollReply || !pollReplyBody.trim()}
                      onClick={() => void handlePollReply(poll.id)}
                    >
                      {isSavingPollReply ? "Wird gespeichert …" : "Kommentieren"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button className="btn" onClick={() => { setOpenPollId(null); setPollReplyBody(""); }}>Schließen</button>
              </div>
            </div>
          </div>
        );
      })()}

      {showGenreOverlay && (
        <div className="overlay-backdrop" onClick={() => setShowGenreOverlay(false)}>
          <div className="w-[min(600px,100%)] bg-white rounded-xl p-4 sm:p-5 box-border grid gap-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold m-0">Genre-Treffpunkte auswählen</h2>
            <p className="text-sm text-arena-muted -mt-2">
              Welche Genres möchtest du direkt im Treffpunkt sehen? Standardmäßig keins ausgewählt.
            </p>
            <div className="flex justify-end">
              <button
                className="text-xs text-arena-blue hover:underline"
                onClick={() => setGenreEditSelection([...GENRE_TOPICS])}
              >
                Alle auswählen
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {GENRE_TOPICS.map((genre) => (
                <label
                  key={genre}
                  className="flex items-center gap-2 cursor-pointer rounded-lg border border-arena-border hover:border-arena-blue hover:bg-arena-blue/5 transition-colors px-3 py-2"
                >
                  <input
                    type="checkbox"
                    checked={genreEditSelection.includes(genre)}
                    onChange={() =>
                      setGenreEditSelection((prev) =>
                        prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
                      )
                    }
                    className="accent-arena-blue"
                  />
                  <span className="text-sm">{genre}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn text-sm" onClick={() => setShowGenreOverlay(false)}>Abbrechen</button>
              <button
                className="btn btn-primary text-sm disabled:opacity-50"
                disabled={isSavingGenres}
                onClick={() => void saveGenres()}
              >
                {isSavingGenres ? "Speichern…" : "Speichern"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showOverlay && (
        <div className="overlay-backdrop" onClick={() => setShowOverlay(false)}>
          <div className="w-[min(660px,100%)] bg-white rounded-xl p-4 box-border grid gap-3.5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">Neues Diskussionsthema</h2>

            <label className="grid gap-1 text-[0.95rem]">
              Titel
              <input
                className="input-base"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Worum soll diskutiert werden?"
              />
            </label>

            <label className="grid gap-1 text-[0.95rem]">
              Thema
              <select
                className="input-base"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              >
                {DISCUSSION_TOPICS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>

            <div className="grid gap-1 text-[0.95rem]">
              <span>Beschreibung</span>
              <textarea
                ref={newBodyRef}
                className="input-base"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={5000}
                rows={8}
                placeholder="Beschreibe das Thema genauer ..."
              />
              <CommentToolbar
                textareaRef={newBodyRef}
                value={body}
                onChange={setBody}
              />
            </div>

            <div className="flex gap-2 justify-end">
              <button
                className="btn"
                onClick={handleCreate}
                disabled={isSaving || !title.trim() || !body.trim()}
              >
                {isSaving ? "Wird erstellt ..." : "Thema erstellen"}
              </button>
              <button
                className="btn"
                onClick={() => setShowOverlay(false)}
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}

      {showPollOverlay && (
        <div className="overlay-backdrop" onClick={() => setShowPollOverlay(false)}>
          <div className="w-[min(520px,100%)] bg-white rounded-xl p-4 box-border grid gap-3.5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">Neue Abstimmung</h2>

            <label className="grid gap-1 text-[0.95rem]">
              Frage
              <input
                className="input-base"
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                maxLength={300}
                placeholder="Worüber soll abgestimmt werden?"
              />
            </label>

            <div className="grid gap-2">
              <span className="text-[0.95rem]">Optionen</span>
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    className="input-base flex-1"
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[idx] = e.target.value;
                      setPollOptions(next);
                    }}
                    maxLength={100}
                    placeholder={`Option ${idx + 1}`}
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      className="text-red-500 hover:text-red-700 text-sm px-1"
                      onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 10 && (
                <button
                  type="button"
                  className="btn btn-sm w-fit"
                  onClick={() => setPollOptions([...pollOptions, ""])}
                >
                  + Option hinzufügen
                </button>
              )}
            </div>

            <div className="flex gap-2 justify-end">
              <button
                className="btn"
                onClick={handleCreatePoll}
                disabled={isSavingPoll || !pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2}
              >
                {isSavingPoll ? "Wird erstellt ..." : "Abstimmung erstellen"}
              </button>
              <button
                className="btn"
                onClick={() => setShowPollOverlay(false)}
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
