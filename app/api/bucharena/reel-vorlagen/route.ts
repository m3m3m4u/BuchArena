import { NextResponse } from "next/server";
import { getBucharenaReelVorlagenCollection } from "@/lib/bucharena-db";
import { getServerAccount } from "@/lib/server-auth";
import {
  computeReelContentHash,
  getReelAuthorLabel,
  sanitizeReelImageDataUrl,
} from "@/lib/reel-types";

export const runtime = "nodejs";

function serializeVorlageSummary(doc: Record<string, unknown>) {
  const rv = doc.renderedVideo as Record<string, unknown> | undefined;
  return {
    ...doc,
    _id: String(doc._id),
    renderedVideo: rv
      ? {
          status: rv.status,
          storageKey: rv.storageKey,
          fileName: rv.fileName,
          sizeBytes: rv.sizeBytes,
          durationSec: rv.durationSec,
          musikTrackId: rv.musikTrackId ?? null,
          contentHash: rv.contentHash,
          error: rv.error,
          renderedAt:
            rv.renderedAt instanceof Date
              ? rv.renderedAt.toISOString()
              : rv.renderedAt
                ? String(rv.renderedAt)
                : undefined,
        }
      : undefined,
  };
}

/** GET — eigene Reel-Vorlagen auflisten */
export async function GET() {
  try {
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json({ success: false, error: "Nicht eingeloggt" }, { status: 401 });
    }

    const col = await getBucharenaReelVorlagenCollection();
    const docs = await col
      .find({ username: account.username })
      .sort({ updatedAt: -1 })
      .project({ coverImg: 0, autorImg: 0 })
      .toArray();

    return NextResponse.json({
      success: true,
      vorlagen: docs.map((d) => serializeVorlageSummary(d as unknown as Record<string, unknown>)),
    });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}

/** POST — neue Reel-Vorlage anlegen */
export async function POST(request: Request) {
  try {
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json({ success: false, error: "Nicht eingeloggt" }, { status: 401 });
    }

    const body = await request.json();
    if (!String(body.buchtitel ?? "").trim()) {
      return NextResponse.json({ success: false, error: "Buchtitel ist erforderlich" }, { status: 400 });
    }

    const col = await getBucharenaReelVorlagenCollection();
    const count = await col.countDocuments({ username: account.username });
    if (count >= 50) {
      return NextResponse.json({ success: false, error: "Maximal 50 Vorlagen pro Benutzer" }, { status: 400 });
    }

    const now = new Date();
    const coverImg = sanitizeReelImageDataUrl(body.coverImg);
    const autorImg = sanitizeReelImageDataUrl(body.autorImg);
    const musikTrackId =
      typeof body.musikTrackId === "string" && body.musikTrackId.trim()
        ? body.musikTrackId.trim().slice(0, 64)
        : null;

    const doc = {
      username: account.username,
      buchtitel: String(body.buchtitel ?? "").slice(0, 200),
      untertitel: String(body.untertitel ?? "").slice(0, 300),
      autorName: String(body.autorName ?? "").slice(0, 200),
      geschlecht: getReelAuthorLabel(String(body.geschlecht ?? "Autorin")).slice(0, 50),
      erscheinungsjahr: String(body.erscheinungsjahr ?? "").slice(0, 20),
      genre: String(body.genre ?? "").slice(0, 120),
      verlag: String(body.verlag ?? "").slice(0, 200),
      coverDesign: String(body.coverDesign ?? "").slice(0, 200),
      hintergrund: String(body.hintergrund ?? "").slice(0, 500),
      hauptfigur: String(body.hauptfigur ?? "").slice(0, 300),
      thema: String(body.thema ?? "").slice(0, 250),
      inhalte: String(body.inhalte ?? "").slice(0, 500),
      autorHerkunft: String(body.autorHerkunft ?? "").slice(0, 200),
      autorBeruf: String(body.autorBeruf ?? "").slice(0, 300),
      autorStil: String(body.autorStil ?? "").slice(0, 300),
      notiz: String(body.notiz ?? "").slice(0, 2000),
      beschreibung: String(body.beschreibung ?? "").slice(0, 2000),
      instagram: String(body.instagram ?? "").slice(0, 120),
      musikTrackId,
      coverImg,
      autorImg,
      createdAt: now,
      updatedAt: now,
    };

    const contentHash = computeReelContentHash(doc, musikTrackId);
    const result = await col.insertOne({ ...doc, contentHash });
    return NextResponse.json(
      { success: true, id: result.insertedId.toHexString(), contentHash },
      { status: 201 },
    );
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}
