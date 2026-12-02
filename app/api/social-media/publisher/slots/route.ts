import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  DEFAULT_PUBLISHER_TIMEZONE,
  getUpcomingSlotPreviews,
  isValidSlotTime,
  isValidTimeZone,
  type SocialPlatform,
} from "@/lib/social-publisher";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  getSocialPostsCollection,
  getSocialSlotsCollection,
} from "@/lib/social-publisher-db";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const platformParam = searchParams.get("platform")?.trim() || "instagram";
  const platform: SocialPlatform =
    platformParam === "facebook" || platformParam === "youtube" ? platformParam : "instagram";
  const accountIdParam = searchParams.get("accountId")?.trim();

  const [slotsCol, postsCol] = await Promise.all([
    getSocialSlotsCollection(),
    getSocialPostsCollection(),
  ]);

  const slotDocs = await slotsCol
    .find({ ownerUsername: account.username, platform })
    .sort({ weekday: 1, time: 1 })
    .toArray();

  const occupiedFilter: Record<string, unknown> = {
    ownerUsername: account.username,
    platform,
    status: { $in: ["scheduled", "publishing"] },
    scheduledFor: { $ne: null },
  };
  if (accountIdParam && ObjectId.isValid(accountIdParam)) {
    occupiedFilter.accountId = new ObjectId(accountIdParam);
  }

  const occupiedPosts = await postsCol
    .find(occupiedFilter, { projection: { scheduledFor: 1 } })
    .toArray();

  const occupiedDates = occupiedPosts
    .map((p) => p.scheduledFor)
    .filter((d): d is Date => d instanceof Date);

  const relevantSlots = slotDocs.filter(
    (s) =>
      !accountIdParam ||
      !s.accountId ||
      s.accountId.toString() === accountIdParam,
  );

  const nextSlots = getUpcomingSlotPreviews(
    relevantSlots.map((s) => ({
      id: s._id!.toString(),
      weekday: s.weekday,
      time: s.time,
      timezone: s.timezone,
      enabled: s.enabled,
      label: s.label,
      accountId: s.accountId?.toString(),
    })),
    occupiedDates,
    new Date(),
    DEFAULT_PUBLISHER_TIMEZONE,
    5,
  );

  return NextResponse.json({
    slots: slotDocs.map((s) => ({
      id: s._id!.toString(),
      platform: s.platform,
      accountId: s.accountId ? s.accountId.toString() : null,
      weekday: s.weekday,
      time: s.time,
      timezone: s.timezone,
      enabled: s.enabled,
      label: s.label ?? "",
      createdAt: s.createdAt,
    })),
    nextSlots: nextSlots.map((n) => ({
      scheduledFor: n.scheduledFor.toISOString(),
      slotId: n.slotId ?? null,
      weekday: n.weekday,
      time: n.time,
      timezone: n.timezone,
      label: n.label ?? "",
    })),
  });
}

export async function POST(request: Request) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    platform?: string;
    accountId?: string | null;
    weekday?: number;
    time?: string;
    timezone?: string;
    label?: string;
    enabled?: boolean;
  } | null;

  if (!body) {
    return NextResponse.json({ message: "Ungültiger Request-Body." }, { status: 400 });
  }

  const weekday = Number(body.weekday);
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    return NextResponse.json({ message: "Ungültiger Wochentag (0–6)." }, { status: 400 });
  }

  const time = String(body.time ?? "").trim();
  if (!isValidSlotTime(time)) {
    return NextResponse.json(
      { message: "Ungültige Uhrzeit. Erwartetes Format: HH:MM." },
      { status: 400 },
    );
  }

  const timezone = String(body.timezone ?? DEFAULT_PUBLISHER_TIMEZONE).trim();
  if (!isValidTimeZone(timezone)) {
    return NextResponse.json({ message: "Ungültige Zeitzone." }, { status: 400 });
  }

  const platform: SocialPlatform =
    body.platform === "facebook" || body.platform === "youtube" ? body.platform : "instagram";

  let accountObjId: ObjectId | null = null;
  if (typeof body.accountId === "string" && body.accountId.trim()) {
    if (!ObjectId.isValid(body.accountId.trim())) {
      return NextResponse.json({ message: "Ungültige Konto-ID." }, { status: 400 });
    }
    accountObjId = new ObjectId(body.accountId.trim());
  }

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : "";
  const now = new Date();
  const slotsCol = await getSocialSlotsCollection();

  const doc = {
    ownerUsername: account.username,
    platform,
    accountId: accountObjId,
    weekday,
    time,
    timezone,
    enabled: body.enabled !== false,
    ...(label ? { label } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const res = await slotsCol.insertOne(doc);
  return NextResponse.json({
    slot: {
      id: res.insertedId.toString(),
      platform: doc.platform,
      accountId: doc.accountId ? doc.accountId.toString() : null,
      weekday: doc.weekday,
      time: doc.time,
      timezone: doc.timezone,
      enabled: doc.enabled,
      label: doc.label ?? "",
      createdAt: doc.createdAt,
    },
  });
}
