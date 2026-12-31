import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  computeNextAvailableSlot,
  DEFAULT_PUBLISHER_TIMEZONE,
  validateInstagramPostInput,
  type InstagramPostDraftInput,
} from "@/lib/social-publisher";
import { getPublicAppBaseUrl, requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  enrichAndSerializePosts,
  findCollaboratorDayConflicts,
  getSocialAccountsCollection,
  getSocialMediaCollection,
  getSocialPostsCollection,
  getSocialSlotsCollection,
  type SocialPostDoc,
} from "@/lib/social-publisher-db";
import { publishSocialPost } from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status")?.trim();

  const postsCol = await getSocialPostsCollection();
  const filter: Record<string, unknown> = { ownerUsername: account.username, platform: { $in: ["instagram", "facebook", "youtube"] } };
  const requestedPlatform = searchParams.get("platform");
  if (requestedPlatform === "youtube" || requestedPlatform === "facebook" || requestedPlatform === "instagram") filter.platform = requestedPlatform;
  if (statusFilter && statusFilter !== "all") {
    filter.status = statusFilter;
  }

  const docs = await postsCol
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();

  const posts = await enrichAndSerializePosts(account.username, docs);
  return NextResponse.json({ posts });
}

export async function POST(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as InstagramPostDraftInput | null;
  if (!body || (body.platform !== undefined && body.platform !== "instagram" && body.platform !== "facebook" && body.platform !== "youtube")) {
    return NextResponse.json({ message: "Ungültiger Request-Body." }, { status: 400 });
  }

  const now = new Date();
  const platform = body.platform ?? "instagram";
  const validation = validateInstagramPostInput(body, now);
  if (!validation.ok) {
    return NextResponse.json({ message: validation.error }, { status: 400 });
  }
  const data = validation.data;

  if (!ObjectId.isValid(data.accountId)) {
    return NextResponse.json({ message: "Ungültige Konto-ID." }, { status: 400 });
  }
  const accountObjId = new ObjectId(data.accountId);

  const [accountsCol, mediaCol, slotsCol, postsCol] = await Promise.all([
    getSocialAccountsCollection(),
    getSocialMediaCollection(),
    getSocialSlotsCollection(),
    getSocialPostsCollection(),
  ]);

  const targetAccount = await accountsCol.findOne({
    _id: accountObjId,
    ownerUsername: account.username,
    platform,
  });
  if (!targetAccount) {
    return NextResponse.json(
      { message: "Das gewählte Konto wurde nicht gefunden." },
      { status: 404 },
    );
  }
  if (!data.saveAsDraft && targetAccount.status !== "active") {
    return NextResponse.json(
      { message: "Dieses Konto muss zuerst neu verbunden werden." },
      { status: 400 },
    );
  }

  const requestedMediaIds: ObjectId[] = [];
  for (const item of data.items) {
    if (!ObjectId.isValid(item.mediaId)) {
      return NextResponse.json({ message: "Ungültige Medien-ID." }, { status: 400 });
    }
    requestedMediaIds.push(new ObjectId(item.mediaId));
  }
  if (data.coverMediaId) {
    if (!ObjectId.isValid(data.coverMediaId)) {
      return NextResponse.json({ message: "Ungültige Cover-Medien-ID." }, { status: 400 });
    }
    requestedMediaIds.push(new ObjectId(data.coverMediaId));
  }

  const mediaDocs = await mediaCol
    .find({ _id: { $in: requestedMediaIds }, ownerUsername: account.username })
    .toArray();
  const mediaMap = new Map(mediaDocs.map((m) => [m._id!.toString(), m]));

  for (const item of data.items) {
    const doc = mediaMap.get(item.mediaId);
    if (!doc) {
      return NextResponse.json(
        { message: "Eine ausgewählte Mediendatei wurde nicht gefunden." },
        { status: 404 },
      );
    }
    if (doc.kind !== item.kind) {
      return NextResponse.json(
        { message: `Medientyp von "${doc.originalName}" passt nicht zum gewählten Format.` },
        { status: 400 },
      );
    }
  }

  if (data.coverMediaId) {
    const coverDoc = mediaMap.get(data.coverMediaId);
    if (!coverDoc || coverDoc.kind !== "image") {
      return NextResponse.json(
        { message: "Das Reel-Cover muss ein JPG- oder PNG-Bild sein." },
        { status: 400 },
      );
    }
  }

  let status: SocialPostDoc["status"] = "draft";
  let scheduledFor: Date | null = null;
  let slotId: ObjectId | null = null;

  if (!data.saveAsDraft) {
    if (data.scheduleMode === "slot") {
      const slotDocs = await slotsCol
        .find({
          ownerUsername: account.username,
          platform,
          enabled: true,
        })
        .toArray();

      const relevantSlots = slotDocs.filter(
        (s) => !s.accountId || s.accountId.toString() === accountObjId.toString(),
      );

      const occupiedPosts = await postsCol
        .find(
          {
            ownerUsername: account.username,
            platform,
            accountId: accountObjId,
            status: { $in: ["scheduled", "publishing"] },
            scheduledFor: { $ne: null },
          },
          { projection: { scheduledFor: 1 } },
        )
        .toArray();
      const occupiedDates = occupiedPosts
        .map((p) => p.scheduledFor)
        .filter((d): d is Date => d instanceof Date);

      const nextSlot = computeNextAvailableSlot(
        relevantSlots.map((s) => ({
          id: s._id!.toString(),
          weekday: s.weekday,
          time: s.time,
          timezone: s.timezone,
          enabled: s.enabled,
          label: s.label,
        })),
        occupiedDates,
        now,
        data.timezone || DEFAULT_PUBLISHER_TIMEZONE,
      );

      if (!nextSlot) {
        return NextResponse.json(
          {
            message:
              "Kein aktiver Zeitslot gefunden. Bitte lege zuerst im Tab „Zeitslots“ mindestens einen wöchentlichen Zeitslot an.",
          },
          { status: 400 },
        );
      }

      status = "scheduled";
      scheduledFor = nextSlot.scheduledFor;
      slotId = nextSlot.slotId && ObjectId.isValid(nextSlot.slotId) ? new ObjectId(nextSlot.slotId) : null;
    } else if (data.scheduleMode === "scheduled") {
      status = "scheduled";
      scheduledFor = data.scheduledFor ?? null;
    } else {
      // Sofort posten
      status = "scheduled";
      scheduledFor = now;
    }
  }

  if (!data.saveAsDraft && scheduledFor && data.collaborators.length > 0) {
    const conflicts = await findCollaboratorDayConflicts(
      account.username,
      data.collaborators,
      scheduledFor,
      data.timezone || DEFAULT_PUBLISHER_TIMEZONE,
    );
    if (conflicts.length > 0) {
      return NextResponse.json(
        {
          message: `Gestoppt: ${conflicts.map((c) => `@${c}`).join(", ")} ist an diesem Tag bereits als Collabpartner eingeplant (max. 1× pro Tag).`,
        },
        { status: 409 },
      );
    }
  }

  const postDoc: SocialPostDoc = {
    ownerUsername: account.username,
    platform,
    accountId: accountObjId,
    format: data.format,
    items: data.items.map((item) => ({
      mediaId: new ObjectId(item.mediaId),
      kind: item.kind,
      ...(item.altText ? { altText: item.altText } : {}),
    })),
    caption: data.caption,
    ...(data.youtube && { youtube: data.youtube }),
    collaborators: data.collaborators,
    isAiGenerated: data.isAiGenerated,
    ...(data.firstComment ? { firstComment: data.firstComment } : {}),
    shareToFeed: data.shareToFeed,
    ...(data.coverMediaId ? { coverMediaId: new ObjectId(data.coverMediaId) } : {}),
    ...(data.thumbOffsetMs !== undefined ? { thumbOffsetMs: data.thumbOffsetMs } : {}),
    scheduleMode: data.scheduleMode,
    scheduledFor,
    slotId,
    timezone: data.timezone,
    status,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };

  const insertRes = await postsCol.insertOne(postDoc);
  const insertedId = insertRes.insertedId.toString();

  if (!data.saveAsDraft && data.scheduleMode === "now") {
    const baseUrl = getPublicAppBaseUrl(request);
    const publishRes = await publishSocialPost(insertedId, baseUrl);
    const refreshed = await postsCol.findOne({ _id: insertRes.insertedId });
    const [serialized] = refreshed
      ? await enrichAndSerializePosts(account.username, [refreshed])
      : [];

    if (!publishRes.ok) {
      return NextResponse.json(
        {
          message: publishRes.error,
          post: serialized ?? null,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      message: publishRes.post.platform === "youtube"
        ? "Video an YouTube übertragen. Verarbeitung und Sichtbarkeit in YouTube Studio prüfen."
        : publishRes.post.status === "publishing"
        ? "Facebook verarbeitet das Reel. Der Status wird automatisch aktualisiert."
        : "Beitrag erfolgreich veröffentlicht.",
      post: serialized,
    });
  }

  const [serialized] = await enrichAndSerializePosts(account.username, [
    { ...postDoc, _id: insertRes.insertedId },
  ]);

  return NextResponse.json({
    message: data.saveAsDraft
      ? "Entwurf gespeichert."
      : data.scheduleMode === "slot"
        ? "Beitrag für den nächsten freien Zeitslot eingereiht."
        : "Beitrag terminiert.",
    post: serialized,
  });
}
