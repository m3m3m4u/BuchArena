import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  enrichAndSerializePosts,
  getSocialPostsCollection,
} from "@/lib/social-publisher-db";
import { publishSocialPost } from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ message: "Ungültige Beitrags-ID." }, { status: 400 });
  }

  const postsCol = await getSocialPostsCollection();
  const existing = await postsCol.findOne({
    _id: new ObjectId(id),
    ownerUsername: account.username,
  });

  if (!existing) {
    return NextResponse.json({ message: "Beitrag nicht gefunden." }, { status: 404 });
  }

  const baseUrl = getPublicAppBaseUrl(request);
  const result = await publishSocialPost(id, baseUrl);
  const refreshed = await postsCol.findOne({ _id: new ObjectId(id) });
  const [serialized] = refreshed
    ? await enrichAndSerializePosts(account.username, [refreshed])
    : [];

  if (!result.ok) {
    return NextResponse.json(
      { message: result.error, post: serialized ?? null },
      { status: 502 },
    );
  }

  return NextResponse.json({
    message: result.post.platform === "youtube"
        ? "Video an YouTube übertragen. Verarbeitung und Sichtbarkeit in YouTube Studio prüfen."
        : result.post.status === "publishing"
      ? "Facebook verarbeitet das Reel. Der Status wird automatisch aktualisiert."
      : "Beitrag erfolgreich veröffentlicht.",
    post: serialized,
  });
}
