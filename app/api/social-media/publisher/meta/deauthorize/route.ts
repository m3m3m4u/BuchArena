import { NextResponse } from "next/server";
import { parseMetaSignedRequest } from "@/lib/social-publisher-crypto";
import {
  extractSignedRequestFromRequest,
  getMetaConfig,
  handleMetaDeauthorize,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { appSecret } = getMetaConfig();
    if (!appSecret) {
      return NextResponse.json(
        { message: "META_APP_SECRET nicht konfiguriert." },
        { status: 500 },
      );
    }

    const signedRequest = await extractSignedRequestFromRequest(request);
    if (!signedRequest) {
      return NextResponse.json(
        { message: "signed_request fehlt." },
        { status: 400 },
      );
    }

    const payload = parseMetaSignedRequest(signedRequest, appSecret);
    if (typeof payload.user_id !== "string" || !payload.user_id) {
      return NextResponse.json(
        { message: "user_id fehlt im signed_request." },
        { status: 400 },
      );
    }

    await handleMetaDeauthorize(payload.user_id);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[social-publisher] Deauthorize callback error:", err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Ungültige Anfrage." },
      { status: 400 },
    );
  }
}
