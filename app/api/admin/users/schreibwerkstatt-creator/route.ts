export const runtime = "nodejs";
import { NextResponse } from "next/server";
import { getUsersCollection } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/server-auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { ensureSwUser } from "@/lib/schreibwerkstatt/auth";
import { auditAdmin } from "@/lib/schreibwerkstatt/db/admin-identity";

type Payload = {
  targetUsername?: string;
  enabled?: boolean;
};

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json(
        { message: "Kein Zugriff. Nur Admins dürfen die Kurserstellung freischalten." },
        { status: 403 },
      );
    }

    const body = (await request.json()) as Payload;
    const targetUsername = body.targetUsername?.trim();
    const enabled = body.enabled;

    if (!targetUsername || typeof enabled !== "boolean") {
      return NextResponse.json(
        { message: "Benutzername und Freischaltstatus (enabled) erforderlich." },
        { status: 400 },
      );
    }

    const users = await getUsersCollection();
    const target = await users.findOne(
      { username: targetUsername },
      {
        projection: {
          _id: 1,
          username: 1,
          email: 1,
          role: 1,
          displayName: 1,
          profileSlug: 1,
          status: 1,
          "profile.ueberMich": 1,
        },
      },
    );

    if (!target) {
      return NextResponse.json(
        { message: "Benutzer nicht gefunden." },
        { status: 404 },
      );
    }

    if (target.role === "ADMIN" || target.role === "SUPERADMIN") {
      return NextResponse.json(
        { message: "Admins haben die Kurserstellung automatisch freigeschaltet." },
        { status: 400 },
      );
    }

    await users.updateOne(
      { _id: target._id },
      { $set: { schreibwerkstattCreator: enabled } },
    );

    const swDb = await getSwDatabase();
    const rawBio = target.profile?.ueberMich;
    const bio = typeof rawBio === "string" ? rawBio : (rawBio?.value ?? "");
    const swTarget = await ensureSwUser(
      swDb,
      {
        username: target.username,
        email: target.email,
        role: target.role,
        userId: target._id.toString(),
      },
      {
        displayName: target.displayName,
        profileSlug: target.profileSlug,
        status: target.status,
        schreibwerkstattCreator: enabled,
        bio,
      },
    );

    const swAdmin = await ensureSwUser(swDb, admin);
    await auditAdmin(
      swDb,
      swAdmin._id,
      enabled ? "user.creator.grant" : "user.creator.revoke",
      swTarget._id,
      `Freischaltung über BuchArena Admin (${admin.username})`,
      { source: "bucharena-admin", targetUsername: target.username },
    );

    return NextResponse.json({
      message: enabled
        ? `Kurserstellung für „${target.username}“ wurde freigeschaltet.`
        : `Kurserstellung für „${target.username}“ wurde entzogen.`,
      schreibwerkstattCreator: enabled,
    });
  } catch {
    return NextResponse.json(
      { message: "Freischaltung konnte nicht aktualisiert werden." },
      { status: 500 },
    );
  }
}
