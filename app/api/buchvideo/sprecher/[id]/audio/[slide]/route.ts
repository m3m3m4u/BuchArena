import { NextResponse } from "next/server";
import { getBuchvideoSpeaker } from "@/lib/buchvideo-access";
import { BuchvideoAudioError, readBuchvideoUploadForm, removeBuchvideoRecording, saveBuchvideoRecordings } from "@/lib/buchvideo-audio";
import { parseBuchvideoObjectId, serializeBuchvideoProject } from "@/lib/buchvideo-db";
import { BUCHVIDEO_SPOKEN_SLIDES } from "@/lib/buchvideo-types";

export const runtime = "nodejs";
export const maxDuration = 120;

interface RouteContext {
  params: Promise<{ id: string; slide: string }>;
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const speaker = await getBuchvideoSpeaker();
    if (!speaker) throw new BuchvideoAudioError("Du brauchst ein Sprecherprofil mit Namen.", 403);
    const { id, slide: input } = await params;
    const projectId = parseBuchvideoObjectId(id);
    const slide = BUCHVIDEO_SPOKEN_SLIDES.find((number) => String(number) === input);
    if (!projectId || !slide) throw new BuchvideoAudioError("Bitte wähle für den Upload eine der Folien 1–4.");
    const result = await saveBuchvideoRecordings(projectId, speaker, async () => {
      const file = (await readBuchvideoUploadForm(request, true)).get("file");
      if (!(file instanceof File)) throw new BuchvideoAudioError("Bitte wähle eine Audiodatei aus.");
      return [{ slide, file }];
    });
    return NextResponse.json({ success: true, ...result, project: serializeBuchvideoProject(result.project) });
  } catch (error) {
    if (error instanceof BuchvideoAudioError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    console.error("[buchvideo/sprecher/audio POST]", error);
    return NextResponse.json({ success: false, error: "Die Aufnahme konnte nicht hochgeladen werden." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const speaker = await getBuchvideoSpeaker();
    if (!speaker) throw new BuchvideoAudioError("Du brauchst ein Sprecherprofil mit Namen.", 403);
    const { id, slide: input } = await params;
    const projectId = parseBuchvideoObjectId(id);
    const slide = BUCHVIDEO_SPOKEN_SLIDES.find((number) => String(number) === input);
    if (!projectId || !slide) throw new BuchvideoAudioError("Ungültiges Projekt oder Foliennummer.");
    const project = await removeBuchvideoRecording(projectId, speaker, slide);
    return NextResponse.json({ success: true, project: serializeBuchvideoProject(project) });
  } catch (error) {
    if (error instanceof BuchvideoAudioError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    console.error("[buchvideo/sprecher/audio DELETE]", error);
    return NextResponse.json({ success: false, error: "Die Aufnahme konnte nicht gelöscht werden." }, { status: 500 });
  }
}
