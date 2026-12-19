"use client";

import NextImage from "next/image";
import { BookOpenIcon, EnvelopeIcon, InformationCircleIcon } from "@heroicons/react/24/outline";

import Link from "next/link";

import { useEffect, useState, useCallback } from "react";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
  type LoggedInAccount,
} from "@/lib/client-account";
import {
  AdminNav,
  AdminOverviewDashboard,
  type AdminTab,
  type AdminCategory,
} from "./AdminNav";

type UserListEntry = {
  username: string;
  email: string;
  role: string;
  status?: string;
  profileName?: string;
  hasProfile?: boolean;
  hasSpeakerProfile?: boolean;
  hasBloggerProfile?: boolean;
  hasTestleserProfile?: boolean;
  hasLektorenProfile?: boolean;
  bookCount?: number;
  distinctRecipients?: number;
  spamReportCount?: number;
  spamFlagged?: boolean;
  isSpamSuspect?: boolean;
  spamWhitelisted?: boolean;
  createdAt?: string | null;
  lastOnline?: string | null;
  newsletterOptIn?: boolean;
  schreibwerkstattCreator?: boolean;
};

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "–";
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "–";
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })
    + " " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

/* ── Analytics-Typen ── */
type DayData = { date: string; count: number; unique: number; loggedIn: number; anonymous: number };
type PageData = { page: string; count: number };
type ReferrerData = { referrer: string; count: number };
type AnalyticsData = {
  visitorsPerDay: DayData[];
  topPages: PageData[];
  topReferrers: ReferrerData[];
  totalViews: number;
  todayViews: number;
  todayUniqueVisitors: number;
  todayLoggedInUsers: number;
  todayAnonymousUsers: number;
  days: number;
};

function tryExtractHost(url: string): string {
  try {
    const u = new URL(url);
    const decodedPath = decodeURIComponent(u.pathname);
    const pathWithoutSlash = decodedPath.replace(/^\//, "");
    if (pathWithoutSlash.startsWith(u.hostname)) {
      const realPath = pathWithoutSlash.slice(u.hostname.length);
      return u.hostname + (realPath.startsWith("/") ? realPath : "/" + realPath);
    }
    return u.hostname;
  } catch {
    return url;
  }
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default function AdminPage() {
  const [account, setAccount] = useState<LoggedInAccount | null>(null);
  const [users, setUsers] = useState<UserListEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [mainTab, setMainTab] = useState<AdminTab>("overview");
  const [activeCategory, setActiveCategory] = useState<AdminCategory>("overview");

  const handleSelectTab = useCallback((tab: AdminTab) => {
    setMainTab(tab);
    if (tab === "overview") setActiveCategory("overview");
    else if (tab === "users" || tab === "buchzirkel" || tab === "nachrichten") setActiveCategory("community");
    else if (tab === "bdw" || tab === "katalog") setActiveCategory("actions");
    else if (tab === "analytics") setActiveCategory("analytics");

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (tab === "overview") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", tab);
      }
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (
        tabParam &&
        ["overview", "bdw", "analytics", "nachrichten", "users", "buchzirkel", "katalog"].includes(tabParam)
      ) {
        handleSelectTab(tabParam as AdminTab);
      }
    }
  }, [handleSelectTab]);

  /* ── Katalog & Unbeanspruchte Einträge ── */
  const [catalogSettings, setCatalogSettings] = useState<{ hideUnclaimedBooks: boolean; hideUnclaimedAuthors: boolean }>({
    hideUnclaimedBooks: false,
    hideUnclaimedAuthors: false,
  });
  const [catalogStats, setCatalogStats] = useState<{
    totalBooks: number;
    unclaimedBooks: number;
    manualBooks: number;
    totalAuthors: number;
    unclaimedAuthors: number;
    manualAuthors: number;
  } | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [catalogMsg, setCatalogMsg] = useState("");
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  type AuthorClaimEntry = {
    id: string;
    authorUsername: string;
    authorDisplayName: string;
    requesterName: string;
    requesterEmail: string;
    note: string;
    status: "pending" | "approved" | "rejected";
    createdAt: string;
  };
  const [authorClaims, setAuthorClaims] = useState<AuthorClaimEntry[]>([]);

  /* ── User-Suche & Paginierung ── */
  const [userSearch, setUserSearch] = useState("");
  const [spamFilterOnly, setSpamFilterOnly] = useState(false);
  const [userPage, setUserPage] = useState(1);
  const usersPerPage = 25;

  /* ── Benutzername ändern ── */
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [newUsername, setNewUsername] = useState("");

  /* ── Passwort zurücksetzen ── */
  const [pwResetTarget, setPwResetTarget] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  /* ── E-Mail ändern ── */
  const [emailChangeTarget, setEmailChangeTarget] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");

  /* ── Buch der Woche ── */
  const [bdwTitle, setBdwTitle] = useState("");
  const [bdwAuthor, setBdwAuthor] = useState("");
  const [bdwSpeaker, setBdwSpeaker] = useState("");
  const [bdwYoutube, setBdwYoutube] = useState("");
  const [bdwBuyUrl, setBdwBuyUrl] = useState("");
  const [bdwActive, setBdwActive] = useState(true);
  const [bdwMsg, setBdwMsg] = useState("");
  const [bdwLoading, setBdwLoading] = useState(false);
  const [bdwLoaded, setBdwLoaded] = useState(false);
  const [bdwBookId, setBdwBookId] = useState("");
  const [bdwAuthorUsername, setBdwAuthorUsername] = useState("");
  const [bdwSpeakerUsername, setBdwSpeakerUsername] = useState("");
  type BdwSubItem = {
    id: string;
    username: string;
    authorDisplayName: string;
    title: string;
    author: string;
    speaker?: string;
    youtubeUrl: string;
    buyUrl?: string;
    status: string;
    timesSelected: number;
    authorTimesWon?: number;
    bookmarks: number;
    weight: number;
    createdAt: string;
  };
  const [bdwSubmissions, setBdwSubmissions] = useState<BdwSubItem[]>([]);
  const [bdwCycleInfo, setBdwCycleInfo] = useState<{ formattedNextDraw?: string; currentCycleKey?: string } | null>(null);
  const [bdwDrawing, setBdwDrawing] = useState(false);

  /* ── Buch-Suche (BdW) ── */
  type BookOption = { id: string; title: string; author: string; ownerUsername: string; buyLinks: string[] };
  const [bdwBooks, setBdwBooks] = useState<BookOption[]>([]);
  const [bdwBookQuery, setBdwBookQuery] = useState("");
  const [bdwBookOpen, setBdwBookOpen] = useState(false);

  /* ── Sprecher-Suche (BdW) ── */
  type SpeakerOption = { username: string; displayName: string };
  const [bdwSpeakers, setBdwSpeakers] = useState<SpeakerOption[]>([]);
  const [bdwSpeakerQuery, setBdwSpeakerQuery] = useState("");
  const [bdwSpeakerOpen, setBdwSpeakerOpen] = useState(false);

  /* ── Buchzirkel ── */
  type BewerbungCount = { ausstehend: number; angenommen: number; abgelehnt: number; gesamt: number };
  type AdminBuchzirkel = {
    _id: string;
    typ: string;
    titel: string;
    genre: string;
    status: string;
    veranstalterUsername: string;
    veranstalterInstagram: string;
    veranstalterName: string;
    bewerbungBis: string;
    maxTeilnehmer: number;
    createdAt: string;
    updatedAt?: string;
    bewerbungen: BewerbungCount;
    teilnehmerAnzahl: number;
    leseabschnitteAnzahl: number;
    coverImageUrl?: string;
    mediaImageUrl?: string;
    genreFilter?: string[];
  };
  const [buchzirkelList, setBuchzirkelList] = useState<AdminBuchzirkel[]>([]);
  const [buchzirkelLoading, setBuchzirkelLoading] = useState(false);
  const [buchzirkelLoaded, setBuchzirkelLoaded] = useState(false);
  const [buchzirkelFilter, setBuchzirkelFilter] = useState("");
  const [buchzirkelStatusFilter, setBuchzirkelStatusFilter] = useState("alle");
  const [buchzirkelBusy, setBuchzirkelBusy] = useState<string | null>(null);
  const [buchzirkelSocialView, setBuchzirkelSocialView] = useState(false);

  function cleanInstaHandle(raw: string): string {
    // URL-Präfixe entfernen
    let h = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "");
    // @ am Anfang entfernen
    h = h.replace(/^@/, "");
    // Alles ab / oder ? abschneiden
    h = h.split(/[/?#]/)[0];
    return h.trim();
  }

  async function changeBuchzirkelStatus(id: string, status: string) {
    setBuchzirkelBusy(id);
    try {
      const res = await fetch("/api/admin/buchzirkel", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error ?? "Fehler"); }
      setBuchzirkelList((prev) => prev.map((z) => z._id === id ? { ...z, status } : z));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Status konnte nicht geändert werden.");
    } finally {
      setBuchzirkelBusy(null);
    }
  }

  /* ── Analytics ── */
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [analyticsTab, setAnalyticsTab] = useState<"chart" | "pages" | "referrer">("chart");
  const [analyticsLoaded, setAnalyticsLoaded] = useState(false);

  useEffect(() => {
    function syncAccount() {
      setAccount(getStoredAccount());
    }

    syncAccount();
    window.addEventListener(ACCOUNT_CHANGED_EVENT, syncAccount);
    window.addEventListener("storage", syncAccount);

    return () => {
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, syncAccount);
      window.removeEventListener("storage", syncAccount);
    };
  }, []);

  useEffect(() => {
    async function loadUsers() {
      if (!account) {
        setIsLoading(false);
        setUsers([]);
        return;
      }

      if (account.role !== "SUPERADMIN" && account.role !== "ADMIN") {
        setIsLoading(false);
        setUsers([]);
        setMessage("Nur Admins dürfen diese Seite sehen.");
        return;
      }

      setIsLoading(true);
      setMessage("");

      try {
        const response = await fetch("/api/admin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requesterUsername: account.username }),
        });

        const data = (await response.json()) as { users?: UserListEntry[]; message?: string };
        if (!response.ok) {
          throw new Error(data.message ?? "Fehler beim Laden.");
        }

        setUsers(data.users ?? []);
      } catch {
        setMessage("User-Übersicht konnte nicht geladen werden.");
      } finally {
        setIsLoading(false);
      }
    }

    loadUsers();
  }, [account]);

  // Buch der Woche laden
  const loadBdwData = useCallback(() => {
    fetch("/api/buch-der-woche?admin=1").then(r => r.json()).then(d => {
      if (d.buchDerWoche) {
        setBdwTitle(d.buchDerWoche.title ?? "");
        setBdwAuthor(d.buchDerWoche.author ?? "");
        setBdwSpeaker(d.buchDerWoche.speaker ?? "");
        setBdwYoutube(d.buchDerWoche.youtubeUrl ?? "");
        setBdwBuyUrl(d.buchDerWoche.buyUrl ?? "");
        setBdwActive(d.buchDerWoche.active ?? true);
        setBdwBookId(d.buchDerWoche.bookId ?? "");
        setBdwAuthorUsername(d.buchDerWoche.authorUsername ?? "");
        setBdwSpeakerUsername(d.buchDerWoche.speakerUsername ?? "");
      }
      if (d.cycleInfo) setBdwCycleInfo(d.cycleInfo);
      if (Array.isArray(d.submissions)) setBdwSubmissions(d.submissions);
    }).catch(() => {});
  }, []);

  async function triggerBdwDraw(submissionId?: string) {
    if (!submissionId && !window.confirm("Möchtest du jetzt die automatische Zufallsauslosung (nach Lesezeichen gewichtet) starten?")) {
      return;
    }
    setBdwDrawing(true);
    setBdwMsg("");
    try {
      const res = await fetch("/api/buch-der-woche", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "trigger-draw", submissionId }),
      });
      const d = await res.json();
      if (res.ok) {
        setBdwMsg(d.message);
        loadBdwData();
      } else {
        setBdwMsg(d.error || "Fehler");
      }
    } catch {
      setBdwMsg("Netzwerkfehler");
    } finally {
      setBdwDrawing(false);
    }
  }

  useEffect(() => {
    if ((mainTab !== "bdw" && mainTab !== "overview") || bdwLoaded) return;
    setBdwLoaded(true);
    loadBdwData();
    // Sprecher laden
    fetch("/api/speakers/discover").then(r => r.json()).then(d => {
      setBdwSpeakers((d.speakers ?? []).map((s: Record<string, unknown>) => ({
        username: s.username as string,
        displayName: s.displayName as string,
      })));
    }).catch(() => {});
  }, [mainTab, bdwLoaded, loadBdwData]);

  // Bücher server-seitig suchen (debounced)
  useEffect(() => {
    const q = bdwBookQuery.trim();
    if (q.length < 2) { setBdwBooks([]); return; }
    const timer = setTimeout(() => {
      fetch(`/api/books/discover?q=${encodeURIComponent(q)}`)
        .then(r => r.json())
        .then(d => {
          setBdwBooks((d.books ?? []).map((b: Record<string, unknown>) => ({
            id: b.id as string,
            title: b.title as string,
            author: (b.authorDisplayName ?? b.ownerUsername) as string,
            ownerUsername: b.ownerUsername as string,
            buyLinks: (b.buyLinks ?? []) as string[],
          })));
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [bdwBookQuery]);

  // Analytics laden
  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch("/api/analytics/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: analyticsDays }),
      });
      if (res.ok) {
        const json = await res.json();
        setAnalyticsData(json);
      }
    } finally {
      setAnalyticsLoading(false);
    }
  }, [analyticsDays]);

  useEffect(() => {
    if ((mainTab !== "analytics" && mainTab !== "overview") || analyticsLoaded) return;
    if (!account || (account.role !== "ADMIN" && account.role !== "SUPERADMIN")) return;
    loadAnalytics();
    setAnalyticsLoaded(true);
  }, [mainTab, account, loadAnalytics, analyticsLoaded]);

  useEffect(() => {
    if ((mainTab !== "buchzirkel" && mainTab !== "overview") || buchzirkelLoaded) return;
    setBuchzirkelLoaded(true);
    setBuchzirkelLoading(true);
    fetch("/api/admin/buchzirkel")
      .then((r) => r.json())
      .then((d) => setBuchzirkelList(d.docs ?? []))
      .catch(() => {})
      .finally(() => setBuchzirkelLoading(false));
  }, [mainTab, buchzirkelLoaded]);

  const loadCatalogSettings = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogMsg("");
    try {
      const res = await fetch("/api/admin/catalog-settings");
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setCatalogSettings(data.settings);
        if (data.stats) setCatalogStats(data.stats);
      } else {
        const err = await res.json();
        setCatalogMsg(err.message || "Fehler beim Laden.");
      }

      // Claims laden
      try {
        const cRes = await fetch("/api/authors/claim");
        if (cRes.ok) {
          const cData = await cRes.json();
          if (cData.claims) setAuthorClaims(cData.claims);
        }
      } catch {}
    } catch {
      setCatalogMsg("Netzwerkfehler beim Laden der Katalog-Einstellungen.");
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const handleProcessClaim = async (claimId: string, action: "approve" | "reject") => {
    try {
      const res = await fetch("/api/authors/claim", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Fehler");
      setCatalogMsg(data.message);
      void loadCatalogSettings();
    } catch (e) {
      setCatalogMsg(e instanceof Error ? e.message : "Fehler beim Bearbeiten.");
    }
  };

  const handleToggleCatalogSetting = async (key: "hideUnclaimedBooks" | "hideUnclaimedAuthors", value: boolean) => {
    setCatalogSaving(true);
    setCatalogMsg("");
    const newSettings = { ...catalogSettings, [key]: value };
    setCatalogSettings(newSettings);
    try {
      const res = await fetch("/api/admin/catalog-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSettings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Fehler beim Speichern");
      if (data.settings) setCatalogSettings(data.settings);
      if (data.stats) setCatalogStats(data.stats);
      setCatalogMsg("Einstellung erfolgreich aktualisiert!");
    } catch (e) {
      setCatalogMsg(e instanceof Error ? e.message : "Fehler beim Speichern");
    } finally {
      setCatalogSaving(false);
    }
  };

  useEffect(() => {
    if (mainTab !== "katalog" || catalogLoaded) return;
    setCatalogLoaded(true);
    void loadCatalogSettings();
  }, [mainTab, catalogLoaded, loadCatalogSettings]);

  async function saveBuchDerWoche() {
    setBdwLoading(true);
    setBdwMsg("");
    try {
      const res = await fetch("/api/buch-der-woche", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: bdwTitle, author: bdwAuthor, speaker: bdwSpeaker, youtubeUrl: bdwYoutube, buyUrl: bdwBuyUrl, active: bdwActive, bookId: bdwBookId, authorUsername: bdwAuthorUsername, speakerUsername: bdwSpeakerUsername }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error ?? "Fehler"); }
      setBdwMsg("Gespeichert!");
    } catch (err) {
      setBdwMsg(err instanceof Error ? err.message : "Fehler beim Speichern.");
    } finally {
      setBdwLoading(false);
    }
  }

  async function changeUserStatus(
    targetUsername: string,
    action: "activate" | "deactivate" | "delete"
  ) {
    if (!account) return;

    const labels: Record<string, string> = {
      activate: "aktivieren",
      deactivate: "deaktivieren",
      delete: "endgültig löschen",
    };

    if (!confirm(`Benutzer \u201e${targetUsername}\u201c wirklich ${labels[action]}?`)) {
      return;
    }

    setBusyUser(targetUsername);
    setMessage("");

    try {
      const res = await fetch("/api/admin/users/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requesterUsername: account.username,
          targetUsername,
          action,
        }),
      });

      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        throw new Error(data.message ?? "Aktion fehlgeschlagen.");
      }

      setMessage(data.message ?? "Erfolgreich.");

      if (action === "delete") {
        setUsers((prev) => prev.filter((u) => u.username !== targetUsername));
      } else {
        setUsers((prev) =>
          prev.map((u) =>
            u.username === targetUsername
              ? { ...u, status: action === "deactivate" ? "deactivated" : "active" }
              : u
          )
        );
      }
    } catch {
      setMessage("Aktion fehlgeschlagen.");
    } finally {
      setBusyUser(null);
    }
  }

  async function handleBanAndPurge(targetUsername: string) {
    if (
      !confirm(
        `ACHTUNG: Möchtest du „${targetUsername}“ wirklich als Spammer sperren und ALLE von ihm gesendeten Nachrichten aus allen Postfächern unwiderruflich löschen?`
      )
    ) {
      return;
    }
    setBusyUser(targetUsername);
    try {
      const res = await fetch("/api/admin/users/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername, action: "ban_and_purge" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Fehler beim Bereinigen.");
      setMessage(data.message);
      setUsers((prev) =>
        prev.map((u) =>
          u.username === targetUsername
            ? { ...u, status: "deactivated", spamFlagged: true, isSpamSuspect: false, spamWhitelisted: false }
            : u
        )
      );
    } catch (err) {
      setMessage((err as Error).message || "Fehler beim Bereinigen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── Vom Spam-Verdacht freisprechen ── */
  async function handleClearSpam(targetUsername: string) {
    if (
      !confirm(
        `Möchtest du „${targetUsername}“ vom Spamverdacht freisprechen? Alle Meldungen werden beigelegt, der Verdacht wird aufgehoben und der Account wieder freigegeben.`
      )
    ) {
      return;
    }
    setBusyUser(targetUsername);
    try {
      const res = await fetch("/api/admin/users/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername, action: "clear_spam" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Fehler beim Freisprechen.");
      setMessage(data.message);
      setUsers((prev) =>
        prev.map((u) =>
          u.username === targetUsername
            ? {
                ...u,
                status: "active",
                spamFlagged: false,
                isSpamSuspect: false,
                spamReportCount: 0,
                spamWhitelisted: true,
              }
            : u
        )
      );
    } catch (err) {
      setMessage((err as Error).message || "Fehler beim Freisprechen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── Benutzername ändern ── */
  async function handleRename() {
    if (!renameTarget || !newUsername.trim()) return;
    setBusyUser(renameTarget);
    setMessage("");

    try {
      const res = await fetch("/api/admin/users/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldUsername: renameTarget, newUsername: newUsername.trim() }),
      });

      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Umbenennung fehlgeschlagen.");

      setMessage(data.message ?? "Erfolgreich.");
      setUsers((prev) =>
        prev.map((u) =>
          u.username === renameTarget ? { ...u, username: newUsername.trim() } : u,
        ),
      );
      setRenameTarget(null);
      setNewUsername("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Umbenennung fehlgeschlagen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── Passwort zurücksetzen ── */
  async function handleResetPassword() {
    if (!pwResetTarget || !newPassword.trim()) return;
    setBusyUser(pwResetTarget);
    setMessage("");

    try {
      const res = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername: pwResetTarget, newPassword: newPassword.trim() }),
      });

      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Passwort-Reset fehlgeschlagen.");

      setMessage(data.message ?? "Erfolgreich.");
      setPwResetTarget(null);
      setNewPassword("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Passwort-Reset fehlgeschlagen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── E-Mail ändern ── */
  async function handleChangeEmail() {
    if (!emailChangeTarget || !newEmail.trim()) return;
    setBusyUser(emailChangeTarget);
    setMessage("");

    try {
      const res = await fetch("/api/admin/users/change-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername: emailChangeTarget, newEmail: newEmail.trim() }),
      });

      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "E-Mail-Änderung fehlgeschlagen.");

      setMessage(data.message ?? "Erfolgreich.");
      setUsers((prev) =>
        prev.map((u) =>
          u.username === emailChangeTarget ? { ...u, email: newEmail.trim().toLowerCase() } : u,
        ),
      );
      setEmailChangeTarget(null);
      setNewEmail("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "E-Mail-Änderung fehlgeschlagen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── Admin-Rolle umschalten (ADMIN oder SUPERADMIN) ── */
  async function handleToggleRole(targetUsername: string, currentRole: string) {
    if (!account || (account.role !== "SUPERADMIN" && account.role !== "ADMIN")) return;
    const newRole = currentRole === "ADMIN" ? "USER" : "ADMIN";
    const label = newRole === "ADMIN" ? "zum Admin machen" : "Admin-Rechte entziehen";
    if (!confirm(`„${targetUsername}" wirklich ${label}?`)) return;

    setBusyUser(targetUsername);
    setMessage("");

    try {
      const res = await fetch("/api/admin/users/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername, newRole }),
      });

      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Rollenzuweisung fehlgeschlagen.");

      setMessage(data.message ?? "Erfolgreich.");
      setUsers((prev) =>
        prev.map((u) =>
          u.username === targetUsername ? { ...u, role: newRole } : u,
        ),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Rollenzuweisung fehlgeschlagen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── Schreibwerkstatt-Kurserstellung freischalten / entziehen ── */
  async function handleToggleSchreibwerkstattCreator(targetUsername: string, currentEnabled: boolean) {
    if (!account || (account.role !== "SUPERADMIN" && account.role !== "ADMIN")) return;
    const enabled = !currentEnabled;
    const label = enabled ? "für die Kurserstellung freischalten" : "die Kurserstellung entziehen";
    if (!confirm(`„${targetUsername}“ wirklich ${label}?`)) return;

    setBusyUser(targetUsername);
    setMessage("");

    try {
      const res = await fetch("/api/admin/users/schreibwerkstatt-creator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername, enabled }),
      });

      const data = (await res.json()) as { message?: string; schreibwerkstattCreator?: boolean };
      if (!res.ok) throw new Error(data.message ?? "Freischaltung fehlgeschlagen.");

      setMessage(data.message ?? "Erfolgreich.");
      setUsers((prev) =>
        prev.map((u) =>
          u.username === targetUsername
            ? { ...u, schreibwerkstattCreator: data.schreibwerkstattCreator ?? enabled }
            : u,
        ),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Freischaltung fehlgeschlagen.");
    } finally {
      setBusyUser(null);
    }
  }

  /* ── Als Benutzer einloggen ── */
  async function handleImpersonate(targetUsername: string) {
    if (!account || (account.role !== "SUPERADMIN" && account.role !== "ADMIN")) return;
    if (!confirm(`Als „${targetUsername}" einloggen? Du kannst danach über den Banner oben zurückkehren.`)) return;
    setBusyUser(targetUsername);
    try {
      const res = await fetch("/api/admin/users/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername }),
      });
      const data = (await res.json()) as { message?: string; user?: { username: string; email: string; role: string } };
      if (!res.ok) throw new Error(data.message ?? "Imitation fehlgeschlagen.");
      if (data.user) {
        const { setStoredAccount } = await import("@/lib/client-account");
        setStoredAccount(data.user as import("@/lib/client-account").LoggedInAccount);
      }
      window.location.href = "/profil";
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Imitation fehlgeschlagen.");
      setBusyUser(null);
    }
  }

  if (!account) {
    return (
      <main className="centered-main">
        <section className="card">
          <h1>Admin</h1>
          <p>Bitte zuerst anmelden.</p>
          <Link href="/auth" className="btn">
            Zur Anmeldung
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="centered-main font-sans">
      <section className="card font-sans">
        <AdminNav
          currentTab={mainTab}
          onSelectTab={handleSelectTab}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          account={account}
        />

        {/* ══ Tab: Übersicht / Dashboard ══ */}
        {mainTab === "overview" && (
          <AdminOverviewDashboard
            onSelectTab={handleSelectTab}
            onSelectCategory={setActiveCategory}
            account={account}
            stats={{
              totalUsers: users.length,
              authorsCount: users.filter((u) => u.role === "AUTOR").length,
              totalBuchzirkel: buchzirkelList.length,
              nextDraw: bdwCycleInfo?.formattedNextDraw,
              bdwTitle: bdwTitle,
              todayViews: analyticsData?.todayViews,
              spamCount: users.filter((u) => u.spamFlagged || u.isSpamSuspect).length,
            }}
          />
        )}

        {/* ══ Tab: Buch der Woche ══ */}
        {mainTab === "bdw" && (
          <div className="grid gap-4">
            {/* Status-Banner Automatische Auslosung */}
            <div className="card-tip p-3.5 flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="font-bold text-arena-blue text-sm m-0 flex items-center gap-2">
                  <span>Automatische Auslosung</span>
                  {bdwCycleInfo?.formattedNextDraw && (
                    <span className="font-normal text-xs text-amber-900 bg-amber-100/80 px-2 py-0.5 rounded-full border border-amber-300">
                      Nächste Ziehung: {bdwCycleInfo.formattedNextDraw}
                    </span>
                  )}
                </p>
                <p className="text-xs text-arena-muted m-0 mt-0.5">
                  Gewichtung basiert automatisch auf den gesammelten Lesezeichen der Autoren. Bereits ausgewählte Bücher erhalten eine verringerte Chance.
                </p>
              </div>

              <button
                type="button"
                onClick={() => triggerBdwDraw()}
                disabled={bdwDrawing || bdwSubmissions.length === 0}
                className="btn btn-primary btn-sm inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {bdwDrawing ? "Loste aus …" : `Jetzt Zufallsauslosung starten (${bdwSubmissions.length} Bewerbungen)`}
              </button>
            </div>

            {/* Bewerbungen-Liste */}
            {bdwSubmissions.length > 0 && (
              <div className="border border-arena-border-light rounded-xl p-3 bg-white">
                <h4 className="font-bold text-sm text-arena-blue m-0 mb-2">
                  Aktuelle Bewerbungen ({bdwSubmissions.length})
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-arena-muted uppercase text-[10px]">
                      <tr>
                        <th className="p-2">Titel & Autor</th>
                        <th className="p-2">Autor-Username</th>
                        <th className="p-2">Lesezeichen</th>
                        <th className="p-2">Gewinnpunkte</th>
                        <th className="p-2">Siege</th>
                        <th className="p-2">YouTube</th>
                        <th className="p-2 text-right">Aktion</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bdwSubmissions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-50">
                          <td className="p-2">
                            <strong className="text-arena-blue">{sub.title}</strong>
                            <div className="text-arena-muted">von {sub.author}{sub.speaker ? ` · Sprecher: ${sub.speaker}` : ''}</div>
                          </td>
                          <td className="p-2 font-mono text-[11px]">@{sub.username}</td>
                          <td className="p-2 font-bold text-arena-blue">{sub.bookmarks}</td>
                          <td className="p-2 font-bold text-emerald-700">{sub.weight}</td>
                          <td className="p-2">{(sub.authorTimesWon ?? sub.timesSelected) > 0 ? <span className="badge bg-amber-100 text-amber-800 border-amber-300 font-bold">{sub.authorTimesWon ?? sub.timesSelected}x (Autor)</span> : '0'}</td>
                          <td className="p-2">
                            <a href={sub.youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-arena-blue hover:underline">
                              Video ↗
                            </a>
                          </td>
                          <td className="p-2 text-right">
                            <button
                              type="button"
                              onClick={() => triggerBdwDraw(sub.id)}
                              disabled={bdwDrawing}
                              className="btn btn-secondary btn-sm text-[11px] py-1 px-2"
                              title="Direkt als Buch der Woche setzen"
                            >
                              Als Gewinner setzen
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 pt-3">
              <h4 className="font-bold text-sm text-arena-blue m-0 mb-2">Manuelle Einstellungen / Bearbeitung</h4>
            </div>

            <div className="grid gap-2">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Aktiv</span>
              <button
                type="button"
                role="switch"
                aria-checked={bdwActive}
                onClick={() => setBdwActive(!bdwActive)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${bdwActive ? "bg-arena-blue" : "bg-gray-300"}`}
              >
                <span className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${bdwActive ? "translate-x-5" : "translate-x-0"}`} />
              </button>
              <span className="text-xs text-arena-muted">{bdwActive ? "Wird angezeigt" : "Ausgeblendet"}</span>
            </div>

            {/* Buch-Suche */}
            <div className="block relative">
              <span className="text-sm font-semibold">Buch auswählen</span>
              <input
                className="input-base w-full mt-1"
                value={bdwBookQuery}
                onChange={e => { setBdwBookQuery(e.target.value); setBdwBookOpen(true); }}
                onFocus={() => setBdwBookOpen(true)}
                placeholder="Buchtitel suchen…"
              />
              {bdwBookOpen && bdwBookQuery.trim().length > 0 && (() => {
                const filtered = bdwBooks.slice(0, 10);
                return filtered.length > 0 ? (
                  <ul className="absolute z-50 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                    {filtered.map(b => (
                      <li key={b.id}>
                        <button
                          type="button"
                          className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm"
                          onClick={() => {
                            setBdwTitle(b.title);
                            setBdwAuthor(b.author);
                            setBdwBookId(b.id);
                            setBdwAuthorUsername(b.ownerUsername);
                            setBdwBookQuery("");
                            setBdwBookOpen(false);
                          }}
                        >
                          <strong>{b.title}</strong>{" "}
                          <span className="text-arena-muted">von {b.author}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null;
              })()}
            </div>

            <label className="block">
              <span className="text-sm font-semibold">Buchtitel</span>
              <input className="input-base w-full mt-1" value={bdwTitle} onChange={e => setBdwTitle(e.target.value)} placeholder="z.B. Der Alchimist" />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Autor</span>
              <input className="input-base w-full mt-1" value={bdwAuthor} onChange={e => setBdwAuthor(e.target.value)} placeholder="z.B. Paulo Coelho" />
            </label>

            {/* Sprecher-Suche */}
            <div className="block relative">
              <span className="text-sm font-semibold">Sprecher auswählen</span>
              <input
                className="input-base w-full mt-1"
                value={bdwSpeakerQuery}
                onChange={e => { setBdwSpeakerQuery(e.target.value); setBdwSpeakerOpen(true); }}
                onFocus={() => setBdwSpeakerOpen(true)}
                placeholder="Sprecher suchen…"
              />
              {bdwSpeakerOpen && bdwSpeakerQuery.trim().length > 0 && (() => {
                const q = bdwSpeakerQuery.toLowerCase();
                const filtered = bdwSpeakers.filter(s =>
                  s.displayName.toLowerCase().includes(q) || s.username.toLowerCase().includes(q)
                ).slice(0, 10);
                return filtered.length > 0 ? (
                  <ul className="absolute z-50 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                    {filtered.map(s => (
                      <li key={s.username}>
                        <button
                          type="button"
                          className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm"
                          onClick={() => {
                            setBdwSpeaker(s.displayName);
                            setBdwSpeakerUsername(s.username);
                            setBdwSpeakerQuery("");
                            setBdwSpeakerOpen(false);
                          }}
                        >
                          <strong>{s.displayName}</strong>{" "}
                          <span className="text-arena-muted">@{s.username}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null;
              })()}
            </div>

            <label className="block">
              <span className="text-sm font-semibold">Sprecher</span>
              <input className="input-base w-full mt-1" value={bdwSpeaker} onChange={e => setBdwSpeaker(e.target.value)} placeholder="z.B. Max Mustermann" />
            </label>

            <label className="block">
              <span className="text-sm font-semibold">YouTube-Link</span>
              <input className="input-base w-full mt-1" value={bdwYoutube} onChange={e => setBdwYoutube(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Kauf-Link</span>
              <input className="input-base w-full mt-1" value={bdwBuyUrl} onChange={e => setBdwBuyUrl(e.target.value)} placeholder="https://..." />
            </label>
            <div className="flex items-center gap-3 mt-1">
              <button className="btn btn-primary btn-sm" disabled={bdwLoading || !bdwTitle.trim() || !bdwAuthor.trim()} onClick={() => void saveBuchDerWoche()}>
                {bdwLoading ? "Speichern …" : "Speichern"}
              </button>
              {bdwMsg && <span className="text-sm">{bdwMsg}</span>}
            </div>
          </div>
        </div>
        )}

        {/* ══ Tab: Analytics ══ */}
        {mainTab === "analytics" && (
          <div className="grid gap-3 font-sans">
            {/* Zeitraum-Auswahl */}
            <div className="segmented-control font-sans max-w-sm mb-2">
              {[7, 14, 30, 90].map((d) => (
                <button
                  key={d}
                  className={`segmented-control-btn font-sans ${d === analyticsDays ? "active" : ""}`}
                  onClick={() => setAnalyticsDays(d)}
                >
                  {d} Tage
                </button>
              ))}
            </div>

            {analyticsLoading ? (
              <p className="font-sans text-sm text-arena-muted">Lade Daten…</p>
            ) : analyticsData ? (
              <>
                {/* Übersichtskarten */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 font-sans mb-2">
                  {[
                    { value: analyticsData.todayViews, label: "Aufrufe heute" },
                    { value: analyticsData.todayUniqueVisitors, label: "Nutzer heute" },
                    { value: analyticsData.todayLoggedInUsers, label: "Eingeloggt" },
                    { value: analyticsData.todayAnonymousUsers, label: "Anonym" },
                    { value: analyticsData.totalViews, label: `Gesamt (${analyticsData.days}d)` },
                    { value: analyticsData.visitorsPerDay.length, label: "Aktive Tage" },
                  ].map((card) => (
                    <div key={card.label} className="p-4 rounded-xl border border-arena-border-light text-center bg-white shadow-sm font-sans transition-all hover:shadow-md">
                      <div className="font-sans text-2xl font-bold text-arena-blue">{card.value}</div>
                      <div className="font-sans text-xs text-arena-muted font-bold mt-1">{card.label}</div>
                    </div>
                  ))}
                </div>

                {/* Sub-Tabs */}
                <div className="segmented-control font-sans w-full max-w-md mb-2">
                  {([
                    { key: "chart" as const, label: "Verlauf" },
                    { key: "pages" as const, label: "Top-Seiten" },
                    { key: "referrer" as const, label: "Herkunft" },
                  ]).map((t) => (
                    <button
                      key={t.key}
                      className={`segmented-control-btn font-sans ${analyticsTab === t.key ? "active" : ""}`}
                      onClick={() => setAnalyticsTab(t.key)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Sub-Tab: Verlauf */}
                {analyticsTab === "chart" && (() => {
                  const maxCount = analyticsData.visitorsPerDay.reduce((max, d) => Math.max(max, d.count), 0);
                  return (
                    <div className="font-sans">
                      <div className="flex gap-4 text-xs text-arena-muted flex-wrap font-sans font-bold mb-3">
                        <span>Aufrufe · <span className="text-arena-blue">Eingeloggt</span> / <span className="opacity-70">Anonym</span></span>
                      </div>
                      <div className="grid gap-2 max-h-[400px] overflow-y-auto pr-1 font-sans">
                        {analyticsData.visitorsPerDay.map((d) => (
                          <div key={d.date} className="grid grid-cols-[85px_1fr_auto] items-center gap-4 text-sm font-sans py-1.5 border-b border-arena-border-light">
                            <span className="text-arena-muted font-medium">{formatDateShort(d.date)}</span>
                            <div className="bg-arena-border-light rounded-full h-2.5 overflow-hidden w-full font-sans">
                              <div
                                style={{ width: maxCount ? `${(d.count / maxCount) * 100}%` : "0%" }}
                                className="bg-arena-yellow h-full rounded-full transition-all duration-300"
                              />
                            </div>
                            <span className="font-bold text-right white-space-nowrap text-xs font-sans">
                              {d.count} · <span className="text-arena-blue">{d.loggedIn}</span>/<span className="opacity-60">{d.anonymous}</span>
                            </span>
                          </div>
                        ))}
                        {analyticsData.visitorsPerDay.length === 0 && (
                          <p className="font-sans text-sm text-arena-muted">Keine Daten im gewählten Zeitraum.</p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Sub-Tab: Top-Seiten */}
                {analyticsTab === "pages" && (
                  <div className="overflow-x-auto border border-arena-border-light rounded-lg font-sans">
                    <table className="w-full text-left border-collapse font-sans text-sm">
                      <thead>
                        <tr className="border-b border-arena-border-light bg-arena-bg font-bold text-arena-blue font-sans">
                          <th className="py-2.5 px-4 font-sans">Seite</th>
                          <th className="py-2.5 px-4 text-right font-sans">Aufrufe</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analyticsData.topPages.map((p) => (
                          <tr key={p.page} className="border-b border-arena-border-light hover:bg-arena-bg-light transition-colors font-sans">
                            <td className="py-2.5 px-4 font-mono text-xs text-arena-blue break-all">{p.page}</td>
                            <td className="py-2.5 px-4 text-right font-bold font-sans">{p.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Sub-Tab: Referrer */}
                {analyticsTab === "referrer" && (
                  <>
                    {analyticsData.topReferrers.length === 0 ? (
                      <p className="font-sans text-sm text-arena-muted">Keine externen Referrer im gewählten Zeitraum.</p>
                    ) : (
                      <div className="overflow-x-auto border border-arena-border-light rounded-lg font-sans">
                        <table className="w-full text-left border-collapse font-sans text-sm">
                          <thead>
                            <tr className="border-b border-arena-border-light bg-arena-bg font-bold text-arena-blue font-sans">
                              <th className="py-2.5 px-4 font-sans">Quelle</th>
                              <th className="py-2.5 px-4 text-right font-sans">Aufrufe</th>
                            </tr>
                          </thead>
                          <tbody>
                            {analyticsData.topReferrers.map((r) => (
                              <tr key={r.referrer} className="border-b border-arena-border-light hover:bg-arena-bg-light transition-colors font-sans">
                                <td className="py-2.5 px-4 font-medium text-arena-text break-all font-sans">{tryExtractHost(r.referrer)}</td>
                                <td className="py-2.5 px-4 text-right font-bold font-sans">{r.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </>
            ) : (
              <p className="font-sans text-sm text-arena-danger">Daten konnten nicht geladen werden.</p>
            )}
          </div>
        )}

        {/* ══ Tab: Buchzirkel ══ */}
        {mainTab === "buchzirkel" && (() => {
          const statusOptions = ["alle", "entwurf", "bewerbung", "aktiv", "abgeschlossen", "archiviert"];
          const statusLabels: Record<string, string> = {
            alle: "Alle", entwurf: "Entwurf", bewerbung: "Bewerbung",
            aktiv: "Aktiv", abgeschlossen: "Abgeschlossen", archiviert: "Archiviert"
          };
          const statusColors: Record<string, string> = {
            entwurf: "#888", bewerbung: "#2563eb", aktiv: "#16a34a",
            abgeschlossen: "#d97706", archiviert: "#9ca3af"
          };
          const searchLower = buchzirkelFilter.toLowerCase();
          const filtered = buchzirkelList.filter((z) => {
            const matchStatus = buchzirkelStatusFilter === "alle" || z.status === buchzirkelStatusFilter;
            const matchSearch = !searchLower || z.titel.toLowerCase().includes(searchLower) || z.veranstalterUsername.toLowerCase().includes(searchLower);
            return matchStatus && matchSearch;
          });
          return (
            <div className="grid gap-3">
              {buchzirkelLoading ? (
                <p style={{ color: "var(--color-arena-muted)" }}>Lade Buchzirkel…</p>
              ) : (
                <>
                  {/* Filter-Zeile */}
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      className="input-base"
                      style={{ minWidth: 180, maxWidth: 300 }}
                      placeholder="Titel oder Veranstalter…"
                      value={buchzirkelFilter}
                      onChange={(e) => setBuchzirkelFilter(e.target.value)}
                    />
                    {statusOptions.map((s) => (
                      <button
                        key={s}
                        className={`btn btn-sm${buchzirkelStatusFilter === s ? " btn-primary" : ""}`}
                        onClick={() => setBuchzirkelStatusFilter(s)}
                      >
                        {statusLabels[s]}
                      </button>
                    ))}
                    <span className="text-xs text-arena-muted">{filtered.length} / {buchzirkelList.length}</span>
                    <button className="btn btn-sm" onClick={() => { setBuchzirkelLoaded(false); setBuchzirkelList([]); }}>↺ Neu laden</button>
                    <button
                      className={`btn btn-sm${buchzirkelSocialView ? " btn-primary" : ""}`}
                      onClick={() => setBuchzirkelSocialView((v) => !v)}
                      title="Zeigt die 12 neuesten Buchzirkel als Social-Media-Kachelraster"
                    >
                      Social Media
                    </button>
                  </div>

                  {/* Social-Media-Ansicht: 2-spaltiges Kachelraster */}
                  {buchzirkelSocialView && (() => {
                    const newest12 = [...buchzirkelList].filter((z) => z.status === "bewerbung").slice(0, 12);
                    return (
                      <div style={{ marginTop: "0.5rem" }}>
                        <p style={{ fontSize: "0.8rem", color: "var(--color-arena-muted)", marginBottom: "0.75rem" }}>
                          Die 12 neuesten Buchzirkel mit offener Bewerbungsphase:
                        </p>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "1rem" }}>
                          {newest12.map((z) => {
                            const imgUrl = z.coverImageUrl || z.mediaImageUrl;
                            const genres = [...new Set([z.genre, ...(z.genreFilter ?? [])].filter(Boolean))].slice(0, 4);
                            return (
                              <a
                                key={z._id}
                                href={`/buchzirkel/${z._id}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start", border: "1px solid var(--color-arena-border)", borderRadius: 10, padding: "0.75rem", textDecoration: "none", color: "inherit" }}
                              >
                                {imgUrl ? (
                                  <NextImage width={64} height={96} unoptimized
                                    src={imgUrl}
                                    alt={z.titel}
                                    style={{ width: 64, height: 96, objectFit: "cover", borderRadius: 6, flexShrink: 0, border: "1px solid var(--color-arena-border-light)" }}
                                  />
                                ) : (
                                  <div style={{ width: 64, height: 96, borderRadius: 6, flexShrink: 0, background: "#e5e7eb", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.5rem" }}><BookOpenIcon className="inline-block h-5 w-5 shrink-0" aria-hidden="true" /></div>
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.3, marginBottom: "0.25rem" }}>
                                    {z.titel} <span style={{ fontWeight: 400, color: "var(--color-arena-muted)", fontSize: "0.82rem" }}>von {z.veranstalterName}</span>
                                  </div>
                                  {genres.length > 0 && (
                                    <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", marginTop: "0.3rem" }}>
                                      {genres.map((g) => (
                                        <span key={g} style={{ fontSize: "0.68rem", background: "#f3f4f6", color: "#374151", borderRadius: 999, padding: "1px 7px", border: "1px solid #e5e7eb" }}>{g}</span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </a>
                            );
                          })}
                        </div>

                        {/* Caption */}
                        {newest12.length > 0 && (() => {
                          const captionLines = [
                            "Gemeinsam lesen macht mehr Spaß! 📚",
                            "Wir suchen liebe Menschen für eine neue Leserunde im Buchzirkel der BuchArena.",
                            "Wenn du Lust hast auf gemeinsames Lesen, Austauschen, Lieblingsstellen und vielleicht ein bisschen emotionales Leiden zusammen 🥹, dann bist du herzlich willkommen!",
                            "",
                            "Das sind die 12 aktuellsten Bücher unseres Buchzirkels:",
                            "",
                            ...newest12.map((z) => {
                              const insta = z.veranstalterInstagram ? ` (@${cleanInstaHandle(z.veranstalterInstagram)})` : "";
                              const genres = [...new Set([z.genre, ...(z.genreFilter ?? [])].filter(Boolean))].slice(0, 4);
                              const genreStr = genres.length > 0 ? ` | ${genres.join(", ")}` : "";
                              return `📖 ${z.titel} von ${z.veranstalterName}${insta}${genreStr}`;
                            }),
                          ].join("\n");
                          return (
                            <div style={{ marginTop: "1.25rem" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
                                <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>Caption</span>
                                <button
                                  className="btn btn-sm"
                                  onClick={() => void navigator.clipboard.writeText(captionLines)}
                                  style={{ fontSize: "0.75rem" }}
                                >
                                  Kopieren
                                </button>
                              </div>
                              <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "0.82rem", lineHeight: 1.6, background: "#f9fafb", border: "1px solid var(--color-arena-border)", borderRadius: 8, padding: "0.9rem 1rem", margin: 0, color: "var(--color-arena-text)" }}>
                                {captionLines}
                              </pre>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  {/* Tabelle Desktop */}
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <table className="hidden sm:table w-full border-collapse" style={{ fontSize: "0.82rem", minWidth: 900 }}>
                      <thead>
                        <tr style={{ borderBottom: "2px solid var(--color-arena-border)" }}>
                          {[
                            "Titel", "Typ", "Status", "Veranstalter", "Insta", "Genre",
                            "Bewerbung bis", "Bew.", "Angenom.", "Abgel.", "Teiln.", "Max.", "Abschn.", "Erstellt"
                          ].map((h) => (
                            <th key={h} style={{ padding: "0.4rem 0.5rem", textAlign: "left", whiteSpace: "nowrap", background: "var(--color-arena-bg)", color: "var(--color-arena-muted)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.03em" }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.length === 0 ? (
                          <tr><td colSpan={14} style={{ padding: "1rem", color: "var(--color-arena-muted)" }}>Keine Buchzirkel gefunden.</td></tr>
                        ) : filtered.map((z) => (
                          <tr key={z._id} style={{ borderBottom: "1px solid var(--color-arena-border-light)" }} className="hover:bg-[#f5f5f5]">
                            <td style={{ padding: "0.4rem 0.5rem", fontWeight: 500, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              <a href={`/buchzirkel/${z._id}`} target="_blank" rel="noreferrer" className="hover:underline">{z.titel}</a>
                            </td>
                            <td style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap" }}>
                              <span style={{ background: z.typ === "betaleser" ? "#dbeafe" : "#dcfce7", color: z.typ === "betaleser" ? "#1e40af" : "#15803d", borderRadius: 999, padding: "1px 8px", fontSize: "0.75rem", fontWeight: 600 }}>{z.typ}</span>
                            </td>
                            <td style={{ padding: "0.3rem 0.5rem", whiteSpace: "nowrap" }}>
                              <select
                                value={z.status}
                                disabled={buchzirkelBusy === z._id}
                                onChange={(e) => void changeBuchzirkelStatus(z._id, e.target.value)}
                                style={{ fontSize: "0.78rem", padding: "2px 6px", borderRadius: 6, border: `1px solid ${statusColors[z.status] ?? "#ccc"}`, color: statusColors[z.status] ?? "#555", background: (statusColors[z.status] ?? "#888") + "18", fontWeight: 600, cursor: buchzirkelBusy === z._id ? "wait" : "pointer" }}
                              >
                                {["entwurf","bewerbung","aktiv","abgeschlossen","archiviert"].map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </td>
                            <td style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap" }}>
                              <a href={`/profil?user=${encodeURIComponent(z.veranstalterUsername)}`} target="_blank" rel="noreferrer" className="hover:underline text-arena-muted">@{z.veranstalterUsername}</a>
                            </td>
                            <td style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap" }}>
                              {z.veranstalterInstagram ? (
                                <button
                                  title={`@${cleanInstaHandle(z.veranstalterInstagram)} kopieren`}
                                  onClick={() => void navigator.clipboard.writeText(cleanInstaHandle(z.veranstalterInstagram))}
                                  style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.78rem", color: "#9333ea", background: "#f3e8ff", border: "none", borderRadius: 6, padding: "2px 8px", cursor: "pointer", fontWeight: 600 }}
                                >
                                  @{cleanInstaHandle(z.veranstalterInstagram)}
                                </button>
                              ) : (
                                <span style={{ color: "var(--color-arena-muted)", fontSize: "0.75rem" }}>–</span>
                              )}
                            </td>
                            <td style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap", color: "var(--color-arena-muted)" }}>{z.genre}</td>
                            <td style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap", color: new Date(z.bewerbungBis) < new Date() && z.status === "bewerbung" ? "#dc2626" : undefined }}>
                              {formatDate(z.bewerbungBis)}
                            </td>
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "center", fontWeight: 600 }}>{z.bewerbungen.gesamt}</td>
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "center", color: "#16a34a", fontWeight: 600 }}>{z.bewerbungen.angenommen}</td>
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "center", color: "#dc2626" }}>{z.bewerbungen.abgelehnt}</td>
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "center", fontWeight: 600 }}>{z.teilnehmerAnzahl}</td>
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "center", color: "var(--color-arena-muted)" }}>{z.maxTeilnehmer}</td>
                            <td style={{ padding: "0.4rem 0.5rem", textAlign: "center", color: "var(--color-arena-muted)" }}>{z.leseabschnitteAnzahl}</td>
                            <td style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap", color: "var(--color-arena-muted)", fontSize: "0.75rem" }}>{formatDate(z.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Mobile Cards */}
                    <div className="sm:hidden grid gap-2">
                      {filtered.map((z) => (
                        <div key={z._id} style={{ border: "1px solid var(--color-arena-border)", borderRadius: 8, padding: "0.75rem" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 4 }}>
                            <a href={`/buchzirkel/${z._id}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600, fontSize: "0.9rem" }}>{z.titel}</a>
                            <select
                              value={z.status}
                              disabled={buchzirkelBusy === z._id}
                              onChange={(e) => void changeBuchzirkelStatus(z._id, e.target.value)}
                              style={{ fontSize: "0.72rem", padding: "2px 6px", borderRadius: 6, border: `1px solid ${statusColors[z.status] ?? "#ccc"}`, color: statusColors[z.status] ?? "#555", background: (statusColors[z.status] ?? "#888") + "18", fontWeight: 600, cursor: buchzirkelBusy === z._id ? "wait" : "pointer" }}
                            >
                              {["entwurf","bewerbung","aktiv","abgeschlossen","archiviert"].map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                          </div>
                          <div style={{ fontSize: "0.78rem", color: "var(--color-arena-muted)", marginBottom: 4 }}>@{z.veranstalterUsername} · {z.typ} · {z.genre}</div>
                          {z.veranstalterInstagram && (
                            <div style={{ marginBottom: 6 }}>
                              <button
                                title={`@${cleanInstaHandle(z.veranstalterInstagram)} kopieren`}
                                onClick={() => void navigator.clipboard.writeText(cleanInstaHandle(z.veranstalterInstagram))}
                                style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.75rem", color: "#9333ea", background: "#f3e8ff", border: "none", borderRadius: 6, padding: "2px 8px", cursor: "pointer", fontWeight: 600 }}
                              >
                                Insta: @{cleanInstaHandle(z.veranstalterInstagram)}
                              </button>
                            </div>
                          )}
                          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", fontSize: "0.78rem" }}>
                            <span>bis {formatDate(z.bewerbungBis)}</span>
                            <span><EnvelopeIcon className="inline-block h-5 w-5 shrink-0" aria-hidden="true" /> {z.bewerbungen.gesamt} Bew. ({z.bewerbungen.angenommen} ✓ / {z.bewerbungen.abgelehnt} ✗)</span>
                            <span>{z.teilnehmerAnzahl} / {z.maxTeilnehmer} Teilnehmer</span>
                            <span>{z.leseabschnitteAnzahl} Abschn.</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* ══ Tab: User-Übersicht ══ */}
        {mainTab === "users" && (
          <>
        {isLoading ? (
          <p>Lade Benutzer ...</p>
        ) : (account.role !== "SUPERADMIN" && account.role !== "ADMIN") ? (
          <p className="text-red-700">Nur Admins dürfen diese Seite sehen.</p>
        ) : (() => {
          const searchLower = userSearch.toLowerCase();
          let filteredUsers = searchLower
            ? users.filter((u) => u.username.toLowerCase().includes(searchLower) || u.email.toLowerCase().includes(searchLower) || (u.profileName ?? "").toLowerCase().includes(searchLower))
            : users;
          if (spamFilterOnly) {
            filteredUsers = filteredUsers.filter((u) => u.isSpamSuspect);
          }
          const totalPages = Math.max(1, Math.ceil(filteredUsers.length / usersPerPage));
          const clampedPage = Math.min(userPage, totalPages);
          const pagedUsers = filteredUsers.slice((clampedPage - 1) * usersPerPage, clampedPage * usersPerPage);
          const spamSuspectCount = users.filter((u) => u.isSpamSuspect).length;

          return (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            {/* Suchfeld & Spam-Filter */}
            <div className="mb-3 flex gap-2 items-center flex-wrap">
              <input
                type="text"
                className="input-base flex-1"
                placeholder="Benutzer suchen (Name oder E-Mail) …"
                value={userSearch}
                onChange={(e) => { setUserSearch(e.target.value); setUserPage(1); }}
                style={{ minWidth: 200, maxWidth: 400 }}
              />
              <button
                type="button"
                onClick={() => { setSpamFilterOnly(!spamFilterOnly); setUserPage(1); }}
                className={`btn btn-sm ${spamFilterOnly ? "btn-danger font-bold" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
                title="Nur verdächtige Konten filtern"
              >
                Spam-Verdacht ({spamSuspectCount})
              </button>
              <span className="text-xs text-arena-muted">{filteredUsers.length} von {users.length} Benutzern</span>
            </div>

            {/* Desktop-Tabelle */}
            <table className="hidden sm:table w-full border-collapse text-[0.85rem]" style={{ minWidth: "900px" }}>
              <thead>
                <tr>
                  <th className="bg-arena-bg text-left p-2 border-b border-arena-border font-semibold text-[0.8rem] uppercase tracking-wider text-arena-muted whitespace-nowrap">Name / E-Mail</th>
                  <th className="bg-arena-bg text-left p-2 border-b border-arena-border font-semibold text-[0.8rem] uppercase tracking-wider text-arena-muted whitespace-nowrap">Status</th>
                  <th className="bg-arena-bg text-left p-2 border-b border-arena-border font-semibold text-[0.8rem] uppercase tracking-wider text-arena-muted whitespace-nowrap">Registriert</th>
                  <th className="bg-arena-bg text-left p-2 border-b border-arena-border font-semibold text-[0.8rem] uppercase tracking-wider text-arena-muted whitespace-nowrap">Zuletzt online</th>
                  <th className="bg-arena-bg text-left p-2 border-b border-arena-border font-semibold text-[0.8rem] uppercase tracking-wider text-arena-muted whitespace-nowrap">Profile / Bücher</th>
                  <th className="bg-arena-bg text-left p-2 border-b border-arena-border font-semibold text-[0.8rem] uppercase tracking-wider text-arena-muted whitespace-nowrap">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {pagedUsers.map((user) => {
                  const isDeactivated = user.status === "deactivated";
                  const isSuperAdmin = user.role === "SUPERADMIN";
                  const isAdmin = user.role === "ADMIN";
                  const isBusy = busyUser === user.username;

                  return (
                    <tr key={user.username} className={`hover:bg-[#f5f5f5] ${isDeactivated ? "opacity-50" : ""}`}>
                      <td className="p-2 border-b border-arena-border-light">
                        <div className="font-medium flex items-center gap-1.5 flex-wrap">
                          <span>{user.username}</span>
                          {user.spamFlagged && (
                            <span className="text-[10px] bg-red-600 text-white font-bold px-1.5 py-0.5 rounded">GESPERRT</span>
                          )}
                          {user.spamWhitelisted && !user.isSpamSuspect && (
                            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded border border-emerald-200" title="Account wurde geprüft und freigesprochen">
                              ✓ Freigesprochen
                            </span>
                          )}
                        </div>
                        {user.profileName && <div className="text-xs text-arena-muted">{user.profileName}</div>}
                        <div className="text-xs text-arena-muted break-all">{user.email}</div>
                        {user.isSpamSuspect && (
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-700 border border-red-200">
                              Spam-Verdacht {user.spamReportCount ? `(${user.spamReportCount}x gemeldet)` : user.distinctRecipients ? `(${user.distinctRecipients} Kontakte)` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleClearSpam(user.username)}
                              disabled={isBusy}
                              className="text-[10px] font-bold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 rounded transition-colors cursor-pointer"
                              title="Account vom Spam-Verdacht freisprechen"
                            >
                              Freisprechen
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-2 border-b border-arena-border-light whitespace-nowrap">
                        {isSuperAdmin
                          ? "SuperAdmin"
                          : isAdmin
                          ? "Admin"
                          : isDeactivated
                          ? "Deaktiviert"
                          : "Aktiv"}
                      </td>
                      <td className="p-2 border-b border-arena-border-light whitespace-nowrap text-xs text-arena-muted">
                        {formatDate(user.createdAt)}
                      </td>
                      <td className="p-2 border-b border-arena-border-light whitespace-nowrap text-xs text-arena-muted">
                        {formatDateTime(user.lastOnline)}
                      </td>
                      <td className="p-2 border-b border-arena-border-light">
                        <div className="flex gap-1.5 flex-wrap items-center">
                          <Link
                            href={`/profil?user=${encodeURIComponent(user.username)}`}
                            className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                              user.hasProfile
                                ? "bg-green-100 text-green-800 hover:bg-green-200"
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                            title={user.hasProfile ? "Autorenprofil ausgefüllt" : "Autorenprofil leer"}
                          >
                            Autor {user.hasProfile ? "✓" : "✗"}
                          </Link>
                          <Link
                            href={`/profil?user=${encodeURIComponent(user.username)}&tab=sprecher`}
                            className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                              user.hasSpeakerProfile
                                ? "bg-green-100 text-green-800 hover:bg-green-200"
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                            title={user.hasSpeakerProfile ? "Sprecherprofil ausgefüllt" : "Sprecherprofil leer"}
                          >
                            Sprecher {user.hasSpeakerProfile ? "✓" : "✗"}
                          </Link>
                          <Link
                            href={`/profil?user=${encodeURIComponent(user.username)}&tab=blogger`}
                            className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                              user.hasBloggerProfile
                                ? "bg-green-100 text-green-800 hover:bg-green-200"
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                            title={user.hasBloggerProfile ? "Bloggerprofil ausgefüllt" : "Bloggerprofil leer"}
                          >
                            Blogger {user.hasBloggerProfile ? "✓" : "✗"}
                          </Link>
                          <Link
                            href={`/profil?user=${encodeURIComponent(user.username)}&tab=testleser`}
                            className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                              user.hasTestleserProfile
                                ? "bg-green-100 text-green-800 hover:bg-green-200"
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                            title={user.hasTestleserProfile ? "Testleserprofil ausgefüllt" : "Testleserprofil leer"}
                          >
                            Testleser {user.hasTestleserProfile ? "✓" : "✗"}
                          </Link>
                          <Link
                            href={`/profil?user=${encodeURIComponent(user.username)}&tab=lektoren`}
                            className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                              user.hasLektorenProfile
                                ? "bg-green-100 text-green-800 hover:bg-green-200"
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                            title={user.hasLektorenProfile ? "Lektorenprofil ausgefüllt" : "Lektorenprofil leer"}
                          >
                            Lektor {user.hasLektorenProfile ? "✓" : "✗"}
                          </Link>
                          <Link
                            href={`/profil?user=${encodeURIComponent(user.username)}&tab=buecher`}
                            className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                              (user.bookCount ?? 0) > 0
                                ? "bg-blue-100 text-blue-800 hover:bg-blue-200"
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                            title={`${user.bookCount ?? 0} Bücher`}
                          >
                            <BookOpenIcon className="inline-block h-5 w-5 shrink-0" aria-hidden="true" /> {user.bookCount ?? 0} Bücher
                          </Link>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              user.schreibwerkstattCreator || isAdmin || isSuperAdmin
                                ? "bg-amber-100 text-amber-900"
                                : "bg-gray-100 text-gray-500"
                            }`}
                            title={
                              user.schreibwerkstattCreator || isAdmin || isSuperAdmin
                                ? "Schreibwerkstatt-Kurserstellung freigeschaltet"
                                : "Schreibwerkstatt-Kurserstellung gesperrt"
                            }
                          >
                            Kurse {user.schreibwerkstattCreator || isAdmin || isSuperAdmin ? "✓" : "✗"}
                          </span>
                        </div>
                      </td>
                      <td className="p-2 border-b border-arena-border-light">
                        <div className="flex gap-1 flex-wrap">
                          {/* SuperAdmin: Als Benutzer einloggen */}
                          {!isSuperAdmin && account.role === "SUPERADMIN" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isBusy}
                              title={`Als ${user.username} einloggen`}
                              onClick={() => handleImpersonate(user.username)}
                            >
                              Als User
                            </button>
                          )}
                          {/* SuperAdmin: Rolle umschalten */}
                          {!isSuperAdmin && account.role === "SUPERADMIN" && (
                            <button
                              type="button"
                              className={`btn btn-sm ${isAdmin ? "btn-danger" : ""}`}
                              disabled={isBusy}
                              onClick={() => handleToggleRole(user.username, user.role)}
                            >
                              {isAdmin ? "Admin ✕" : "→ Admin"}
                            </button>
                          )}
                          {!isSuperAdmin && !isAdmin && (
                            <button
                              type="button"
                              className={`btn btn-sm ${user.schreibwerkstattCreator ? "btn-danger" : ""}`}
                              disabled={isBusy}
                              title={
                                user.schreibwerkstattCreator
                                  ? "Kurserstellung in der Schreibwerkstatt entziehen"
                                  : "Kurserstellung in der Schreibwerkstatt freischalten"
                              }
                              onClick={() =>
                                handleToggleSchreibwerkstattCreator(user.username, Boolean(user.schreibwerkstattCreator))
                              }
                            >
                              {user.schreibwerkstattCreator ? "Kurse ✕" : "Kurse freischalten"}
                            </button>
                          )}
                          {!isSuperAdmin && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => { setRenameTarget(user.username); setNewUsername(user.username); }}
                              >
                                Umbenennen
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => { setPwResetTarget(user.username); setNewPassword(""); }}
                              >
                                Passwort
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => { setEmailChangeTarget(user.username); setNewEmail(user.email); }}
                              >
                                E-Mail
                              </button>
                              {isDeactivated ? (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={isBusy}
                                  onClick={() => changeUserStatus(user.username, "activate")}
                                >
                                  Aktivieren
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-danger"
                                  disabled={isBusy}
                                  onClick={() => changeUserStatus(user.username, "deactivate")}
                                >
                                  Deaktivieren
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={isBusy}
                                onClick={() => changeUserStatus(user.username, "delete")}
                              >
                                Löschen
                              </button>
                              {(user.isSpamSuspect || user.spamFlagged || (user.spamReportCount && user.spamReportCount > 0)) && (
                                <button
                                  type="button"
                                  className="btn btn-sm !bg-emerald-600 !text-white hover:!bg-emerald-700 font-medium"
                                  disabled={isBusy}
                                  onClick={() => void handleClearSpam(user.username)}
                                  title="Account vom Spam-Verdacht freisprechen"
                                >
                                  Freisprechen
                                </button>
                              )}
                              {(user.isSpamSuspect || user.spamFlagged || (user.distinctRecipients && user.distinctRecipients > 0)) && (
                                <button
                                  type="button"
                                  className="btn btn-sm !bg-red-700 !text-white hover:!bg-red-800"
                                  disabled={isBusy}
                                  onClick={() => void handleBanAndPurge(user.username)}
                                  title="Spammer sperren & alle gesendeten Nachrichten sofort löschen"
                                >
                                  Spam-Purge
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile Card-Liste */}
            <div className="sm:hidden grid gap-2.5">
              {pagedUsers.map((user) => {
                const isDeactivated = user.status === "deactivated";
                const isSuperAdmin = user.role === "SUPERADMIN";
                const isAdmin = user.role === "ADMIN";
                const isBusy = busyUser === user.username;

                return (
                  <div key={user.username} className={`rounded-lg border border-arena-border p-3 ${isDeactivated ? "opacity-50" : ""}`}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-[0.95rem]">{user.username}</strong>
                        {user.spamFlagged && (
                          <span className="text-[10px] bg-red-600 text-white font-bold px-1.5 py-0.2 rounded">GESPERRT</span>
                        )}
                        {user.spamWhitelisted && !user.isSpamSuspect && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded border border-emerald-200" title="Account wurde geprüft und freigesprochen">
                            ✓ Freigesprochen
                          </span>
                        )}
                        {user.isSpamSuspect && (
                          <span className="text-[10px] bg-red-100 text-red-700 border border-red-200 font-bold px-1.5 py-0.2 rounded">
                            Spam-Verdacht
                          </span>
                        )}
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        isSuperAdmin ? "bg-arena-blue/10 text-arena-blue"
                        : isAdmin ? "bg-blue-100 text-blue-800"
                        : isDeactivated ? "bg-red-100 text-red-700"
                        : "bg-green-100 text-green-800"
                      }`}>
                        {isSuperAdmin ? "SuperAdmin" : isAdmin ? "Admin" : isDeactivated ? "Deaktiviert" : "Aktiv"}
                      </span>
                    </div>
                    <p className="text-sm text-arena-muted mb-1 break-all">{user.email}</p>
                    <div className="flex gap-3 text-xs text-arena-muted mb-2">
                      <span>Reg. {formatDate(user.createdAt)}</span>
                      <span>Online {formatDateTime(user.lastOnline)}</span>
                    </div>
                    <div className="flex gap-1.5 flex-wrap items-center mb-2">
                      <Link
                        href={`/profil?user=${encodeURIComponent(user.username)}`}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                          user.hasProfile
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        Autor {user.hasProfile ? "✓" : "✗"}
                      </Link>
                      <Link
                        href={`/profil?user=${encodeURIComponent(user.username)}&tab=sprecher`}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                          user.hasSpeakerProfile
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        Sprecher {user.hasSpeakerProfile ? "✓" : "✗"}
                      </Link>
                      <Link
                        href={`/profil?user=${encodeURIComponent(user.username)}&tab=blogger`}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                          user.hasBloggerProfile
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        Blogger {user.hasBloggerProfile ? "✓" : "✗"}
                      </Link>
                      <Link
                        href={`/profil?user=${encodeURIComponent(user.username)}&tab=testleser`}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                          user.hasTestleserProfile
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        Testleser {user.hasTestleserProfile ? "✓" : "✗"}
                      </Link>
                      <Link
                        href={`/profil?user=${encodeURIComponent(user.username)}&tab=lektoren`}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                          user.hasLektorenProfile
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        Lektor {user.hasLektorenProfile ? "✓" : "✗"}
                      </Link>
                      <Link
                        href={`/profil?user=${encodeURIComponent(user.username)}&tab=buecher`}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium no-underline ${
                          (user.bookCount ?? 0) > 0
                            ? "bg-blue-100 text-blue-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        <BookOpenIcon className="inline-block h-5 w-5 shrink-0" aria-hidden="true" /> {user.bookCount ?? 0} Bücher
                      </Link>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          user.schreibwerkstattCreator || isAdmin || isSuperAdmin
                            ? "bg-amber-100 text-amber-900"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        Kurse {user.schreibwerkstattCreator || isAdmin || isSuperAdmin ? "✓" : "✗"}
                      </span>
                    </div>
                    <div className="flex gap-1.5 flex-wrap">
                      {/* SuperAdmin: Als Benutzer einloggen */}
                      {!isSuperAdmin && account.role === "SUPERADMIN" && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          title={`Als ${user.username} einloggen`}
                          onClick={() => handleImpersonate(user.username)}
                        >
                          Als User
                        </button>
                      )}
                      {/* SuperAdmin: Rolle umschalten */}
                      {!isSuperAdmin && account.role === "SUPERADMIN" && (
                        <button
                          type="button"
                          className={`btn btn-sm ${isAdmin ? "btn-danger" : ""}`}
                          disabled={isBusy}
                          onClick={() => handleToggleRole(user.username, user.role)}
                        >
                          {isAdmin ? "Admin ✕" : "→ Admin"}
                        </button>
                      )}
                      {!isSuperAdmin && !isAdmin && (
                        <button
                          type="button"
                          className={`btn btn-sm ${user.schreibwerkstattCreator ? "btn-danger" : ""}`}
                          disabled={isBusy}
                          onClick={() =>
                            handleToggleSchreibwerkstattCreator(user.username, Boolean(user.schreibwerkstattCreator))
                          }
                        >
                          {user.schreibwerkstattCreator ? "Kurse ✕" : "Kurse freischalten"}
                        </button>
                      )}
                      {!isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() => { setRenameTarget(user.username); setNewUsername(user.username); }}
                          >
                            Umbenennen
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() => { setPwResetTarget(user.username); setNewPassword(""); }}
                          >
                            Passwort
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() => { setEmailChangeTarget(user.username); setNewEmail(user.email); }}
                          >
                            E-Mail
                          </button>
                          {isDeactivated ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isBusy}
                              onClick={() => changeUserStatus(user.username, "activate")}
                            >
                              Aktivieren
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={isBusy}
                              onClick={() => changeUserStatus(user.username, "deactivate")}
                            >
                              Deaktivieren
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={isBusy}
                            onClick={() => changeUserStatus(user.username, "delete")}
                          >
                            Löschen
                          </button>
                          {(user.isSpamSuspect || user.spamFlagged || (user.spamReportCount && user.spamReportCount > 0)) && (
                            <button
                              type="button"
                              className="btn btn-sm !bg-emerald-600 !text-white hover:!bg-emerald-700 font-medium"
                              disabled={isBusy}
                              onClick={() => void handleClearSpam(user.username)}
                              title="Account vom Spam-Verdacht freisprechen"
                            >
                              Freisprechen
                            </button>
                          )}
                          {(user.isSpamSuspect || user.spamFlagged || (user.distinctRecipients && user.distinctRecipients > 0)) && (
                            <button
                              type="button"
                              className="btn btn-sm !bg-red-700 !text-white hover:!bg-red-800"
                              disabled={isBusy}
                              onClick={() => void handleBanAndPurge(user.username)}
                              title="Spammer sperren & alle Nachrichten bereinigen"
                            >
                              Spam-Purge
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Paginierung */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-4">
                <button type="button" className="btn btn-sm" disabled={clampedPage <= 1} onClick={() => setUserPage(clampedPage - 1)}>← Zurück</button>
                <span className="text-sm text-arena-muted">Seite {clampedPage} / {totalPages}</span>
                <button type="button" className="btn btn-sm" disabled={clampedPage >= totalPages} onClick={() => setUserPage(clampedPage + 1)}>Weiter →</button>
              </div>
            )}
          </div>
          );
        })()}
          </>
        )}

        {message && <p className="text-red-700">{message}</p>}

        {/* ══ Tab: Nachrichten ══ */}
        {mainTab === "nachrichten" && <BroadcastMessagePanel adminUsername={account.username} />}

        {/* ══ Tab: Katalog & KI-Einstellungen ══ */}
        {mainTab === "katalog" && (
          <div className="grid gap-6 font-sans">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-xl font-bold text-arena-blue tracking-tight m-0">Katalog & Unbeanspruchte Einträge</h2>
                <p className="text-sm text-arena-muted mt-1">
                  Steuerung der Sichtbarkeit von automatisch importierten oder nicht beanspruchten Büchern und Autoren.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline font-sans"
                onClick={loadCatalogSettings}
                disabled={catalogLoading || catalogSaving}
              >
                {catalogLoading ? "Laden..." : "Aktualisieren"}
              </button>
            </div>

            {/* Statistik-Karten */}
            {catalogStats && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="card p-4 border border-arena-border-light bg-arena-card-light">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-arena-blue">Bücher-Katalog</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-arena-blue/10 text-arena-blue">
                      {catalogStats.totalBooks} Gesamt
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <span className="text-arena-muted">Manuell angelegt (Echte Autoren):</span>
                    <span className="font-bold text-emerald-700">{catalogStats.manualBooks}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-sm">
                    <span className="text-arena-muted">Nicht beansprucht / Importiert:</span>
                    <span className="font-bold text-amber-700">{catalogStats.unclaimedBooks}</span>
                  </div>
                </div>

                <div className="card p-4 border border-arena-border-light bg-arena-card-light">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-arena-blue">Autorenprofile</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-arena-blue/10 text-arena-blue">
                      {catalogStats.totalAuthors} Gesamt
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <span className="text-arena-muted">Manuell registrierte Autoren:</span>
                    <span className="font-bold text-emerald-700">{catalogStats.manualAuthors}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-sm">
                    <span className="text-arena-muted">Nicht beanspruchte Verzeichnis-Profile:</span>
                    <span className="font-bold text-amber-700">{catalogStats.unclaimedAuthors}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Einstellungen / Toggles */}
            <div className="card p-5 border border-arena-border-light bg-white grid gap-5">
              <h3 className="text-base font-bold text-arena-blue m-0">Sichtbarkeits-Optionen für die Plattform</h3>

              <div className="flex items-start justify-between gap-4 pb-4 border-b border-arena-border-light">
                <div className="max-w-xl">
                  <div className="font-bold text-sm text-arena-blue">Nicht beanspruchte Bücher ausblenden</div>
                  <p className="text-xs text-arena-muted mt-1 leading-relaxed">
                    Blendet alle Bücher mit dem Status „nicht beansprucht“ (z. B. automatischer Import) auf der Plattform aus.
                    Nur manuell von Autoren erfasste Bücher bleiben öffentlich sichtbar.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={catalogSettings.hideUnclaimedBooks}
                  onClick={() => handleToggleCatalogSetting("hideUnclaimedBooks", !catalogSettings.hideUnclaimedBooks)}
                  disabled={catalogSaving}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    catalogSettings.hideUnclaimedBooks ? "bg-arena-blue" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      catalogSettings.hideUnclaimedBooks ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="max-w-xl">
                  <div className="font-bold text-sm text-arena-blue">Nicht beanspruchte Autorenprofile ausblenden</div>
                  <p className="text-xs text-arena-muted mt-1 leading-relaxed">
                    Blendet unbeanspruchte Katalog-Profile in der Autoren-Übersicht aus.
                    Nur selbst registrierte und manuell gepflegte Autorenprofile werden angezeigt.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={catalogSettings.hideUnclaimedAuthors}
                  onClick={() => handleToggleCatalogSetting("hideUnclaimedAuthors", !catalogSettings.hideUnclaimedAuthors)}
                  disabled={catalogSaving}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    catalogSettings.hideUnclaimedAuthors ? "bg-arena-blue" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      catalogSettings.hideUnclaimedAuthors ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {catalogMsg && (
                <div className={`text-xs font-semibold p-2.5 rounded ${catalogMsg.includes("erfolgreich") ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                  {catalogMsg}
                </div>
              )}
            </div>

            {/* ── Eingegangene Profil-Beanspruchungen ── */}
            <div className="card p-5 border border-arena-border-light bg-white grid gap-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-arena-blue m-0 flex items-center gap-2">
                  <span><EnvelopeIcon className="inline-block h-5 w-5 shrink-0" aria-hidden="true" /></span> Profil-Beanspruchungen ({authorClaims.filter(c => c.status === "pending").length} offen)
                </h3>
              </div>

              {authorClaims.length === 0 ? (
                <p className="text-xs text-arena-muted m-0">Bisher sind noch keine Beanspruchungen für Katalogprofile eingegangen.</p>
              ) : (
                <div className="grid gap-3">
                  {authorClaims.map((claim) => (
                    <div key={claim.id} className="p-3.5 border border-arena-border-light rounded-lg bg-arena-card-light flex flex-col gap-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <strong className="text-sm text-arena-blue">{claim.authorDisplayName}</strong>
                          <span className="text-xs text-arena-muted ml-2">(@{claim.authorUsername})</span>
                        </div>
                        <span className={`text-[0.7rem] uppercase font-bold px-2 py-0.5 rounded-full ${
                          claim.status === "approved" ? "bg-emerald-100 text-emerald-800" :
                          claim.status === "rejected" ? "bg-red-100 text-red-800" :
                          "bg-amber-100 text-amber-800"
                        }`}>
                          {claim.status === "approved" ? "Genehmigt" : claim.status === "rejected" ? "Abgelehnt" : "Ausstehend"}
                        </span>
                      </div>

                      <div className="text-xs text-arena-text">
                        <span>Antragsteller: <strong>{claim.requesterName}</strong></span>
                        <span className="mx-2">&bull;</span>
                        <span>E-Mail: <a href={`mailto:${claim.requesterEmail}`} className="text-arena-link underline">{claim.requesterEmail}</a></span>
                      </div>

                      {claim.note && (
                        <p className="text-xs text-arena-muted bg-white p-2 rounded border border-arena-border-light/60 m-0">
                          <strong>Nachweis / Notiz:</strong> {claim.note}
                        </p>
                      )}

                      {claim.status === "pending" && (
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-arena-border-light/60">
                          <button
                            type="button"
                            onClick={() => handleProcessClaim(claim.id, "reject")}
                            className="btn btn-sm text-red-600 hover:bg-red-50 border-red-200 font-sans"
                          >
                            Ablehnen
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessClaim(claim.id, "approve")}
                            className="btn btn-sm btn-primary font-sans"
                          >
                            Als Autor freischalten
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Informations-Box zur Autoren-Regel */}
            <div className="card-tip p-4 flex items-start gap-3 bg-blue-50/70 border border-blue-200/80 rounded-lg">
              <span className="text-xl"><InformationCircleIcon className="inline-block h-5 w-5 shrink-0" aria-hidden="true" /></span>
              <div className="text-xs text-blue-900 leading-relaxed">
                <strong className="block text-sm font-bold mb-1">Automatische Autoren-Schutzregel:</strong>
                Registrierte Benutzer, die selbst ein Autorenprofil besitzen, sehen auf BuchArena <strong>stets nur manuell eingegebene Profile und Bücher</strong>. Unbeanspruchte Einträge werden für sie serverseitig immer herausgefiltert, unabhängig von den obigen Schaltern.
              </div>
            </div>
          </div>
        )}

        {/* ══ Overlay: Benutzername ändern ══ */}
        {renameTarget && (
          <div className="overlay-backdrop" onClick={() => setRenameTarget(null)}>
            <div className="card font-sans max-w-sm w-full p-6 bg-white" onClick={(e) => e.stopPropagation()}>
              <h2 className="font-sans text-lg font-bold text-arena-blue tracking-tight m-0 mb-3">Benutzername ändern</h2>
              <p className="font-sans text-sm text-arena-muted mb-2">
                Aktuell: <strong>{renameTarget}</strong>
              </p>
              <label className="block font-sans">
                <span className="block text-sm font-bold text-arena-blue mb-1 font-sans">Neuer Benutzername</span>
                <input
                  className="input-base w-full mt-1 font-sans"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Neuer Benutzername"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === "Enter") void handleRename(); }}
                />
              </label>
              <div className="flex gap-2 mt-4 font-sans">
                <button type="button" className="btn btn-primary font-sans flex-1" disabled={!newUsername.trim() || busyUser === renameTarget} onClick={() => void handleRename()}>
                  Umbenennen
                </button>
                <button type="button" className="btn font-sans flex-1" onClick={() => setRenameTarget(null)}>
                  Abbrechen
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ══ Overlay: E-Mail ändern ══ */}
        {emailChangeTarget && (
          <div className="overlay-backdrop" onClick={() => setEmailChangeTarget(null)}>
            <div className="card font-sans max-w-sm w-full p-6 bg-white" onClick={(e) => e.stopPropagation()}>
              <h2 className="font-sans text-lg font-bold text-arena-blue tracking-tight m-0 mb-3">E-Mail ändern</h2>
              <p className="font-sans text-sm text-arena-muted mb-2">
                Benutzer: <strong>{emailChangeTarget}</strong>
              </p>
              <label className="block font-sans">
                <span className="block text-sm font-bold text-arena-blue mb-1 font-sans">Neue E-Mail-Adresse</span>
                <input
                  type="email"
                  className="input-base w-full mt-1 font-sans"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="neue@email.de"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === "Enter") void handleChangeEmail(); }}
                />
              </label>
              <div className="flex gap-2 mt-4 font-sans">
                <button type="button" className="btn btn-primary font-sans flex-1" disabled={!newEmail.trim() || busyUser === emailChangeTarget} onClick={() => void handleChangeEmail()}>
                  Ändern
                </button>
                <button type="button" className="btn font-sans flex-1" onClick={() => setEmailChangeTarget(null)}>
                  Abbrechen
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ══ Overlay: Passwort zurücksetzen ══ */}
        {pwResetTarget && (
          <div className="overlay-backdrop" onClick={() => setPwResetTarget(null)}>
            <div className="card font-sans max-w-sm w-full p-6 bg-white" onClick={(e) => e.stopPropagation()}>
              <h2 className="font-sans text-lg font-bold text-arena-blue tracking-tight m-0 mb-3">Passwort zurücksetzen</h2>
              <p className="font-sans text-sm text-arena-muted mb-2">
                Benutzer: <strong>{pwResetTarget}</strong>
              </p>
              <label className="block font-sans">
                <span className="block text-sm font-bold text-arena-blue mb-1 font-sans">Neues Passwort</span>
                <input
                  type="password"
                  className="input-base w-full mt-1 font-sans"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 6 Zeichen"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === "Enter") void handleResetPassword(); }}
                />
              </label>
              <div className="flex gap-2 mt-4 font-sans">
                <button type="button" className="btn btn-primary font-sans flex-1" disabled={newPassword.trim().length < 6 || busyUser === pwResetTarget} onClick={() => void handleResetPassword()}>
                  Zurücksetzen
                </button>
                <button type="button" className="btn font-sans flex-1" onClick={() => setPwResetTarget(null)}>
                  Abbrechen
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

/* ══════════════════════════════════════════════════════════════
   Gruppen-Broadcast-Komponente
══════════════════════════════════════════════════════════════ */

type BroadcastGroup = "all" | "autoren" | "sprecher" | "blogger" | "testleser" | "lektoren";

const GROUP_LABELS: Record<BroadcastGroup, string> = {
  all: "Alle Nutzer",
  autoren: "Autoren",
  sprecher: "Sprecher",
  blogger: "Blogger",
  testleser: "Testleser",
  lektoren: "Lektoren",
};

function BroadcastMessagePanel({ adminUsername }: { adminUsername: string }) {
  const [group, setGroup] = useState<BroadcastGroup>("all");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [resultMessage, setResultMessage] = useState("");

  // suppress unused warning – adminUsername is available for future use (e.g. display)
  void adminUsername;

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) {
      setStatus("error");
      setResultMessage("Bitte Betreff und Nachricht ausfüllen.");
      return;
    }
    const label = GROUP_LABELS[group];
    if (!window.confirm(`Nachricht wirklich an alle „${label}" senden? Das kann nicht rückgängig gemacht werden.`)) return;

    setStatus("sending");
    setResultMessage("");
    try {
      const res = await fetch("/api/messages/broadcast-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group, subject: subject.trim(), body: body.trim() }),
      });
      const data = (await res.json()) as { message?: string };
      if (res.ok) {
        setStatus("success");
        setResultMessage(data.message ?? "Gesendet.");
        setSubject("");
        setBody("");
      } else {
        setStatus("error");
        setResultMessage(data.message ?? "Unbekannter Fehler.");
      }
    } catch {
      setStatus("error");
      setResultMessage("Netzwerkfehler – bitte erneut versuchen.");
    }
  };

  return (
    <div className="grid gap-4">
      <h2 className="text-base font-semibold text-gray-800 m-0">Nachricht an Gruppe senden</h2>
      <p className="text-sm text-arena-muted" style={{ marginTop: 0 }}>
        Sendet eine direkte Nachricht (Posteingang) an alle aktiven Nutzer der gewählten Gruppe.
      </p>

      {/* Gruppen-Auswahl */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(GROUP_LABELS) as BroadcastGroup[]).map((g) => (
          <button
            key={g}
            type="button"
            className={`btn btn-sm${group === g ? " btn-primary" : ""}`}
            onClick={() => setGroup(g)}
          >
            {GROUP_LABELS[g]}
          </button>
        ))}
      </div>

      {/* Betreff */}
      <div>
        <label className="block text-sm font-semibold mb-1" htmlFor="broadcast-subject">
          Betreff
        </label>
        <input
          id="broadcast-subject"
          type="text"
          className="input-base w-full"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Betreff der Nachricht…"
          maxLength={200}
        />
      </div>

      {/* Nachrichtentext */}
      <div>
        <label className="block text-sm font-semibold mb-1" htmlFor="broadcast-body">
          Nachricht
        </label>
        <textarea
          id="broadcast-body"
          className="input-base w-full"
          rows={8}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Nachrichtentext…"
          maxLength={5000}
          style={{ resize: "vertical", fontFamily: "inherit" }}
        />
        <p className="text-xs text-arena-muted mt-1">{body.length} / 5000 Zeichen</p>
      </div>

      {/* Status */}
      {status === "success" && (
        <div className="p-3 bg-green-50 border border-green-200 text-green-800 rounded-lg text-sm">✓ {resultMessage}</div>
      )}
      {status === "error" && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-sm">✗ {resultMessage}</div>
      )}

      <button
        type="button"
        onClick={handleSend}
        disabled={status === "sending" || !subject.trim() || !body.trim()}
        className="btn btn-primary"
        style={{ width: "fit-content" }}
      >
        {status === "sending" ? "Wird gesendet…" : `An „${GROUP_LABELS[group]}" senden`}
      </button>
    </div>
  );
}
