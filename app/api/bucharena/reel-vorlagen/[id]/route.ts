import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  getBucharenaReelVorlagenCollection,
  getBucharenaSubmissionsCollection,
  toObjectId,
} from "@/lib/bucharena-db";
import { getServerAccount } from "@/lib/server-auth";
import {
  computeReelContentHash,
  getReelAuthorLabel,
  sanitizeReelImageDataUrl,
} from "@/lib/reel-types";
import { deleteReelVideoAsset } from "@/lib/reel-video-storage";

export const runtime = "nodejs";

function serializeVorlage(doc: Record<string, unknown>) {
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

/** GET — einzelne Reel-Vorlage laden */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json({ success: false, error: "Nicht eingeloggt" }, { status: 401 });
    }
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Ungültige ID" }, { status: 400 });
    }

    const col = await getBucharenaReelVorlagenCollection();
    const isAdmin = account.role === "ADMIN" || account.role === "SUPERADMIN";
    const query = isAdmin ? { _id: toObjectId(id) } : { _id: toObjectId(id), username: account.username };
    const vorlage = await col.findOne(query);
    if (!vorlage) {
      return NextResponse.json({ success: false, error: "Nicht gefunden" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      vorlage: serializeVorlage(vorlage as unknown as Record<string, unknown>),
    });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}

/** PUT — Reel-Vorlage aktualisieren */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json({ success: false, error: "Nicht eingeloggt" }, { status: 401 });
    }
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Ungültige ID" }, { status: 400 });
    }

    const body = await request.json();

    const col = await getBucharenaReelVorlagenCollection();
    const existing = await col.findOne({ _id: toObjectId(id), username: account.username });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Nicht gefunden" }, { status: 404 });
    }

    const musikTrackId =
      body.musikTrackId === null
        ? null
        : typeof body.musikTrackId === "string" && body.musikTrackId.trim()
          ? body.musikTrackId.trim().slice(0, 64)
          : existing.musikTrackId ?? null;

    const coverImg =
      body.coverImg === null
        ? undefined
        : body.coverImg !== undefined
          ? sanitizeReelImageDataUrl(body.coverImg, existing.coverImg)
          : existing.coverImg;

    const autorImg =
      body.autorImg === null
        ? undefined
        : body.autorImg !== undefined
          ? sanitizeReelImageDataUrl(body.autorImg, existing.autorImg)
          : existing.autorImg;

    const now = new Date();
    const update: Record<string, unknown> = {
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
      instagram: String(body.instagram ?? existing.instagram ?? "").slice(0, 120),
      musikTrackId,
      updatedAt: now,
    };

    const setFields: Record<string, unknown> = { ...update };
    const unsetFields: Record<string, ""> = {};

    if (body.coverImg === null) unsetFields.coverImg = "";
    else if (coverImg) setFields.coverImg = coverImg;

    if (body.autorImg === null) unsetFields.autorImg = "";
    else if (autorImg) setFields.autorImg = autorImg;

    const nextHash = computeReelContentHash(
      {
        buchtitel: update.buchtitel as string,
        untertitel: update.untertitel as string,
        autorName: update.autorName as string,
        geschlecht: update.geschlecht as string,
        erscheinungsjahr: update.erscheinungsjahr as string,
        genre: update.genre as string,
        verlag: update.verlag as string,
        coverDesign: update.coverDesign as string,
        hintergrund: update.hintergrund as string,
        thema: update.thema as string,
        hauptfigur: update.hauptfigur as string,
        inhalte: update.inhalte as string,
        autorHerkunft: update.autorHerkunft as string,
        autorBeruf: update.autorBeruf as string,
        autorStil: update.autorStil as string,
        coverImg,
        autorImg,
      },
      musikTrackId,
    );
    setFields.contentHash = nextHash;

    // Mark previously rendered video as outdated if content hash changed
    if (
      existing.renderedVideo?.status === "ready" &&
      existing.renderedVideo.contentHash &&
      existing.renderedVideo.contentHash !== nextHash
    ) {
      setFields["renderedVideo.status"] = "outdated";
    }

    const mongoUpdate: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) mongoUpdate.$unset = unsetFields;

    await col.updateOne({ _id: toObjectId(id) }, mongoUpdate);

    // Sync metadata with linked submission only if it is already a new MP4 submission
    if (existing.submissionId && ObjectId.isValid(existing.submissionId)) {
      const subCol = await getBucharenaSubmissionsCollection();
      await subCol.updateOne(
        { _id: new ObjectId(existing.submissionId), videoStorageKey: { $exists: true, $ne: "" } },
        {
          $set: {
            bookTitle: update.buchtitel as string,
            author: (update.autorName as string)?.trim() || "Unbekannt",
            genre: (update.genre as string) || "Sonstiges",
            geschlecht: update.geschlecht as string,
            beschreibung: update.beschreibung as string,
            instagram: update.instagram as string,
            notes: (update.notiz as string) || "Erstellt mit dem Reel-Editor",
            updatedAt: now,
          },
        },
      );
    }

    const updated = await col.findOne({ _id: toObjectId(id) });
    return NextResponse.json({
      success: true,
      contentHash: nextHash,
      vorlage: updated ? serializeVorlage(updated as unknown as Record<string, unknown>) : undefined,
    });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}

/** DELETE — Reel-Vorlage löschen */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json({ success: false, error: "Nicht eingeloggt" }, { status: 401 });
    }
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Ungültige ID" }, { status: 400 });
    }

    const col = await getBucharenaReelVorlagenCollection();
    const existing = await col.findOne({ _id: toObjectId(id), username: account.username });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Nicht gefunden" }, { status: 404 });
    }

    await col.deleteOne({ _id: toObjectId(id), username: account.username });

    if (existing.renderedVideo?.storageKey && !existing.submissionId) {
      await deleteReelVideoAsset(existing.renderedVideo.storageKey);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}
