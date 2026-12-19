export const runtime = "nodejs";
import { z } from "zod";
import { apiError, readBody, requireOrigin } from "@/lib/schreibwerkstatt/api";
import { requireSwAdmin } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { SW_COLLECTIONS } from "@/lib/schreibwerkstatt/db/collection-names";
import { AdminError } from "@/lib/schreibwerkstatt/domain/admin";
import type { Withdrawal } from "@/lib/schreibwerkstatt/db/withdrawals";

export async function GET(request: Request) {
  try {
    const identity = await requireSwAdmin(request.headers);
    if (!identity) throw new AdminError(403);
    const db = await getSwDatabase();
    const rows = await db
      .collection<Withdrawal>(SW_COLLECTIONS.withdrawals)
      .find({})
      .sort({ receivedAt: -1 })
      .limit(200)
      .toArray();
    return Response.json(
      {
        withdrawals: rows.map((row) => ({
          id: row._id,
          name: row.name,
          contract: row.contract,
          email: row.email,
          receivedAt: row.receivedAt.toISOString(),
          processedAt: row.processedAt?.toISOString() ?? null,
          processedBy: row.processedBy ?? null,
          sentAt: row.sentAt?.toISOString() ?? null,
          receipt: row.receipt,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    requireOrigin(request);
    const identity = await requireSwAdmin(request.headers);
    if (!identity) throw new AdminError(403);
    const input = z.object({ id: z.uuid(), processed: z.boolean() }).strict().safeParse(await readBody(request));
    if (!input.success) return Response.json({ error: "Ungültige Eingabe." }, { status: 400 });
    const db = await getSwDatabase();
    const result = await db.collection<Withdrawal>(SW_COLLECTIONS.withdrawals).updateOne(
      { _id: input.data.id },
      input.data.processed
        ? { $set: { processedAt: new Date(), processedBy: identity.principal.name } }
        : { $unset: { processedAt: "", processedBy: "" } },
    );
    if (!result.matchedCount) return Response.json({ error: "Widerruf nicht gefunden." }, { status: 404 });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
