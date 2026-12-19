"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { parseLocalDraft, type LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { draftDocumentId, draftFingerprint, getLinkSnapshot, parseDraftLink, subscribeLink, writeDraftLink } from "@/lib/schreibwerkstatt/local-draft-link";
import { DraftAutosave, DraftSyncError, type SyncedDraft, type SyncPhase } from "@/lib/schreibwerkstatt/draft-autosave";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { fetchAccountSnapshot, type AccountUser, type DraftSummary } from "@/lib/schreibwerkstatt/account-client";
import { checkpointDraft } from "@/lib/schreibwerkstatt/draft-history";
import { cachedDraft, getTabSnapshot } from "@/lib/schreibwerkstatt/draft-session";
import { creatorProfileSchema } from "@/lib/schreibwerkstatt/domain/creator-profile";
import type { CoverAuthor } from "@/components/schreibwerkstatt/generated-course-cover";
import { useConfirm } from "@/components/schreibwerkstatt/confirmation-overlay";

async function readSavedDraft(id: string, message: string): Promise<SyncedDraft> {
  const response = await fetch(`/api/schreibwerkstatt/drafts/${encodeURIComponent(id)}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  const draft = parseLocalDraft(JSON.stringify(result.draft));
  if (!response.ok || !draft || result.id !== id || !Number.isInteger(result.revision) || result.revision < 1) throw new Error(result.error || message);
  return { ...result, draft };
}

export function useCloudDraft({ draft, onReplace, onCreatorChange, labels, disabled }: { draft: LocalDraft; onReplace: (draft: LocalDraft) => void; onCreatorChange?: (creator?: CoverAuthor) => void; labels: Dictionary["account"]; disabled: boolean }) {
  const locale = "de" as const;
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const confirm = useConfirm();
  const [user, setUser] = useState<AccountUser | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [phase, setPhase] = useState<SyncPhase>("loading");
  const [retryEpoch, setRetryEpoch] = useState(0);
  const snapshot = useSyncExternalStore(subscribeLink, getLinkSnapshot, () => "");
  const documentId = draftDocumentId(snapshot);
  const storedLink = parseDraftLink(snapshot);
  const link = storedLink?.ownerUserId === user?.id ? storedLink : null;
  const requestedId = useSearchParams().get("entwurf");
  const requested = requestedId && /^[0-9a-f-]{36}$/i.test(requestedId) ? requestedId : null;
  const handledRequest = useRef<string | null>(null);
  const alive = useRef(false);
  const manual = useRef(false);
  const latest = useRef({ draft, onReplace, disabled, user, phase });
  useEffect(() => { latest.current = { draft, onReplace, disabled, user, phase }; });

  const [sync] = useState(() => new DraftAutosave());
  useEffect(() => { sync.configure({
    status: (next, failure) => { if (alive.current) { setPhase(next); if (failure) setError(failure.message); } },
    save: async (id, revision, value) => {
      const body = JSON.stringify(revision === undefined ? { draft: value, clientId: id } : { draft: value, revision });
      const response = await fetch(revision === undefined ? "/api/schreibwerkstatt/drafts" : `/api/schreibwerkstatt/drafts/${id}`, {
        method: revision === undefined ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body,
        keepalive: new TextEncoder().encode(body).byteLength < 60000, signal: AbortSignal.timeout(15000),
      });
      if (response.status === 409) {
        const remote = await readSavedDraft(id, labels.unavailable);
        // A lost successful response may be retried, but a different newer draft is never overwritten.
        if (JSON.stringify(remote.draft) === JSON.stringify(value)) return remote;
        throw new DraftSyncError("conflict", labels.conflict);
      }
      const result = await response.json();
      const saved = parseLocalDraft(JSON.stringify(result.draft));
      if (!response.ok || !saved || result.id !== id || !Number.isInteger(result.revision) || result.revision < 1) throw new Error(result.error || labels.unavailable);
      return { ...result, draft: saved };
    },
    saved: (value) => {
      const owner = latest.current.user;
      if (!owner || draftDocumentId(getLinkSnapshot()) !== value.id) return;
      const uploaded = JSON.stringify(value.draft);
      writeDraftLink({ id: value.id, revision: value.revision, ownerUserId: owner.id });
      void draftFingerprint(uploaded).then((savedHash) => {
        const current = parseDraftLink(getLinkSnapshot());
        if (current?.id === value.id && current.revision === value.revision && current.ownerUserId === owner.id) writeDraftLink({ ...current, savedHash });
      }).catch(() => { /* Revision checks still protect the database if fingerprinting is unavailable. */ });
      if (!alive.current) return;
      setSavedSnapshot(uploaded); setError(""); setMessage(labels.saved);
      setDrafts((current) => [{ ...current.find((item) => item.id === value.id), id: value.id, title: value.draft.title, revision: value.revision, updatedAt: value.updatedAt, publication: current.find((item) => item.id === value.id)?.publication ?? null }, ...current.filter((item) => item.id !== value.id)]);
    },
  }); }, [sync, labels.conflict, labels.saved, labels.unavailable]);

  useEffect(() => {
    alive.current = true;
    const flush = () => { void sync.flush(); };
    const visibility = () => { if (document.visibilityState === "hidden") flush(); };
    const online = () => {
      if (sync.failed && !sync.conflicted) void sync.retry();
      else if (latest.current.user && latest.current.phase === "error") setRetryEpoch((value) => value + 1);
      if (!latest.current.user) void fetchAccountSnapshot().then((result) => { if (alive.current) { setUser(result.user); setDrafts(result.drafts); setAccountLoaded(true); setError(""); if (!result.user) setPhase("empty"); } }).catch(() => {});
    };
    const leaving = (event: BeforeUnloadEvent) => { if (sync.dirty) { flush(); event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("pagehide", flush); window.addEventListener("beforeunload", leaving); window.addEventListener("online", online); document.addEventListener("visibilitychange", visibility);
    return () => {
      alive.current = false;
      window.removeEventListener("pagehide", flush); window.removeEventListener("beforeunload", leaving); window.removeEventListener("online", online); document.removeEventListener("visibilitychange", visibility);
      void sync.flush().finally(() => { if (!alive.current) sync.disconnect(); });
    };
  }, [sync]);

  async function refresh() {
    const result = await fetchAccountSnapshot(); setUser(result.user); setDrafts(result.drafts); setAccountLoaded(true);
  }
  useEffect(() => {
    let active = true;
    void fetchAccountSnapshot().then((result) => { if (active) { setUser(result.user); setDrafts(result.drafts); setAccountLoaded(true); } }).catch(() => { if (active) { setError(labels.unavailable); setAccountLoaded(true); setPhase("error"); } });
    return () => { active = false; };
  }, [labels.unavailable]);
  const isCreator = Boolean(user?.roles.some((role) => role === "creator" || role === "admin"));
  const ownerId = user?.id;

  useEffect(() => {
    if (!onCreatorChange) return;
    onCreatorChange(undefined);
    if (!ownerId || !isCreator) return;
    const controller = new AbortController();
    void fetch("/api/schreibwerkstatt/account/creator/profile", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const profile = creatorProfileSchema.parse((await response.json()).profile);
      if (!controller.signal.aborted) onCreatorChange({ name: profile.name, logoMediaId: profile.logoMediaId });
    }).catch(() => { /* The course title remains available if the profile cannot be loaded. */ });
    return () => controller.abort();
  }, [ownerId, isCreator, onCreatorChange]);

  useEffect(() => {
    let active = true;
    sync.disconnect();
    if (!ownerId || !isCreator || latest.current.disabled) return;
    if (!documentId) { writeDraftLink(null); return; }
    async function initialize() {
      setPhase("loading"); setError(""); setMessage("");
      // An explicit selection must not initialize or overwrite a different course.
      if (requested && requested !== documentId && handledRequest.current !== requested) {
        const selected = await readSavedDraft(requested, labels.unavailable);
        const savedHash = await draftFingerprint(JSON.stringify(selected.draft));
        const cached = await cachedDraft(ownerId!, requested).catch(() => null);
        const cachedLink = cached ? parseDraftLink(cached.link) : null;
        const local = cached ? parseLocalDraft(cached.snapshot) : null;
        const locallyChanged = local && cachedLink?.id === requested && cachedLink.ownerUserId === ownerId && (cachedLink.savedHash ? await draftFingerprint(JSON.stringify(local)) !== cachedLink.savedHash : JSON.stringify(local) !== JSON.stringify(selected.draft));
        await checkpointDraft(JSON.stringify(latest.current.draft), true);
        if (!active) return;
        handledRequest.current = requested;
        latest.current.onReplace(locallyChanged ? local : selected.draft);
        writeDraftLink(locallyChanged ? cachedLink! : { id: selected.id, revision: selected.revision, ownerUserId: ownerId!, savedHash });
        setSavedSnapshot(JSON.stringify(selected.draft)); setMessage(labels.loaded);
        return;
      }
      const currentLink = parseDraftLink(getLinkSnapshot());
      if (currentLink && currentLink.ownerUserId !== ownerId) throw new DraftSyncError("conflict", labels.otherAccount);
      if (currentLink) {
        const remote = await readSavedDraft(currentLink.id, labels.unavailable);
        const remoteSnapshot = JSON.stringify(remote.draft);
        const savedHash = await draftFingerprint(remoteSnapshot);
        const local = JSON.stringify(latest.current.draft);
        const hash = currentLink.savedHash ? await draftFingerprint(local) : "";
        if (!active) return;
        const equal = local === remoteSnapshot;
        let clean = Boolean(currentLink.savedHash && hash === currentLink.savedHash && local === JSON.stringify(latest.current.draft));
        // A schema upgrade changes JSON, even when the cached draft was fully saved.
        // Verify the original bytes before accepting a newer database revision.
        if (!clean && currentLink.savedHash) {
          let cached = "";
          cached = getTabSnapshot();
          if (cached && JSON.stringify(parseLocalDraft(cached)) === local) clean = await draftFingerprint(cached) === currentLink.savedHash && local === JSON.stringify(latest.current.draft);
        }
        if (remote.revision !== currentLink.revision && !equal && !clean) throw new DraftSyncError("conflict", labels.conflict);
        const next = clean ? remote.draft : latest.current.draft;
        if (clean && !equal) latest.current.onReplace(remote.draft);
        setSavedSnapshot(remoteSnapshot);
        writeDraftLink({ id: remote.id, revision: remote.revision, ownerUserId: ownerId!, savedHash });
        sync.connect(documentId!, remote.revision, JSON.stringify(remote.draft), next);
      } else {
        setSavedSnapshot(""); sync.connect(documentId!, undefined, "", latest.current.draft);
      }
      if (requested && handledRequest.current !== requested) {
        handledRequest.current = requested;
        if (requested !== documentId) {
          await sync.flush();
          if (sync.failed || !active) return;
          const selected = await readSavedDraft(requested, labels.unavailable);
          const savedHash = await draftFingerprint(JSON.stringify(selected.draft));
          await sync.flush();
          if (sync.failed) return;
          if (!active) return;
          sync.disconnect();
          latest.current.onReplace(selected.draft);
          writeDraftLink({ id: selected.id, revision: selected.revision, ownerUserId: ownerId!, savedHash });
          setMessage(labels.loaded);
        }
      }
    }
    void initialize().catch((failure) => { if (active) { setPhase(failure instanceof DraftSyncError ? failure.kind : "error"); setError(failure instanceof Error ? failure.message : labels.unavailable); } });
    return () => { active = false; };
  }, [ownerId, isCreator, documentId, requested, retryEpoch, labels.unavailable, labels.conflict, labels.otherAccount, labels.loaded, sync]);

  useEffect(() => { if (!disabled && sync.documentId === documentId) sync.update(draft); }, [draft, disabled, documentId, sync]);
  const published = drafts.find((item) => item.id === link?.id)?.publication;

  async function run(action: () => Promise<void>) {
    if (manual.current) return;
    manual.current = true; setPending(true); setError("");
    try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : labels.unavailable); }
    finally { manual.current = false; setPending(false); }
  }
  async function saveNow() {
    if (phase === "conflict") throw new Error(labels.conflict);
    if (phase === "error" && !sync.failed) { setRetryEpoch((value) => value + 1); return; }
    await sync.retry();
    if (!sync.failed) setMessage(sync.currentRevision === undefined ? "" : labels.saved);
  }
  async function load(id: string, force = false) {
    if (!ownerId) return;
    if (!force) { await sync.flush(); if (sync.failed || phase === "conflict") throw new Error(labels.conflict); }
    const remote = await readSavedDraft(id, labels.unavailable);
    if (force && JSON.stringify(latest.current.draft) !== JSON.stringify(remote.draft) && !await confirm(labels.confirmLoad, { title: ui.loadSavedTitle, confirmLabel: ui.loadSavedConfirm })) return;
    const uploaded = JSON.stringify(remote.draft);
    const savedHash = await draftFingerprint(uploaded);
    if (!force) { await sync.flush(); if (sync.failed) throw new Error(labels.conflict); }
    sync.disconnect();
    latest.current.onReplace(remote.draft);
    setSavedSnapshot(uploaded); setMessage(labels.loaded); handledRequest.current = requested;
    writeDraftLink({ id: remote.id, revision: remote.revision, ownerUserId: ownerId, savedHash });
    sync.connect(remote.id, remote.revision, uploaded, remote.draft);
  }
  const busy = pending || phase === "loading" || phase === "saving";
  async function saveForPublication() {
    const current = latest.current;
    const snapshot = JSON.stringify(current.draft);
    if (!link || current.disabled || current.phase === "loading" || current.phase === "error" || current.phase === "conflict" || sync.documentId !== link.id) throw new Error(labels.publication.saveFirst);
    sync.update(current.draft);
    await sync.flush();
    if (JSON.stringify(latest.current.draft) !== snapshot) throw new Error(labels.publication.changedDuringSave);
    const activeLink = parseDraftLink(getLinkSnapshot());
    if (!alive.current || sync.failed || sync.documentId !== link.id || activeLink?.id !== link.id || activeLink.ownerUserId !== latest.current.user?.id || sync.currentRevision === undefined || sync.savedSnapshot !== snapshot) throw new Error(labels.publication.saveFirst);
    return { revision: sync.currentRevision, draft: current.draft };
  }
  return { accountLoaded, isCreator, user, phase, savedSnapshot, error, pending, message, link, published, drafts, requested, busy, refresh, run, saveNow, load, saveForPublication, startNew: () => { sync.disconnect(); writeDraftLink(null); } };
}
