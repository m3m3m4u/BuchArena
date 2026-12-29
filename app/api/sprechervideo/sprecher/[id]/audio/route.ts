import { NextResponse } from "next/server";
import { getSprechervideoSpeaker } from "@/lib/sprechervideo-access";
import {
  readSprechervideoBatch,
  readSprechervideoUploadForm,
  saveSprechervideoRecordings,
  SprechervideoAudioError,
} from "@/lib/sprechervideo-audio";
import {
  parseSprechervideoObjectId,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";

export const runtime = "nodejs";

/** POST /api/sprechervideo/sprecher/[id]/audio — Batch-Upload (5 Dateien oder ZIP) */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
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

    const id = parseSprechervideoObjectId((await params).id);
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID." },
        { status: 400 },
      );
    }

    const saved = await saveSprechervideoRecordings(id, speaker, async () =>
      readSprechervideoBatch(await readSprechervideoUploadForm(request)),
    );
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
    console.error("[sprechervideo/sprecher/[id]/audio POST]", error);
    return NextResponse.json(
      { success: false, error: "Fehler beim Hochladen der Aufnahmen." },
      { status: 500 },
    );
  }
}
