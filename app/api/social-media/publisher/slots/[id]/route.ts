import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { isValidSlotTime, isValidTimeZone } from "@/lib/social-publisher";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import { getSocialSlotsCollection } from "@/lib/social-publisher-db";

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
    return NextResponse.json({ message: "Ungültige Zeitslot-ID." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    weekday?: number;
    time?: string;
    timezone?: string;
    enabled?: boolean;
    label?: string;
  } | null;

  if (!body) {
    return NextResponse.json({ message: "Ungültiger Request-Body." }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (body.weekday !== undefined) {
    const weekday = Number(body.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      return NextResponse.json({ message: "Ungültiger Wochentag." }, { status: 400 });
    }
    updates.weekday = weekday;
  }
  if (body.time !== undefined) {
    const time = String(body.time).trim();
    if (!isValidSlotTime(time)) {
      return NextResponse.json({ message: "Ungültige Uhrzeit (HH:MM)." }, { status: 400 });
    }
    updates.time = time;
  }
  if (body.timezone !== undefined) {
    const timezone = String(body.timezone).trim();
    if (!isValidTimeZone(timezone)) {
      return NextResponse.json({ message: "Ungültige Zeitzone." }, { status: 400 });
    }
    updates.timezone = timezone;
  }
  if (body.enabled !== undefined) {
    updates.enabled = Boolean(body.enabled);
  }
  if (body.label !== undefined) {
    updates.label = String(body.label).trim().slice(0, 60);
  }

  const col = await getSocialSlotsCollection();
  const updated = await col.findOneAndUpdate(
    { _id: new ObjectId(id), ownerUsername: account.username },
    { $set: updates },
    { returnDocument: "after" },
  );

  if (!updated) {
    return NextResponse.json({ message: "Zeitslot nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({
    slot: {
      id: updated._id!.toString(),
      platform: updated.platform,
      accountId: updated.accountId ? updated.accountId.toString() : null,
      weekday: updated.weekday,
      time: updated.time,
      timezone: updated.timezone,
      enabled: updated.enabled,
      label: updated.label ?? "",
      createdAt: updated.createdAt,
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ message: "Ungültige Zeitslot-ID." }, { status: 400 });
  }

  const col = await getSocialSlotsCollection();
  const res = await col.deleteOne({
    _id: new ObjectId(id),
    ownerUsername: account.username,
  });

  if (res.deletedCount === 0) {
    return NextResponse.json({ message: "Zeitslot nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ message: "Zeitslot gelöscht." });
}
