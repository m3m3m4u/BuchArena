export const runtime = "nodejs";
import { after } from "next/server";
import { apiError, requireOrigin } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { receiveWithdrawal, withdrawalInput, WithdrawalConflict, WithdrawalLimit } from "@/lib/schreibwerkstatt/db/withdrawals";
import { sendWithdrawalReceipts, withdrawalMailEnabled } from "@/lib/schreibwerkstatt/withdrawal-mail";
import { legalDetails } from "@/lib/schreibwerkstatt/site-legal";

export async function POST(request: Request) {
  const errorResponse = (status: number) => new Response("Bitte erneut versuchen oder per E-Mail widerrufen: " + legalDetails().email,
    { status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });
  try {
    requireOrigin(request);
    if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return errorResponse(415);
    const reader = request.body?.getReader();
    if (!reader) return errorResponse(400);
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 8192) { await reader.cancel(); return errorResponse(413); }
      chunks.push(value);
    }
    const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
    const parsed = withdrawalInput.safeParse({ ...Object.fromEntries(form), email: (form.get("email") ?? "").trim() });
    if (!parsed.success) return errorResponse(400);
    // Keep an already-issued form usable if mail configuration changes before it is sent.
    const header = process.env.AUTH_TRUSTED_IP_HEADER;
    const ip = header ? request.headers.get(header)?.split(",")[0]?.trim() ?? "" : "";
    const receipt = await receiveWithdrawal(await getSwDatabase(), parsed.data, ip);
    if (parsed.data.email && withdrawalMailEnabled()) after(sendWithdrawalReceipts);
    return new Response(receipt, { headers: { "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="bucharena-schreibwerkstatt-widerruf-' + parsed.data.requestId + '.txt"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    if (error instanceof WithdrawalConflict) return errorResponse(409);
    if (error instanceof WithdrawalLimit) return errorResponse(429);
    return apiError(error);
  }
}
