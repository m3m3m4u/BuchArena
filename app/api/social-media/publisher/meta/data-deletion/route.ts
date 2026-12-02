import { NextResponse } from "next/server";
import { getPublicAppBaseUrl } from "@/lib/social-publisher-auth";
import { parseMetaSignedRequest } from "@/lib/social-publisher-crypto";
import { getSocialDeletionLogsCollection } from "@/lib/social-publisher-db";
import {
  extractSignedRequestFromRequest,
  getMetaConfig,
  handleMetaDataDeletion,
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

    const baseUrl = getPublicAppBaseUrl(request);
    const result = await handleMetaDataDeletion(payload.user_id, baseUrl);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[social-publisher] Data deletion callback error:", err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Ungültige Anfrage." },
      { status: 400 },
    );
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (!code) {
    return NextResponse.json({ found: false }, { status: 400 });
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
