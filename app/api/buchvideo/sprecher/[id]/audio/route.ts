import { NextResponse } from "next/server";
import { getBuchvideoSpeaker } from "@/lib/buchvideo-access";
import { BuchvideoAudioError, readBuchvideoBatch, readBuchvideoUploadForm, saveBuchvideoRecordings } from "@/lib/buchvideo-audio";
import { parseBuchvideoObjectId, serializeBuchvideoProject } from "@/lib/buchvideo-db";

export const runtime = "nodejs";
export const maxDuration = 120;
const headers = { "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const speaker = await getBuchvideoSpeaker();
    if (!speaker) throw new BuchvideoAudioError("Du brauchst ein Sprecherprofil mit Namen.", 403);
    const id = parseBuchvideoObjectId((await params).id);
    if (!id) throw new BuchvideoAudioError("Ungültiges Projekt.");
    const result = await saveBuchvideoRecordings(id, speaker, async () => readBuchvideoBatch(await readBuchvideoUploadForm(request)));
    return NextResponse.json({ success: true, ...result, project: serializeBuchvideoProject(result.project) }, { headers });
  } catch (error) {
    if (error instanceof BuchvideoAudioError) return NextResponse.json({ success: false, error: error.message }, { status: error.status, headers });
    console.error("[buchvideo/sprecher/audio batch POST]", error);
    return NextResponse.json({ success: false, error: "Die Aufnahmen konnten nicht hochgeladen werden." }, { status: 500, headers });
  }
}
