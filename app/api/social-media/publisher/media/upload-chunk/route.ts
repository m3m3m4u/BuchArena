import { NextResponse } from "next/server";
import { davDelete, davGet, davPut } from "@/lib/bucharena-webdav";
import { inferMediaKindFromMime } from "@/lib/social-publisher";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  normalizeMediaMime,
  sanitizePublisherPathSegment,
  saveSocialMediaToWebdav,
  serializeMediaAsset,
} from "@/lib/social-publisher-db";

export const runtime = "nodejs";

const MAX_CHUNKED_SIZE = 300 * 1024 * 1024; // 300 MB für Reels
const MAX_CHUNKS = 300;

interface ChunkMetadata {
  originalName: string;
  mimeType: string;
  fileSize: number;
  totalChunks: number;
  width?: number;
  height?: number;
  durationSec?: number;
}

function parseOptionalNum(val: FormDataEntryValue | null): number | undefined {
  if (typeof val !== "string" || !val.trim()) return undefined;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function chunkTempPrefix(username: string, uploadId: string): string {
  return `bucharena-temp/social-pub-${sanitizePublisherPathSegment(username)}-${uploadId}`;
}

async function cleanupChunks(prefix: string, totalChunks: number): Promise<void> {
  for (let i = 0; i < totalChunks; i++) {
    const key = `${prefix}/chunk_${String(i).padStart(4, "0")}`;
    await davDelete(key).catch(() => undefined);
  }
  await davDelete(`${prefix}/metadata.json`).catch(() => undefined);
}

export async function POST(request: Request) {
  try {
    const account = await requirePublisherAccess();
    if (!account) {
      return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
    }

    const formData = await request.formData();
    const uploadId = String(formData.get("uploadId") ?? "").trim();
    const chunkIndex = Number.parseInt(String(formData.get("chunkIndex") ?? ""), 10);
    const totalChunks = Number.parseInt(String(formData.get("totalChunks") ?? ""), 10);
    const chunk = formData.get("chunk");
    const originalName = String(formData.get("originalName") ?? "video.mp4").trim();
    const rawMime = String(formData.get("mimeType") ?? "").trim();
    const fileSize = Number.parseInt(String(formData.get("fileSize") ?? "0"), 10) || 0;

    if (
      !/^[a-zA-Z0-9_-]{8,80}$/.test(uploadId) ||
      !Number.isInteger(chunkIndex) ||
      !Number.isInteger(totalChunks) ||
      totalChunks < 1 ||
      totalChunks > MAX_CHUNKS ||
      chunkIndex < 0 ||
      chunkIndex >= totalChunks ||
      !(chunk instanceof File)
    ) {
      return NextResponse.json({ message: "Ungültige Chunk-Upload-Daten." }, { status: 400 });
    }

    if (fileSize > MAX_CHUNKED_SIZE) {
      return NextResponse.json(
        { message: "Die Datei darf maximal 300 MB groß sein." },
        { status: 400 },
      );
    }

    const normalizedMime = normalizeMediaMime(rawMime, originalName);
    if (chunkIndex === 0 && !inferMediaKindFromMime(normalizedMime)) {
      return NextResponse.json(
        { message: "Der Planer unterstützt JPG, PNG, MP4, MOV, M4V, WebM und MKV." },
        { status: 400 },
      );
    }

    const prefix = chunkTempPrefix(account.username, uploadId);
    const chunkKey = `${prefix}/chunk_${String(chunkIndex).padStart(4, "0")}`;
    const chunkBytes = await chunk.arrayBuffer();
    await davPut(chunkKey, new Uint8Array(chunkBytes));

    if (chunkIndex === 0) {
      const metadata: ChunkMetadata = {
        originalName,
        mimeType: normalizedMime,
        fileSize,
        totalChunks,
        width: parseOptionalNum(formData.get("width")),
        height: parseOptionalNum(formData.get("height")),
        durationSec: parseOptionalNum(formData.get("durationSec")),
      };
      await davPut(
        `${prefix}/metadata.json`,
        new TextEncoder().encode(JSON.stringify(metadata)),
        "application/json",
      );
    }

    if (chunkIndex < totalChunks - 1) {
      return NextResponse.json({
        received: chunkIndex + 1,
        total: totalChunks,
      });
    }

    // Letzter Chunk: zusammensetzen und dauerhaft auf WebDAV speichern
    try {
      const metaBytes = await davGet(`${prefix}/metadata.json`);
      const meta: ChunkMetadata = metaBytes
        ? (JSON.parse(new TextDecoder().decode(metaBytes)) as ChunkMetadata)
        : {
            originalName,
            mimeType: normalizedMime,
            fileSize,
            totalChunks,
          };

      const parts: Buffer[] = [];
      let totalSize = 0;
      for (let i = 0; i < totalChunks; i++) {
        const data = await davGet(`${prefix}/chunk_${String(i).padStart(4, "0")}`);
        if (!data) {
          throw new Error(`Chunk ${i} fehlt.`);
        }
        const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
        totalSize += buf.byteLength;
        if (totalSize > MAX_CHUNKED_SIZE) {
          throw new Error("Maximale Dateigröße von 300 MB überschritten.");
        }
        parts.push(buf);
      }

      const combined = Buffer.concat(parts, totalSize);
      const { asset, videoConversion } = await saveSocialMediaToWebdav({
        ownerUsername: account.username,
        originalName: meta.originalName || originalName,
        mimeType: meta.mimeType || normalizedMime,
        buffer: combined,
        width: meta.width,
        height: meta.height,
        durationSec: meta.durationSec,
      });

      await cleanupChunks(prefix, totalChunks);
      return NextResponse.json({
        media: serializeMediaAsset(asset),
        ...(videoConversion ? { videoConversion } : {}),
      });
    } catch (assembleErr) {
      await cleanupChunks(prefix, totalChunks);
      throw assembleErr;
    }
  } catch (err) {
    console.error("[social-publisher] Chunk upload error:", err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Chunk-Upload fehlgeschlagen." },
      { status: 500 },
    );
  }
}
