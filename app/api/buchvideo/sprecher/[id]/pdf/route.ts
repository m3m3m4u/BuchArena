import { NextResponse } from "next/server";
import { getBuchvideoSpeaker, isBuchvideoAdmin } from "@/lib/buchvideo-access";
import { getBuchvideoProjectsCollection, parseBuchvideoObjectId, serializeBuchvideoProject } from "@/lib/buchvideo-db";
import { createBuchvideoSpeakerPdf } from "@/lib/buchvideo-pdf";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const speaker = await getBuchvideoSpeaker();
    if (!speaker) return NextResponse.json({ error: "Du brauchst ein Sprecherprofil mit Namen." }, { status: 403 });
    const id = parseBuchvideoObjectId((await params).id);
    const project = id ? await (await getBuchvideoProjectsCollection()).findOne({ _id: id }) : null;
    if (!project || project.status === "draft" || (project.status !== "open_for_speaker" &&
      project.speakerUsername !== speaker.username && !isBuchvideoAdmin(speaker))) {
      return NextResponse.json({ error: "Projekt nicht gefunden." }, { status: 404 });
    }

    const bytes = await createBuchvideoSpeakerPdf(serializeBuchvideoProject(project));
    const title = project.slides.buchtitel.toWellFormed().replace(/[\x00-\x1f/\\:]/g, "-").slice(0, 100).toWellFormed();
    const name = encodeURIComponent(`${title || "Buchvideo"} - Sprechertexte.pdf`).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
    return new Response(Uint8Array.from(bytes), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Sprechertexte.pdf"; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
    } });
  } catch (err) {
    console.error("[buchvideo/sprecher/pdf]", err);
    return NextResponse.json({ error: "Das PDF konnte nicht erstellt werden." }, { status: 500 });
  }
}
