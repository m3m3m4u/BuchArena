import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  IG_CAPTION_MAX,
  IG_FIRST_COMMENT_MAX,
  IG_MAX_COLLABORATORS,
  normalizeCollaborators,
} from "@/lib/social-publisher";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  deleteWebdavAssetSafe,
  enrichAndSerializePosts,
  getSocialMediaCollection,
  getSocialPostsCollection,
} from "@/lib/social-publisher-db";

export const runtime = "nodejs";

export async function PATCH(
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
  if (existing.status === "publishing" || existing.status === "published") {
    return NextResponse.json(
      { message: "Veröffentlichte oder laufende Beiträge können nicht mehr bearbeitet werden." },
      { status: 409 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    action?: "cancel";
    caption?: string;
    collaborators?: string[] | string;
    isAiGenerated?: boolean;
    firstComment?: string;
    shareToFeed?: boolean;
    scheduledFor?: string;
  } | null;

  if (!body) {
    return NextResponse.json({ message: "Ungültiger Request-Body." }, { status: 400 });
  }

  if (body.action === "cancel") {
    const updated = await postsCol.findOneAndUpdate(
      { _id: existing._id, ownerUsername: account.username, status: "scheduled" },
      {
        $set: {
          status: "cancelled",
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );
    if (!updated) {
      return NextResponse.json({ message: "Keine aktive Planung vorhanden." }, { status: 409 });
    }
    const [serialized] = await enrichAndSerializePosts(account.username, [updated]);
    return NextResponse.json({ message: "Planung abgebrochen.", post: serialized });
  }

  if (existing.platform !== "instagram" && (
    body.collaborators !== undefined || body.isAiGenerated !== undefined ||
    body.firstComment !== undefined || body.shareToFeed !== undefined
  )) {
    return NextResponse.json({ message: "Diese Optionen sind nur für Instagram verfügbar." }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (typeof body.caption === "string") {
    const caption = body.caption.trim();
    if (existing.platform === "youtube" && (/[<>]/.test(caption) || Buffer.byteLength(caption) > 5000)) {
      return NextResponse.json({ message: "Ungültige YouTube-Beschreibung." }, { status: 400 });
    }
    if (caption.length > IG_CAPTION_MAX) {
      return NextResponse.json(
        { message: `Die Caption darf maximal ${IG_CAPTION_MAX} Zeichen enthalten.` },
        { status: 400 },
      );
    }
    updates.caption = caption;
  }

  if (body.collaborators !== undefined) {
    const { collaborators, invalid } = normalizeCollaborators(body.collaborators);
    if (invalid.length > 0) {
      return NextResponse.json(
        { message: `Ungültige Collabpartner: ${invalid.join(", ")}` },
        { status: 400 },
      );
    }
    if (collaborators.length > IG_MAX_COLLABORATORS) {
      return NextResponse.json(
        { message: `Maximal ${IG_MAX_COLLABORATORS} Collabpartner erlaubt.` },
        { status: 400 },
      );
    }
    updates.collaborators = collaborators;
  }

  if (typeof body.isAiGenerated === "boolean") {
    updates.isAiGenerated = body.isAiGenerated;
  }

  if (typeof body.firstComment === "string") {
    const fc = body.firstComment.trim();
    if (fc.length > IG_FIRST_COMMENT_MAX) {
      return NextResponse.json(
        { message: `Der erste Kommentar darf maximal ${IG_FIRST_COMMENT_MAX} Zeichen enthalten.` },
        { status: 400 },
      );
    }
    updates.firstComment = fc || undefined;
  }

  if (typeof body.shareToFeed === "boolean" && existing.format === "reel") {
    updates.shareToFeed = body.shareToFeed;
  }

  if (typeof body.scheduledFor === "string" && body.scheduledFor.trim()) {
    const date = new Date(body.scheduledFor);
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now() + 30_000) {
      return NextResponse.json(
        { message: "Der Terminierungszeitpunkt muss in der Zukunft liegen." },
        { status: 400 },
      );
    }
    updates.scheduleMode = "scheduled";
    updates.scheduledFor = date;
    updates.status = "scheduled";
    updates.errorMessage = null;
  }

  const updated = await postsCol.findOneAndUpdate(
    { _id: existing._id, ownerUsername: account.username, status: existing.status },
    { $set: updates },
    { returnDocument: "after" },
  );

  if (!updated) {
    return NextResponse.json({ message: "Der Beitragsstatus hat sich geändert. Bitte versuche es erneut." }, { status: 409 });
  }
  const [serialized] = await enrichAndSerializePosts(account.username, [updated]);

  return NextResponse.json({ message: "Beitrag aktualisiert.", post: serialized });
}

export async function DELETE(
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

  const { searchParams } = new URL(request.url);
  const deleteMedia = searchParams.get("deleteMedia") === "1";

  const postsCol = await getSocialPostsCollection();
  const existing = await postsCol.findOne({
    _id: new ObjectId(id),
    ownerUsername: account.username,
  });

  if (!existing) {
    return NextResponse.json({ message: "Beitrag nicht gefunden." }, { status: 404 });
  }
  if (existing.status === "publishing") {
    return NextResponse.json(
      { message: "Beitrag wird gerade veröffentlicht und kann aktuell nicht gelöscht werden." },
      { status: 409 },
    );
  }

  await postsCol.deleteOne({ _id: existing._id, ownerUsername: account.username });

  if (deleteMedia) {
    const candidateIds = existing.items.map((i) => i.mediaId);
    if (existing.coverMediaId) candidateIds.push(existing.coverMediaId);

    const mediaCol = await getSocialMediaCollection();
    for (const mediaId of candidateIds) {
      const stillUsed = await postsCol.countDocuments({
        ownerUsername: account.username,
        $or: [{ "items.mediaId": mediaId }, { coverMediaId: mediaId }],
      });
      if (stillUsed === 0) {
        const asset = await mediaCol.findOne({
          _id: mediaId,
          ownerUsername: account.username,
        });
        if (asset) {
          await deleteWebdavAssetSafe(asset.remotePath);
          await mediaCol.deleteOne({ _id: mediaId, ownerUsername: account.username });
        }
      }
    }
  }

  return NextResponse.json({ message: "Beitrag gelöscht." });
}
