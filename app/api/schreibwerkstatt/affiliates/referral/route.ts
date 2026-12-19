export const runtime = "nodejs";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { NextRequest, NextResponse } from "next/server";
import { apiError, readBody, requireOrigin, RequestError } from "@/lib/schreibwerkstatt/api";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { AFFILIATE_COOKIE, referralConsentSchema, referralToken } from "@/lib/schreibwerkstatt/domain/affiliates";
import { acceptReferral, referralHash } from "@/lib/schreibwerkstatt/db/affiliates";

export async function POST(request: NextRequest) {
  try {
    requireOrigin(request);
    const input = referralConsentSchema.safeParse(await readBody(request, 1024));
    if (!input.success) throw new RequestError(400);
    // Existing accounts cannot be retroactively assigned to an affiliate.
    if (await currentUser(request.headers)) throw new RequestError(403);
    const result = await acceptReferral(await getSwDatabase(), input.data.code, referralToken(request.headers));
    const response = NextResponse.json({ accepted: true }, { headers: { "Cache-Control": "private, no-store" } });
    response.cookies.set(AFFILIATE_COOKIE, result.token, { httpOnly: true, secure: siteOrigin().startsWith("https:"), sameSite: "lax", path: "/", expires: result.expiresAt });
    return response;
  } catch (error) { return apiError(error); }
}
export async function DELETE(request: NextRequest) {
  try {
    requireOrigin(request);
    const token = referralToken(request.headers);
    if (token) await (await getSwDatabase()).collection<{ _id: string }>("sw_affiliate_visits").deleteOne({ _id: referralHash(token) });
    const response = NextResponse.json({ removed: true }, { headers: { "Cache-Control": "private, no-store" } });
    response.cookies.set(AFFILIATE_COOKIE, "", { httpOnly: true, secure: siteOrigin().startsWith("https:"), sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  } catch (error) { return apiError(error); }
}
