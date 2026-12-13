import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { getBuchvideoSpeaker, isBuchvideoAdmin } from "@/lib/buchvideo-access";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/buchvideo/sprecher/[id]/claim — Projekt reservieren oder zurückgeben */
export async function POST(request: Request, context: RouteContext) {
  try {
    const account = await getBuchvideoSpeaker();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Du brauchst ein Sprecherprofil mit Namen." },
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

      const claimed = await col.findOneAndUpdate(
        { _id: oid, status: "open_for_speaker" },
        {
          $set: {
            speakerUsername: account.username,
            speakerDisplayName: account.speakerName,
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

    if (doc.status !== "speaker_claimed" ||
      (doc.speakerUsername !== account.username && !isBuchvideoAdmin(account)) ||
      doc.slideAudios?.slice(0, 4).some(Boolean)) {
      return NextResponse.json({ success: false, error: "Nur eine Reservierung ohne Aufnahmen kann zurückgegeben werden." }, { status: 409 });
    }
    const released = await col.findOneAndUpdate(
      { _id: oid, status: doc.status, speakerUsername: doc.speakerUsername, updatedAt: doc.updatedAt },
      {
        $unset: { speakerUsername: "", speakerDisplayName: "", claimedAt: "" },
        $set: { status: "open_for_speaker", updatedAt: now },
      },
      { returnDocument: "after" },
    );

    if (!released) return NextResponse.json({ success: false, error: "Die Reservierung wurde inzwischen geändert." }, { status: 409 });
    return NextResponse.json({
      success: true,
      project: serializeBuchvideoProject(released),
    });
  } catch (err) {
    console.error("[buchvideo/sprecher/[id]/claim POST]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
