import { NextResponse } from "next/server";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  getSocialMediaCollection,
  serializeMediaAsset,
} from "@/lib/social-publisher-db";

export const runtime = "nodejs";

export async function GET() {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const col = await getSocialMediaCollection();
  const docs = await col
    .find({ ownerUsername: account.username })
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray();

  const totalBytes = docs.reduce((sum, item) => sum + (item.size || 0), 0);

  return NextResponse.json({
    media: docs.map(serializeMediaAsset),
    storage: {
      totalBytes,
      fileCount: docs.length,
    },
  });
}
