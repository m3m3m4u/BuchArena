export const runtime = "nodejs";
import { apiError, RequestError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { getStripe } from "@/lib/schreibwerkstatt/stripe";
import { processPaymentEvent } from "@/lib/schreibwerkstatt/db/payments";

export async function POST(request: Request) {
  try {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret?.startsWith("whsec_")) throw new RequestError(503);
    const signature = request.headers.get("stripe-signature");
    if (!signature) throw new RequestError(400);
    const reader = request.body?.getReader();
    if (!reader) throw new RequestError(400);
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) { await reader.cancel(); throw new RequestError(413); }
      chunks.push(value);
    }
    const stripe = getStripe();
    let event;
    try {
      const payload = Buffer.concat(chunks);
      event = JSON.parse(payload.toString("utf8"))?.object === "v2.core.event"
        ? stripe.parseEventNotification(payload, signature, secret)
        : stripe.webhooks.constructEvent(payload, signature, secret);
    }
    catch { throw new RequestError(400); }
    await processPaymentEvent(await getSwDatabase(), stripe, event, process.env.STRIPE_MODE === "live");
    return Response.json({ received: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
