import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { getUsersCollection } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/buchvideo/sprecher/[id]/claim — Projekt für Sprecher reservieren oder freigeben (nur Admin) */
export async function POST(request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = body.action === "release" ? "release" : "claim";

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    const now = new Date();

    if (action === "claim") {
      if (doc.status !== "open_for_speaker") {
        return NextResponse.json(
          {
            success: false,
            error:
              doc.speakerUsername === account.username
                ? "Dieses Projekt ist bereits für dich reserviert."
                : "Dieses Projekt ist nicht mehr offen.",
          },
          { status: 409 },
        );
      }

      let speakerDisplayName =
        typeof body.speakerDisplayName === "string"
          ? body.speakerDisplayName.trim().slice(0, 120)
          : "";

      if (!speakerDisplayName) {
        try {
          const users = await getUsersCollection();
          const u = await users.findOne(
            { username: account.username },
            { projection: { "speakerProfile.name": 1, "profile.name": 1 } },
          );
          speakerDisplayName =
            u?.speakerProfile?.name?.value?.trim() ||
            u?.profile?.name?.value?.trim() ||
            account.username;
        } catch {
          speakerDisplayName = account.username;
        }
      }

      const claimed = await col.findOneAndUpdate(
        { _id: oid, status: "open_for_speaker" },
        {
          $set: {
            speakerUsername: account.username,
            speakerDisplayName,
            claimedAt: now,
            status: "speaker_claimed",
            updatedAt: now,
          },
        },
        { returnDocument: "after" },
      );

      if (!claimed) {
        return NextResponse.json(
          {
            success: false,
            error: "Das Projekt wurde gerade von jemand anderem übernommen.",
          },
          { status: 409 },
        );
      }

      return NextResponse.json({
        success: true,
        project: serializeBuchvideoProject(claimed),
      });
    }

    // release
    const released = await col.findOneAndUpdate(
      { _id: oid },
      {
        $unset: { speakerUsername: "", speakerDisplayName: "", claimedAt: "" },
        $set: { status: "open_for_speaker", updatedAt: now },
      },
      { returnDocument: "after" },
    );

    return NextResponse.json({
      success: true,
      project: released ? serializeBuchvideoProject(released) : null,
    });
  } catch (err) {
    console.error("[buchvideo/sprecher/[id]/claim POST]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
