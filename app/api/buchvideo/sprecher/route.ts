import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

/** GET /api/buchvideo/sprecher — Liste aller Buchvideo-Projekte für den neuen Sprecher-Bereich (nur Admin) */
export async function GET(request: Request) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const filterParam = searchParams.get("filter") || "offen";

    const query: Record<string, unknown> = {
      status: { $ne: "draft" },
    };

    if (filterParam === "offen") {
      query.status = "open_for_speaker";
    } else if (filterParam === "meine") {
      query.speakerUsername = account.username;
    } else if (filterParam === "fertig") {
      query.status = {
        $in: ["audio_ready", "rendering", "rendered", "published"],
      };
    }

    const col = await getBuchvideoProjectsCollection();
    const docs = await col.find(query).sort({ updatedAt: -1 }).limit(150).toArray();

    return NextResponse.json({
      success: true,
      projects: docs.map(serializeBuchvideoProject),
    });
  } catch (err) {
    console.error("[buchvideo/sprecher GET]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
