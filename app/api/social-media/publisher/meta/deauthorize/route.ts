import { NextResponse } from "next/server";
import {
  extractSignedRequestFromRequest,
  getAllMetaWebhookSecrets,
  handleMetaDeauthorize,
  verifyMetaSignedRequestAnySecret,
} from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (getAllMetaWebhookSecrets().length === 0) {
      return NextResponse.json(
        { message: "INSTAGRAM_APP_SECRET oder META_APP_SECRET nicht konfiguriert." },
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

    let payload;
    try {
      payload = verifyMetaSignedRequestAnySecret(signedRequest);
    } catch {
      return NextResponse.json({ message: "Ungültiger signed_request." }, { status: 400 });
    }
    const metaUserId =
      payload.user_id !== undefined && payload.user_id !== null
        ? String(payload.user_id).trim()
        : "";
    if (!metaUserId) {
      return NextResponse.json(
        { message: "user_id fehlt im signed_request." },
        { status: 400 },
      );
    }

    await handleMetaDeauthorize(metaUserId);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[social-publisher] Deauthorize callback error:", err);
    return NextResponse.json(
      { message: "Interner Serverfehler." },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok" });
}
