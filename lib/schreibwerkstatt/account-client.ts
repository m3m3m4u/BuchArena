import { z } from "zod";
import { roleSchema } from "@/lib/schreibwerkstatt/domain/schemas";
import { publicationInfoSchema } from "@/lib/schreibwerkstatt/domain/publication";
import type { DraftStatus } from "@/lib/schreibwerkstatt/domain/draft-list";
import type { SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";
const accountUserSchema = z.object({ id: z.uuid(), name: z.string(), email: z.string(), roles: z.array(roleSchema), managedStudent: z.boolean().default(false) });
const summarySchema = z.object({ id: z.uuid(), title: z.string(), revision: z.number().int().positive(), updatedAt: z.string(), publication: publicationInfoSchema.nullable().default(null) });
export type AccountUser = z.infer<typeof accountUserSchema>;
export type DraftSummary = z.infer<typeof summarySchema>;
const countsSchema = z.object({ all: z.number().int().nonnegative(), working: z.number().int().nonnegative(), published: z.number().int().nonnegative(), archived: z.number().int().nonnegative() });
export type DraftCounts = z.infer<typeof countsSchema>;
const emptyCounts: DraftCounts = { all: 0, working: 0, published: 0, archived: 0 };
export async function fetchDraftPage({ offset = 0, limit = 20, q = "", status = "all", language, signal }: { offset?: number; limit?: number; q?: string; status?: DraftStatus; language?: SupportedLocale; signal?: AbortSignal } = {}) {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit), q, status, ...(language ? { language } : {}) });
  const response = await fetch(`/api/schreibwerkstatt/drafts?${params}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error("ACCOUNT_UNAVAILABLE");
  return z.object({ drafts: z.array(summarySchema), total: z.number().int().nonnegative(), nextOffset: z.number().int().nonnegative().nullable(), counts: countsSchema }).parse(await response.json());
}
export async function fetchAccountUser(signal?: AbortSignal) {
  const response = await fetch("/api/schreibwerkstatt/account", { cache: "no-store", signal });
  if (!response.ok) throw new Error("ACCOUNT_UNAVAILABLE");
  const { user } = z.object({ user: accountUserSchema.nullable() }).parse(await response.json());
  return user;
}
export async function fetchAccountSnapshot({ drafts: scope = "all", signal }: { drafts?: "all" | "recent" | "published" | false; signal?: AbortSignal } = {}) {
  const user = await fetchAccountUser(signal);
  const drafts: DraftSummary[] = [];
  let total = 0;
  let counts = emptyCounts;
  if (scope && (user?.roles.includes("creator") || user?.roles.includes("admin"))) {
    if (scope !== "all") {
      const page = await fetchDraftPage({ limit: scope === "recent" ? 3 : 1, status: scope === "published" ? "published" : "all", signal });
      return { user, ...page };
    }
    let offset: number | null = 0;
    do {
      const response = await fetch(offset === 0 ? "/api/schreibwerkstatt/drafts" : `/api/schreibwerkstatt/drafts?offset=${offset}`, { cache: "no-store", signal });
      if (!response.ok) throw new Error("ACCOUNT_UNAVAILABLE");
      const result = z.object({ drafts: z.array(summarySchema), total: z.number().int().nonnegative().optional(), counts: countsSchema.optional(), nextOffset: z.number().int().nonnegative().nullable().optional() }).parse(await response.json());
      total = result.total ?? drafts.length + result.drafts.length;
      counts = result.counts ?? { ...emptyCounts, all: total, published: result.drafts.filter(draft => draft.publication?.status === "published").length };
      drafts.push(...result.drafts);
      if (result.nextOffset != null && result.nextOffset <= offset) throw new Error("INVALID_PAGINATION");
      offset = result.nextOffset ?? null;
    } while (offset !== null);
  }
  return { user, drafts: [...new Map(drafts.map(draft => [draft.id, draft])).values()], total, counts };
}
