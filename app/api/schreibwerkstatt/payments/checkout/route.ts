export const runtime = "nodejs";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { apiError, requireOrigin, requireUser, readBody, RequestError } from "@/lib/schreibwerkstatt/api";
import { checkoutInputSchema } from "@/lib/schreibwerkstatt/domain/payments";
import { referralToken } from "@/lib/schreibwerkstatt/domain/affiliates";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { createCheckout } from "@/lib/schreibwerkstatt/db/payments";
import { getStripe, stripePaymentsAvailable } from "@/lib/schreibwerkstatt/stripe";

export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    if (!stripePaymentsAvailable()) throw new RequestError(503);
    const parsed = checkoutInputSchema.safeParse(await readBody(request, 2048));
    if (!parsed.success) throw new RequestError(400);
    const checkout = await createCheckout(
      await getSwDatabase(),
      user._id,
      parsed.data,
      getStripe(),
      siteOrigin(),
      process.env.STRIPE_MODE === "live",
      referralToken(request.headers),
    );
    return Response.json(checkout, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
