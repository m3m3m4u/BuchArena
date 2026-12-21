import { z } from "zod";
export const masterySchema = z.object({ aiVerified: z.boolean().optional(), streak: z.number().int().nonnegative(), stage: z.number().int().min(0).max(3), needsPractice: z.boolean(), lastResult: z.enum(["correct", "incorrect"]), attempts: z.number().int().positive(), dueAt: z.iso.datetime(), updatedAt: z.iso.datetime() });
export type Mastery = z.infer<typeof masterySchema>;
export function recordPractice(previous: Mastery | undefined, correct: boolean, now = new Date()): Mastery {
  const updatedAt = now.toISOString(); const attempts = (previous?.attempts ?? 0) + 1;
  if (!correct) return { streak: 0, stage: 0, needsPractice: true, lastResult: "incorrect", attempts, dueAt: updatedAt, updatedAt };
  const streak = Math.min(2, (previous?.streak ?? 0) + 1);
  const needsPractice = Boolean(previous?.needsPractice && streak < 2);
  const stage = needsPractice ? 0 : previous && !previous.needsPractice && Date.parse(previous.dueAt) > now.getTime() ? previous.stage : Math.min(3, (previous?.stage ?? 0) + 1);
  const dueAt = needsPractice ? updatedAt : previous && stage === previous.stage && Date.parse(previous.dueAt) > now.getTime() ? previous.dueAt : new Date(now.getTime() + [0, 7, 30, 90][stage] * 86400_000).toISOString();
  return { streak, stage, needsPractice, lastResult: "correct", attempts, dueAt, updatedAt };
}
export function reviewSummary(ids: string[], mastery: Record<string, Mastery>, now = new Date()) {
  const weakIds = ids.filter((id) => mastery[id]?.needsPractice);
  const dueIds = ids.filter((id) => mastery[id] && Date.parse(mastery[id].dueAt) <= now.getTime());
  const dates = ids.flatMap((id) => mastery[id] && !mastery[id].needsPractice && Date.parse(mastery[id].dueAt) > now.getTime() ? [mastery[id].dueAt] : []).sort();
  return { weakIds, dueIds, nextDueAt: dates[0] ?? null };
}
