import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  getBucharenaReelVorlagenCollection,
  getBucharenaSubmissionsCollection,
} from "@/lib/bucharena-db";
import { getUsersCollection } from "@/lib/mongodb";
import { buildReelInfoTxt, buildReelTxtFileName } from "@/lib/reel-export-utils";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

/**
 * GET /api/bucharena/submissions/admin/[id]/txt
 * Downloads a UTF-8 TXT companion file with Title, Author, Instagram handle, and description.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });
    }

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Ungültige ID" }, { status: 400 });
    }
    const oid = new ObjectId(id);

    const subCol = await getBucharenaSubmissionsCollection();
    const submission = await subCol.findOne({ _id: oid });
    const vorlagenCol = await getBucharenaReelVorlagenCollection();
    const vorlage = submission
      ? ((await vorlagenCol.findOne({ submissionId: id })) ??
        (submission.vorlageId && ObjectId.isValid(submission.vorlageId)
          ? await vorlagenCol.findOne({ _id: new ObjectId(submission.vorlageId) })
          : null))
      : await vorlagenCol.findOne({ _id: oid });

    if (!submission && !vorlage) {
      return NextResponse.json({ success: false, error: "Eintrag nicht gefunden" }, { status: 404 });
    }

    const username = submission?.submittedBy || vorlage?.username;
    let authorInstagram: string | null = null;
    if (username) {
      const usersCol = await getUsersCollection();
      const user = await usersCol.findOne(
        { $or: [{ username }, { email: username }] },
        { projection: { "profile.socialInstagram.value": 1 } },
      );
      authorInstagram =
        (user?.profile as Record<string, { value?: string }> | undefined)
          ?.socialInstagram?.value?.trim() || null;
    }

    const item = {
      bookTitle: submission?.bookTitle || vorlage?.buchtitel || "Reel",
      author: submission?.author || vorlage?.autorName || "Unbekannt",
      genre: submission?.genre || vorlage?.genre || "",
      geschlecht: submission?.geschlecht || vorlage?.geschlecht || "Autorin",
      instagram: submission?.instagram || vorlage?.instagram || null,
      authorInstagram,
      beschreibung: submission?.beschreibung || vorlage?.beschreibung || "",
      vorlage: vorlage
        ? {
            thema: vorlage.thema,
            hauptfigur: vorlage.hauptfigur,
            inhalte: vorlage.inhalte,
            autorHerkunft: vorlage.autorHerkunft,
            autorBeruf: vorlage.autorBeruf,
            autorStil: vorlage.autorStil,
            erscheinungsjahr: vorlage.erscheinungsjahr,
            verlag: vorlage.verlag,
          }
        : null,
    };

    const txt = buildReelInfoTxt(item);
    const fileName = buildReelTxtFileName(item.bookTitle, item.author);
    const bytes = Buffer.from(txt, "utf-8");

    return new NextResponse(bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"`,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[admin/submissions/txt GET]", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}
