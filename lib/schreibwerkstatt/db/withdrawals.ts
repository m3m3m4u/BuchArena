import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { supportedLocales } from "../i18n/config";
import { getDictionary } from "../i18n/dictionary";
import { resolveLegalDetails } from "../domain/legal";

const singleLine = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\r\n\t]+$/u);
export const withdrawalInput = z.object({
  requestId: z.uuid(), locale: z.enum(["de"] as const), name: singleLine(120), contract: singleLine(400),
  email: z.union([z.literal(""), z.email().max(254)]),
});
type Input = z.infer<typeof withdrawalInput>;
export type Withdrawal = Omit<Input, "requestId"> & {
  _id: string; receivedAt: Date; receipt: string; processedAt?: Date; processedBy?: string;
  nextMailAt?: Date; sentAt?: Date;
};

export class WithdrawalConflict extends Error {}
export class WithdrawalLimit extends Error {}

export async function receiveWithdrawal(db: Db, input: Input, ip: string) {
  const { requestId, ...fields } = input;
  const rows = db.collection<Withdrawal>("sw_withdrawals");
  const existing = await rows.findOne({ _id: requestId });
  if (!existing) {
    const limits = db.collection<{ _id: string; count: number; expiresAt: Date }>("sw_withdrawal_limits");
    await limits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    const now = new Date();
    const bucket = Math.floor(+now / 600_000);
    const digest = createHash("sha256").update(ip).digest("hex");
    const limit = await limits.findOneAndUpdate({ _id: bucket + ":" + digest },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * 600_000) } }, { upsert: true, returnDocument: "after" });
    if (limit && limit.count > (ip ? 20 : 200)) throw new WithdrawalLimit();
    const t = getDictionary().withdrawal;
    const legal = resolveLegalDetails(process.env, "de");
    const receipt = [t.receipt + " – BuchArena Schreibwerkstatt", requestId, t.received + ": " + now.toISOString(), "",
      fields.name, t.statement, fields.contract, fields.email, "", process.env.LEGAL_OPERATOR?.trim() || "Matthias Gmeiner", legal.address, legal.email].join("\n");
    try {
      await rows.insertOne({ _id: requestId, ...fields, receivedAt: now, receipt, ...(fields.email ? { nextMailAt: now } : {}) });
      return receipt;
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    }
  }
  const saved = existing ?? await rows.findOne({ _id: requestId });
  if (!saved || saved.name !== fields.name || saved.contract !== fields.contract || saved.email !== fields.email || saved.locale !== fields.locale) throw new WithdrawalConflict();
  return saved.receipt;
}
