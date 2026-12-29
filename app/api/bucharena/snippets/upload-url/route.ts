/**
 * Server-seitiger Upload-Proxy für Schnipsel-Audio-Dateien.
 * Die Datei wird vom Client als FormData an diese Route gesendet
 * und serverseitig an WebDAV weitergeleitet – Credentials bleiben
 * niemals auf dem Client sichtbar.
 */
import { NextResponse } from "next/server";
import { getServerAccount } from "@/lib/server-auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nicht eingeloggt" },
        { status: 401 },
      );
    }

    // Rate-Limiting: max 20 Uploads pro Stunde
    if (!checkRateLimit(`snippet-upload:${account.username}`, 20, 60 * 60 * 1000)) {
      return NextResponse.json(
        { success: false, error: "Zu viele Uploads. Bitte warte etwas." },
        { status: 429 },
      );
    }

    const formData = await request.formData();
    const bookTitle = formData.get("bookTitle") as string | null;
    const file = formData.get("file") as File | null;

    if (!bookTitle || !file) {
      return NextResponse.json(
        { success: false, error: "Buchtitel und Datei erforderlich" },
        { status: 400 },
      );
    }

    // Dateigröße begrenzen (max 20 MB)
    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: "Die Datei darf maximal 20 MB groß sein." },
        { status: 400 },
      );
    }

    // Nur MP3-Dateien erlauben (Endung + Magic Bytes)
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".mp3")) {
      return NextResponse.json(
        { success: false, error: "Nur MP3-Dateien sind erlaubt." },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const hasId3 = bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
    const hasMpegSync = bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    if (!hasId3 && !hasMpegSync) {
      return NextResponse.json(
        { success: false, error: "Die Datei ist keine gültige MP3-Audiodatei." },
        { status: 400 },
      );
    }

    const timestamp = Date.now();
    const sanitized = bookTitle
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[._-]+|[._-]+$/g, "")
      .substring(0, 100) || "snippet";
    const generatedName = `${sanitized}_${timestamp}.mp3`;
    const webdavPath = `bucharena-snippets/${generatedName}`;

    const baseUrl = process.env.WEBDAV_URL?.replace(/\/+$/, "");
    const username = process.env.WEBDAV_USERNAME;
    const password = process.env.WEBDAV_PASSWORD;
    const publicBaseUrl = process.env.WEBDAV_PUBLIC_BASE_URL?.replace(/\/+$/, "");

    if (!baseUrl || !username || !password) {
      return NextResponse.json(
        { success: false, error: "WebDAV nicht konfiguriert" },
        { status: 500 },
      );
    }

    const encodedPath = webdavPath.split("/").map(encodeURIComponent).join("/");

    // Server-seitig an WebDAV hochladen
    const uploadRes = await fetch(`${baseUrl}/${encodedPath}`, {
      method: "PUT",
      headers: {
        Authorization:
          "Basic " + Buffer.from(`${username}:${password}`).toString("base64"),
        "Content-Type": "audio/mpeg",
      },
      body: Buffer.from(bytes),
    });

    if (!uploadRes.ok) {
      console.error("WebDAV upload failed:", uploadRes.status, await uploadRes.text().catch(() => ""));
      return NextResponse.json(
        { success: false, error: "Fehler beim Hochladen der Audio-Datei" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      ...(publicBaseUrl ? { publicUrl: `${publicBaseUrl}/${encodedPath}` } : {}),
      fileName: generatedName,
      filePath: webdavPath,
    });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json(
      { success: false, error: "Fehler beim Hochladen" },
      { status: 500 },
    );
  }
}
