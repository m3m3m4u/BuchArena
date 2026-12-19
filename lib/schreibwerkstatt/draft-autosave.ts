import type { LocalDraft } from "./domain/local-draft";

export type SyncedDraft = { id: string; revision: number; draft: LocalDraft; updatedAt: string };
export type SyncPhase = "loading" | "empty" | "waiting" | "saving" | "saved" | "error" | "conflict";
export class DraftSyncError extends Error {
  kind: "error" | "conflict";
  constructor(kind: "error" | "conflict", message: string) { super(message); this.kind = kind; }
}
type AutosaveOptions = {
  save: (id: string, revision: number | undefined, draft: LocalDraft) => Promise<SyncedDraft>;
  saved: (value: SyncedDraft) => void;
  status: (phase: SyncPhase, error?: Error) => void;
  delay?: number;
  maxDelay?: number;
};
export const hasDraftContent = (draft: LocalDraft) => Boolean(draft.title || draft.summary || draft.description || draft.targetAudience || draft.prerequisites || draft.outcomes?.some(value => value.trim()) || draft.lessons.length || draft.glossary.length || draft.coverMediaId || draft.priceCents);

/** One write at a time; an older response can never reconnect a replaced document. */
export class DraftAutosave {
  private id = "";
  private revision: number | undefined;
  private confirmed = "";
  private draft: LocalDraft | undefined;
  private enabled = false;
  private blocked = false;
  private conflict = false;
  private epoch = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private task: Promise<void> | undefined;
  private firstDirty = 0;
  private options: AutosaveOptions;
  constructor(options: AutosaveOptions = { save: async () => { throw new Error("AUTOSAVE_NOT_CONFIGURED"); }, saved: () => {}, status: () => {} }) { this.options = options; }
  configure(options: AutosaveOptions) { this.options = options; }
  get documentId() { return this.id; }
  get currentRevision() { return this.revision; }
  get savedSnapshot() { return this.confirmed; }
  get dirty() { return Boolean(this.draft && JSON.stringify(this.draft) !== this.confirmed && (this.revision !== undefined || hasDraftContent(this.draft))); }
  get failed() { return this.blocked; }
  get conflicted() { return this.conflict; }
  disconnect() { this.epoch++; this.enabled = false; this.cancelTimer(); }
  connect(id: string, revision: number | undefined, confirmed: string, draft: LocalDraft) {
    this.disconnect(); this.id = id; this.revision = revision; this.confirmed = confirmed;
    this.draft = draft; this.blocked = false; this.conflict = false; this.firstDirty = 0; this.enabled = true;
    this.schedule();
  }
  update(draft: LocalDraft) { this.draft = draft; this.schedule(); }
  private cancelTimer() { if (this.timer) clearTimeout(this.timer); this.timer = undefined; }
  private schedule() {
    if (!this.enabled || this.blocked) return;
    this.cancelTimer();
    if (!this.dirty) { this.firstDirty = 0; this.options.status(this.revision === undefined ? "empty" : "saved"); return; }
    this.options.status(this.task ? "saving" : "waiting");
    if (this.task) return;
    if (!this.firstDirty) this.firstDirty = Date.now();
    const delay = Math.min(this.options.delay ?? 800, Math.max(0, (this.options.maxDelay ?? 5000) - (Date.now() - this.firstDirty)));
    this.timer = setTimeout(() => { void this.flush(); }, delay);
  }
  retry() { this.blocked = false; return this.flush(); }
  flush(): Promise<void> {
    this.cancelTimer();
    if (this.task) return this.task;
    this.task = this.drain().finally(() => { this.task = undefined; this.schedule(); });
    return this.task;
  }
  private async drain() {
    while (this.enabled && !this.blocked && this.dirty && this.draft) {
      const epoch = this.epoch;
      const sent = this.draft;
      this.options.status("saving");
      try {
        const value = await this.options.save(this.id, this.revision, sent);
        if (epoch !== this.epoch) continue;
        this.revision = value.revision; this.confirmed = JSON.stringify(value.draft); this.firstDirty = 0;
        this.options.saved(value);
      } catch (error) {
        if (epoch !== this.epoch) continue;
        this.blocked = true;
        this.conflict = error instanceof DraftSyncError && error.kind === "conflict";
        this.options.status(error instanceof DraftSyncError ? error.kind : "error", error instanceof Error ? error : new Error("DRAFT_SAVE_FAILED"));
      }
    }
  }
}
