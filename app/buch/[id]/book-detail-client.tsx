"use client";

import { ProgressiveImage } from "@/app/components/progressive-image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { normalizeGenre, getGenreSlug } from "@/lib/genres";
import { bookGenrePath } from "@/lib/book-catalog-path";
import { HeartIcon } from "@heroicons/react/24/solid";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import { showLesezeichenToast } from "@/app/components/lesezeichen-toast";
import { sanitizeBuyLinks } from "@/lib/books";
import type {
  AuthorBookSummaryDto,
  AuthorInfoDto,
  BookDetailDto,
  CoAuthorInfoDto,
} from "@/lib/book-detail";

/** Erkennt den Shop-Namen und ob es ein Affiliate-Link ist. */
function parseBuyLink(url: string): { label: string; isAffiliate: boolean } {
  try {
    let fixedUrl = url;
    if (!/^https?:\/\//i.test(fixedUrl)) {
      fixedUrl = "https://" + fixedUrl;
    }
    const u = new URL(fixedUrl);
    const host = u.hostname.toLowerCase();
    const search = u.search.toLowerCase();

    if (
      host.includes("amazon") ||
      host.includes("amzn.to") ||
      host.includes("amzn.eu") ||
      host.includes("amzlinks.")
    ) {
      const isAff =
        search.includes("tag=") ||
        host.includes("amzn.to") ||
        host.includes("amzn.eu") ||
        host === "link.amazon" ||
        host.includes("amzlinks.");
      return { label: "Amazon", isAffiliate: isAff };
    }
    if (host.includes("thalia")) {
      const isAff = search.includes("affiliate") || search.includes("partner") || search.includes("ref=");
      return { label: "Thalia", isAffiliate: isAff };
    }
    if (host.includes("hugendubel")) return { label: "Hugendubel", isAffiliate: search.includes("partner") || search.includes("affiliate") };
    if (host.includes("bod.de") || host.includes("bod.com")) return { label: "BoD", isAffiliate: false };
    if (host.includes("tolino")) return { label: "Tolino", isAffiliate: false };
    if (host.includes("apple.com") || host.includes("books.apple")) return { label: "Apple Books", isAffiliate: search.includes("at=") };
    if (host.includes("kobo.com")) return { label: "Kobo", isAffiliate: false };
    const genericAff = search.includes("tag=") || search.includes("ref=") || search.includes("affiliate") || search.includes("partner_id") || search.includes("aff_id");
    return { label: "Webseite", isAffiliate: genericAff };
  } catch {
    return { label: "Jetzt kaufen", isAffiliate: false };
  }
}

type Empfehlung = {
  id: string;
  username: string;
  displayName: string;
  text: string;
  createdAt: string;
};

type BookDetailClientProps = {
  initialBookId: string;
  initialBook: BookDetailDto;
  initialAuthor: AuthorInfoDto | null;
  initialCoAuthors: CoAuthorInfoDto[];
  initialAuthorBooks: AuthorBookSummaryDto[];
};

export default function BookDetailClient({
  initialBookId,
  initialBook,
  initialAuthor,
  initialCoAuthors,
  initialAuthorBooks,
}: BookDetailClientProps) {
  const bookId = initialBookId;
  const book = initialBook;
  const author = initialAuthor;
  const coAuthors = initialCoAuthors;
  const authorBooks = initialAuthorBooks;
  const validBuyLinks = sanitizeBuyLinks(book.buyLinks);

  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [empfehlungen, setEmpfehlungen] = useState<Empfehlung[]>([]);
  const [empText, setEmpText] = useState("");
  const [empBusy, setEmpBusy] = useState(false);
  const [empMsg, setEmpMsg] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  useEffect(() => {
    function sync() { setAccount(getStoredAccount()); }
    sync();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  /* ── Empfehlungen laden ── */
  useEffect(() => {
    if (!bookId) return;
    fetch(`/api/books/empfehlungen?bookId=${encodeURIComponent(bookId)}`)
      .then((r) => r.json())
      .then((d: { empfehlungen?: Empfehlung[] }) => setEmpfehlungen(d.empfehlungen ?? []))
      .catch(() => {});
  }, [bookId]);

  async function reloadEmpfehlungen() {
    const r = await fetch(`/api/books/empfehlungen?bookId=${encodeURIComponent(bookId)}`);
    const d = (await r.json()) as { empfehlungen?: Empfehlung[] };
    setEmpfehlungen(d.empfehlungen ?? []);
  }

  async function submitEmpfehlung() {
    if (!empText.trim()) return;
    setEmpBusy(true);
    setEmpMsg("");
    try {
      const res = await fetch("/api/books/empfehlungen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId, text: empText.trim() }),
      });
      const data = (await res.json()) as { message?: string; lesezeichen?: number; pointsAwarded?: boolean };
      if (!res.ok) throw new Error(data.message ?? "Fehler.");
      if (data.lesezeichen || data.pointsAwarded) showLesezeichenToast(data.lesezeichen ?? 1);
      setEmpMsg(data.message ?? "Gespeichert!");
      setEmpText("");
      await reloadEmpfehlungen();
    } catch (err) {
      setEmpMsg(err instanceof Error ? err.message : "Fehler beim Speichern.");
    } finally {
      setEmpBusy(false);
    }
  }

  async function deleteEmpfehlung(id: string) {
    if (!confirm("Empfehlung wirklich löschen?")) return;
    try {
      const res = await fetch(`/api/books/empfehlungen?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Fehler.");
      await reloadEmpfehlungen();
    } catch (err) {
      setEmpMsg(err instanceof Error ? err.message : "Fehler beim Löschen.");
    }
  }

  async function saveEdit(id: string) {
    if (!editText.trim()) return;
    setEmpBusy(true);
    try {
      const res = await fetch("/api/books/empfehlungen", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, text: editText.trim() }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Fehler.");
      setEditingId(null);
      setEditText("");
      await reloadEmpfehlungen();
    } catch (err) {
      setEmpMsg(err instanceof Error ? err.message : "Fehler beim Bearbeiten.");
    } finally {
      setEmpBusy(false);
    }
  }

  const alreadyRecommended = account
    ? empfehlungen.some((e) => e.username === account.username)
    : false;
  const isBookOwner = account?.username === book.ownerUsername;

  return (
    <main className="top-centered-main">
      <section className="card">
        <div className="mb-6 grid grid-cols-[200px_1fr] items-start gap-6 max-[600px]:grid-cols-1 max-[600px]:gap-4">
          <div className="relative w-[200px] aspect-[3/4] overflow-hidden rounded-lg border border-arena-border-light bg-arena-bg text-sm text-arena-muted max-[600px]:mx-auto max-[600px]:w-[150px] max-[380px]:w-[120px]">
            {book.coverImageUrl ? (
              <ProgressiveImage src={book.coverImageUrl} alt={`Cover von ${book.title}`} fill className="object-contain" sizes="200px" />
            ) : (
              <div className="grid place-items-center" style={{ aspectRatio: "3/4" }}>
                <span className="font-sans">Kein Cover</span>
              </div>
            )}
          </div>
          <div>
            <h1 className="font-sans text-3xl font-extrabold text-arena-blue max-sm:text-2xl tracking-tight mb-2.5">
              {book.title}
              {book.subtitle && (
                <span className="block text-xl font-semibold text-arena-blue/80 mt-1 font-sans">
                  {book.subtitle}
                </span>
              )}
              {author && (
                <span className="block text-base font-normal text-arena-muted mt-1 font-sans">
                  von{" "}
                  <Link href={`/autor/${encodeURIComponent(author.profileSlug || author.username)}`} className="text-arena-link hover:underline">
                    {author.name || author.username}
                  </Link>
                  {author.isUnclaimed && (
                    <span className="ml-2 inline-block text-[0.7rem] font-medium tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 align-middle">
                      Katalogeintrag
                    </span>
                  )}
                </span>
              )}
            </h1>
            {book.isUnclaimed && (
              <p className="my-2 text-xs text-arena-muted font-sans">
                Katalogeintrag. Du bist der Autor? Auf dem{" "}
                <Link href={`/autor/${encodeURIComponent(author?.profileSlug || book.ownerUsername)}`} className="text-arena-link hover:underline font-medium">
                  Autorenprofil
                </Link>{" "}
                kannst du diesen Eintrag beanspruchen.
              </p>
            )}
            {empfehlungen.length > 0 && (
              <div className="mb-3 flex items-center gap-1.5" title={`${empfehlungen.length} Empfehlung${empfehlungen.length !== 1 ? "en" : ""}`}>
                <HeartIcon className="h-5 w-5 text-red-500 flex-shrink-0" />
                <span className="text-base font-semibold text-red-600 font-sans">{empfehlungen.length}</span>
                <span className="text-sm text-arena-muted font-sans">{empfehlungen.length === 1 ? "Empfehlung" : "Empfehlungen"}</span>
              </div>
            )}
            <div className="mt-2 space-y-1">
              {author && (
                <p className="font-sans my-1">
                  <strong>Autor*in:</strong>{" "}
                  <Link href={`/autor/${encodeURIComponent(author.profileSlug || author.username)}`} className="font-sans text-arena-link hover:underline">
                    {author.name || author.username}
                  </Link>
                </p>
              )}
              {coAuthors.length > 0 && (
                <p className="font-sans my-1">
                  <strong>{coAuthors.length === 1 ? "Weitere Autor*in:" : "Weitere Autoren:"}</strong>{" "}
                  {coAuthors.map((ca, i) => (
                    <span key={ca.username} className="font-sans">
                      {i > 0 && ", "}
                      <Link href={`/autor/${encodeURIComponent(ca.profileSlug || ca.username)}`} className="font-sans text-arena-link hover:underline">
                        {ca.name || ca.username}
                      </Link>
                    </span>
                  ))}
                </p>
              )}
              {book.genre && (
                <p className="font-sans my-1">
                  <strong>Genre:</strong>{" "}
                  {Array.from(
                    new Set(
                      book.genre
                        .split(",")
                        .map((g) => normalizeGenre(g.trim()))
                        .filter(Boolean),
                    ),
                  ).map((g, i) => {
                    const slug = getGenreSlug(g);
                    return (
                      <span key={g} className="font-sans">
                        {i > 0 && ", "}
                        {slug && slug !== "sonstiges" ? (
                          <Link href={bookGenrePath(slug)} className="font-sans text-arena-link hover:underline">
                            {g}
                          </Link>
                        ) : (
                          <span>{g}</span>
                        )}
                      </span>
                    );
                  })}
                </p>
              )}
              {(book.ageFrom > 0 || book.ageTo > 0) && (
                <p className="font-sans my-1">
                  <strong>Alter:</strong> {book.ageFrom} bis {book.ageTo}
                </p>
              )}
              {book.publicationYear > 0 && (
                <p className="font-sans my-1">
                  <strong>Erscheinungsjahr:</strong> {book.publicationYear}
                </p>
              )}
              {book.publisher && (
                <p className="font-sans my-1">
                  <strong>Verlag:</strong> {book.publisher}
                </p>
              )}
              {book.isbn && (
                <p className="font-sans my-1">
                  <strong>ISBN:</strong> {book.isbn}
                </p>
              )}
              {book.pageCount > 0 && (
                <p className="font-sans my-1">
                  <strong>Seitenanzahl:</strong> {book.pageCount}
                </p>
              )}
            </div>
          </div>
        </div>

        {book.description && (
          <div className="mb-5">
            <h2 className="font-sans text-xl font-bold text-arena-blue tracking-tight mb-2">Beschreibung</h2>
            <p className="font-sans whitespace-pre-line [overflow-wrap:break-word] book-description text-sm text-arena-text leading-relaxed mt-1.5">{book.description}</p>
          </div>
        )}

        {validBuyLinks.length > 0 && (
          <div className="mb-4">
            <h2 className="font-sans text-xl font-bold text-arena-blue tracking-tight mb-2">Kaufen</h2>
            <div className="flex flex-wrap gap-2">
              {validBuyLinks.map((link) => {
                const { label, isAffiliate } = parseBuyLink(link);
                return (
                  <a key={link} href={link} target="_blank" rel={isAffiliate ? "noreferrer sponsored" : "noreferrer"} className="btn inline-flex items-center gap-1.5 font-sans">
                    {label}
                    {isAffiliate && <span className="text-[0.7rem] opacity-70 font-sans" title="Affiliate-Link">*</span>}
                  </a>
                );
              })}
            </div>
            {validBuyLinks.some((l) => parseBuyLink(l).isAffiliate) && (
              <p className="font-sans text-xs text-arena-muted mt-1.5">* Affiliate-Link – bei einem Kauf über diesen Link erhalten wir eine kleine Provision, ohne Mehrkosten für dich.</p>
            )}
          </div>
        )}

        {book.excerpts && book.excerpts.length > 0 && (
          <div className="mb-4">
            <h2 className="font-sans text-xl font-bold text-arena-blue tracking-tight mb-2">Textausschnitte</h2>
            <div className="flex flex-col gap-4">
              {book.excerpts.map((ex) => (
                <div key={ex.id} className="card-base bg-[#fafafa]/50 shadow-none p-4">
                  <h3 className="font-sans mb-2 mt-0 flex items-center gap-2 text-base font-bold text-arena-blue">
                    {ex.title}
                    <span className="font-sans text-xs text-arena-muted bg-arena-bg px-2 py-0.5 rounded-full border border-arena-border-light/40 font-semibold">{ex.type === "mp3" ? "MP3" : "Text"}</span>
                  </h3>
                  {ex.type === "text" && ex.content && (
                    <p className="font-sans m-0 max-h-[300px] overflow-y-auto whitespace-pre-wrap text-[0.95rem] leading-relaxed text-arena-text">{ex.content}</p>
                  )}
                  {ex.type === "mp3" && ex.fileUrl && (
                    <audio controls preload="none" className="w-full max-w-[400px] font-sans">
                      <source src={ex.fileUrl} type="audio/mpeg" />
                      Ihr Browser unterstützt kein Audio.
                    </audio>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {book.presentationVideoUrl && (
          <div className="mb-4">
            <h2 className="font-sans text-xl font-bold text-arena-blue tracking-tight mb-2">Vorstellungsvideo</h2>
            <Link
              href={`/video?url=${encodeURIComponent(book.presentationVideoUrl)}&title=${encodeURIComponent(book.title)}`}
              className="btn font-sans"
            >
              Video ansehen
            </Link>
          </div>
        )}

        {/* ── Mehr zum Autor ── */}
        {author && (
          <div className="mb-8 border-t border-arena-border-light pt-6">
            <h2 className="font-sans text-xl font-bold text-arena-blue tracking-tight mb-2">Mehr zum Autor</h2>
            <p className="font-sans mb-2">
              Hier kommst du zum Profil von{" "}
              <Link href={`/autor/${encodeURIComponent(author.profileSlug || author.username)}`} className="font-sans text-arena-link hover:underline">
                {author.name || author.username}
              </Link>.
            </p>
            {authorBooks.length > 0 && (
              <div className="mb-2">
                <div className="font-sans font-bold mb-1">Weitere Bücher von {author.name || author.username}:</div>
                <ul className="list-disc list-inside space-y-1 font-sans">
                  {authorBooks.map((b) => (
                    <li key={b.id} className="font-sans">
                      <Link href={`/buch/${b.id}`} className="font-sans text-arena-link hover:underline">{b.title}</Link>
                      {b.genre && (
                        <span className="font-sans text-arena-muted text-sm"> &ndash; {b.genre.split(",").map((g: string) => normalizeGenre(g.trim())).filter(Boolean).join(", ")}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* ── Empfehlungen ── */}
        <div className="mt-8 border-t border-arena-border-light pt-6">
          <h2 className="font-sans text-xl font-bold text-arena-blue tracking-tight mb-3">Empfehlungen</h2>

          {account && !alreadyRecommended && (
            <div className="card-base bg-[#fafafa]/50 shadow-none p-4 mb-4">
              <textarea
                className="input-base font-normal w-full"
                rows={3}
                maxLength={2000}
                placeholder="Schreibe eine Empfehlung für dieses Buch …"
                value={empText}
                onChange={(e) => setEmpText(e.target.value)}
              />
              <div className="mt-2 flex items-center gap-3">
                <button
                  className="btn font-sans"
                  disabled={empBusy || !empText.trim()}
                  onClick={submitEmpfehlung}
                >
                  {empBusy ? "Wird gespeichert …" : "Empfehlung abschicken"}
                </button>
                {empMsg && <span className="font-sans text-sm text-arena-muted">{empMsg}</span>}
              </div>
              <p className="font-sans mt-1.5 text-xs text-arena-muted">+1 Lesezeichen für dich und den Autor (max. 3 pro Tag)</p>
            </div>
          )}

          {account && alreadyRecommended && !empMsg && (
            <p className="font-sans mb-4 text-sm text-arena-muted">Du hast dieses Buch bereits empfohlen.</p>
          )}
          {empMsg && !empBusy && <p className="font-sans mb-4 text-sm text-arena-muted">{empMsg}</p>}

          {empfehlungen.length === 0 ? (
            <p className="font-sans text-sm text-arena-muted">Noch keine Empfehlungen. {!account && "Melde dich an, um die erste zu schreiben!"}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {empfehlungen.map((e) => {
                const isOwn = account?.username === e.username;
                const canDelete = isOwn || isBookOwner;
                const isEditing = editingId === e.id;

                return (
                  <div key={e.id} className="card-base bg-[#fafafa]/50 shadow-none p-4">
                    <div className="mb-1 flex items-baseline gap-2 flex-wrap">
                      <span className="font-sans font-bold text-arena-blue">{e.displayName}</span>
                      <span className="font-sans text-xs text-arena-muted">
                        {new Date(e.createdAt).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}
                      </span>
                      {account && (isOwn || canDelete) && !isEditing && (
                        <span className="ml-auto flex gap-2 text-xs font-sans">
                          {isOwn && (
                            <button
                              className="font-sans text-arena-muted hover:text-arena-text underline"
                              onClick={() => { setEditingId(e.id); setEditText(e.text); }}
                            >
                              Bearbeiten
                            </button>
                          )}
                          {canDelete && (
                            <button
                              className="font-sans text-red-600 hover:text-red-800 underline"
                              onClick={() => deleteEmpfehlung(e.id)}
                            >
                              Löschen
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                    {isEditing ? (
                      <div>
                        <textarea
                          className="input-base font-normal w-full"
                          rows={3}
                          maxLength={2000}
                          value={editText}
                          onChange={(ev) => setEditText(ev.target.value)}
                        />
                        <div className="mt-2 flex gap-2">
                          <button className="btn font-sans" disabled={empBusy || !editText.trim()} onClick={() => saveEdit(e.id)}>
                            {empBusy ? "Speichern …" : "Speichern"}
                          </button>
                          <button className="btn font-sans" onClick={() => { setEditingId(null); setEditText(""); }}>
                            Abbrechen
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="font-sans m-0 whitespace-pre-line text-[0.95rem] [overflow-wrap:break-word] text-arena-text leading-relaxed mt-1.5">{e.text}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Link href="/buecher" className="btn font-sans mt-6">Zurück zu Bücher entdecken</Link>
      </section>
    </main>
  );
}
