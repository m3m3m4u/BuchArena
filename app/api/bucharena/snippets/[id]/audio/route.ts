import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getBucharenaSnippetsCollection } from "@/lib/bucharena-db";
import { requireAdmin } from "@/lib/server-auth";
import { davGet } from "@/lib/bucharena-webdav";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    if (!admin) return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });

    const { id } = await params;
    if (!ObjectId.isValid(id)) return NextResponse.json({ success: false, error: "Ungültige ID" }, { status: 400 });
    const col = await getBucharenaSnippetsCollection();
    const snippet = await col.findOne({ _id: new ObjectId(id) });
    if (!snippet) return NextResponse.json({ success: false, error: "Schnipsel nicht gefunden" }, { status: 404 });
    if (!snippet.audioFilePath || !snippet.audioFileName) return NextResponse.json({ success: false, error: "Keine Audio-Datei vorhanden" }, { status: 404 });
    if (!/^bucharena-snippets\/[a-zA-Z0-9._-]+$/.test(snippet.audioFilePath) || snippet.audioFilePath.includes("..")) {
      return NextResponse.json({ success: false, error: "Ungültiger Audio-Dateipfad" }, { status: 400 });
    }

    const audioData = await davGet(snippet.audioFilePath);
    if (!audioData) return NextResponse.json({ success: false, error: "Audio-Datei konnte nicht geladen werden" }, { status: 500 });

    const safeFileName = snippet.audioFileName.replace(/[\r\n"/\\]+/g, "_").trim().slice(0, 200) || "audio.mp3";
    const asciiFallback = safeFileName.replace(/[^\x20-\x7E]/g, "_");
    return new NextResponse(Buffer.from(audioData) as unknown as BodyInit, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeFileName)}`,
        "Content-Length": audioData.length.toString(),
      },
    });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Audio konnte nicht geladen werden." }, { status: 500 });
  }
}
