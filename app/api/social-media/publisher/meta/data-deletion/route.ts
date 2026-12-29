import { NextResponse } from "next/server";
import { getPublicAppBaseUrl } from "@/lib/social-publisher-auth";
import { getSocialDeletionLogsCollection } from "@/lib/social-publisher-db";
import {
  extractSignedRequestFromRequest,
  getAllMetaWebhookSecrets,
  handleMetaDataDeletion,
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

    const baseUrl = getPublicAppBaseUrl(request);
    const result = await handleMetaDataDeletion(metaUserId, baseUrl);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[social-publisher] Data deletion callback error:", err);
    return NextResponse.json(
      { message: "Interner Serverfehler." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (!code) {
    const baseUrl = getPublicAppBaseUrl(request);
    return NextResponse.json({
      status: "ok",
      instructionsUrl: `${baseUrl}/datenschutz/social-media-loeschung`,
    });
  }

  const logsCol = await getSocialDeletionLogsCollection();
  const entry = await logsCol.findOne(
    { confirmationCode: code },
    {
      projection: {
        confirmationCode: 1,
        status: 1,
        requestedAt: 1,
        completedAt: 1,
      },
    },
  );

  if (!entry) {
    return NextResponse.json({ found: false }, { status: 404 });
  }

  return NextResponse.json({
    found: true,
    confirmationCode: entry.confirmationCode,
    status: entry.status,
    requestedAt: entry.requestedAt,
    completedAt: entry.completedAt,
  });
}
