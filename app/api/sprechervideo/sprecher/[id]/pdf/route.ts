import { NextResponse } from "next/server";
import {
  getSprechervideoSpeaker,
  isSprechervideoAdmin,
} from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  parseSprechervideoObjectId,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";
import { createSprechervideoSpeakerPdf } from "@/lib/sprechervideo-pdf";
import { sanitizeSprechervideoSlug } from "@/lib/sprechervideo-types";

export const runtime = "nodejs";

/** GET /api/sprechervideo/sprecher/[id]/pdf — A4-Sprechertext-Skript (5 Folien) herunterladen */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const speaker = await getSprechervideoSpeaker();
    if (!speaker) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Für den Sprecher-Bereich brauchst du ein Sprecherprofil mit Namen.",
        },
        { status: 403 },
      );
    }

    const oid = parseSprechervideoObjectId((await params).id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID." },
        { status: 400 },
      );
    }

    const col = await getSprechervideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    const allowed =
      doc &&
      doc.status !== "draft" &&
      (doc.status === "open_for_speaker" ||
        doc.speakerUsername === speaker.username ||
        doc.ownerUsername === speaker.username ||
        isSprechervideoAdmin(speaker));
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden." },
        { status: 404 },
      );
    }

    const dto = serializeSprechervideoProject(doc);
    const pdfBytes = await createSprechervideoSpeakerPdf(dto);
    const fileName = `Sprechertexte - ${sanitizeSprechervideoSlug(
      dto.slides.sprecherName,
    )}.pdf`;

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[sprechervideo/sprecher/[id]/pdf GET]", err);
    return NextResponse.json(
      { success: false, error: "PDF konnte nicht erstellt werden." },
      { status: 500 },
    );
  }
}
