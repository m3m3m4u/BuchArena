import { NextResponse } from "next/server";
import { getSprechervideoSpeaker } from "@/lib/sprechervideo-access";
import {
  readSprechervideoUploadForm,
  removeSprechervideoRecording,
  saveSprechervideoRecordings,
  SprechervideoAudioError,
} from "@/lib/sprechervideo-audio";
import {
  parseSprechervideoObjectId,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";
import type { SprechervideoSlideNumber } from "@/lib/sprechervideo-types";

export const runtime = "nodejs";

function parseSlide(raw: string): SprechervideoSlideNumber | null {
  const num = Number(raw);
  if (num === 1 || num === 2 || num === 3 || num === 4 || num === 5) {
    return num;
  }
  return null;
}

/** POST /api/sprechervideo/sprecher/[id]/audio/[slide] */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; slide: string }> },
) {
  try {
    const speaker = await getSprechervideoSpeaker();
    if (!speaker) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Für den Upload brauchst du ein Sprecherprofil mit Namen.",
        },
        { status: 403 },
      );
    }

    const { id: rawId, slide: rawSlide } = await params;
    const id = parseSprechervideoObjectId(rawId);
    const slide = parseSlide(rawSlide);
    if (!id || !slide) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt- oder Foliennummer (1–5)." },
        { status: 400 },
      );
    }

    const saved = await saveSprechervideoRecordings(id, speaker, async () => {
      const form = await readSprechervideoUploadForm(request, true);
      const file = form.get("file");
      if (!(file instanceof File) || !file.size) {
        throw new SprechervideoAudioError("Bitte wähle eine Audiodatei aus.");
      }
      return [{ slide, file }];
    });

    return NextResponse.json({
      success: true,
      allRecordingsComplete: saved.allRecordingsComplete,
      renderJobId: saved.renderJobId,
      project: serializeSprechervideoProject(saved.project),
    });
  } catch (error) {
    if (error instanceof SprechervideoAudioError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    console.error("[sprechervideo/sprecher/[id]/audio/[slide] POST]", error);
    return NextResponse.json(
      { success: false, error: "Fehler beim Hochladen der Aufnahme." },
      { status: 500 },
    );
  }
}

/** DELETE /api/sprechervideo/sprecher/[id]/audio/[slide] */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; slide: string }> },
) {
  try {
    const speaker = await getSprechervideoSpeaker();
    if (!speaker) {
      return NextResponse.json(
        { success: false, error: "Kein Zugriff." },
        { status: 403 },
      );
    }

    const { id: rawId, slide: rawSlide } = await params;
    const id = parseSprechervideoObjectId(rawId);
    const slide = parseSlide(rawSlide);
    if (!id || !slide) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt- oder Foliennummer (1–5)." },
        { status: 400 },
      );
    }

    const updated = await removeSprechervideoRecording(id, speaker, slide);
    return NextResponse.json({
      success: true,
      project: serializeSprechervideoProject(updated),
    });
  } catch (error) {
    if (error instanceof SprechervideoAudioError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    console.error("[sprechervideo/sprecher/[id]/audio/[slide] DELETE]", error);
    return NextResponse.json(
      { success: false, error: "Fehler beim Entfernen der Aufnahme." },
      { status: 500 },
    );
  }
}
