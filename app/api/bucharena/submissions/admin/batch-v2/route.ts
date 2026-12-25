import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import JSZip from "jszip";
import {
  getBucharenaSubmissionsCollection,
  getBucharenaReelVorlagenCollection,
  type BucharenaReelVorlageDoc,
} from "@/lib/bucharena-db";
import { requireAdmin } from "@/lib/server-auth";
import { getUsersCollection } from "@/lib/mongodb";
import { buildKurzVideoPptx } from "@/lib/pptx-vorlage";
import {
  buildReelBaseFileName,
  buildReelFileName,
  buildReelInfoTxt,
  generateReelsExcelBuffer,
  type ReelExportItem,
} from "@/lib/reel-export-utils";
import { getReelVideoAsset } from "@/lib/reel-video-storage";
import { enqueueAndRenderReelVorlage } from "@/lib/reel-video-worker";

export const runtime = "nodejs";
export const maxDuration = 300;

interface EnrichedReelEntry {
  item: ReelExportItem;
  vorlage: BucharenaReelVorlageDoc | null;
  videoStorageKey?: string;
}

async function fetchEnrichedEntries(
  ids?: string[],
  status?: string,
  allDone?: boolean,
  scope: "neu" | "alt" = "alt",
): Promise<EnrichedReelEntry[]> {
  const subCol = await getBucharenaSubmissionsCollection();
  const vorlagenCol = await getBucharenaReelVorlagenCollection();

  const validOids = (ids ?? []).filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));

  let submissions: Record<string, unknown>[] = [];
  let unsubmittedVorlagen: BucharenaReelVorlageDoc[] = [];

  if (validOids.length > 0) {
    submissions = (await subCol
      .find({ _id: { $in: validOids }, type: "reel" })
      .sort({ createdAt: -1 })
      .toArray()) as unknown as Record<string, unknown>[];
    const foundSubIds = new Set(submissions.map((s) => String(s._id)));
    const remainingOids = validOids.filter((oid) => !foundSubIds.has(oid.toHexString()));
    if (remainingOids.length > 0 && scope === "neu") {
      unsubmittedVorlagen = await vorlagenCol.find({ _id: { $in: remainingOids } }).toArray();
    }
  } else {
    const query: Record<string, unknown> = { type: "reel", status: { $ne: "withdrawn" } };
    if (scope === "neu") {
      query.videoStorageKey = { $exists: true, $ne: "" };
    } else {
      query.$or = [
        { videoStorageKey: { $exists: false } },
        { videoStorageKey: "" },
        { videoStorageKey: null },
      ];
    }
    if (allDone || status === "done") query.status = "done";
    else if (status && status !== "all" && status !== "generated") query.status = status;

    if (status !== "generated") {
      submissions = (await subCol
        .find(query)
        .sort({ createdAt: -1 })
        .toArray()) as unknown as Record<string, unknown>[];
    }

    if (scope === "neu" && (!status || status === "all" || status === "generated")) {
      unsubmittedVorlagen = await vorlagenCol
        .find({
          $or: [{ submissionId: { $exists: false } }, { submissionId: "" }, { submissionId: undefined }],
          "renderedVideo.status": "ready",
        })
        .sort({ updatedAt: -1 })
        .toArray();
    }
  }

  const usernames = [
    ...new Set([
      ...submissions.map((s) => s.submittedBy as string).filter(Boolean),
      ...unsubmittedVorlagen.map((v) => v.username).filter(Boolean),
    ]),
  ];
  const igMap = new Map<string, string>();
  if (usernames.length > 0) {
    const users = await getUsersCollection();
    const docs = await users
      .find({ $or: [{ username: { $in: usernames } }, { email: { $in: usernames } }] })
      .project({ username: 1, email: 1, "profile.socialInstagram.value": 1 })
      .toArray();
    for (const u of docs) {
      const ig = (
        u.profile as Record<string, { value?: string }> | undefined
      )?.socialInstagram?.value?.trim();
      if (ig) {
        if (u.username) igMap.set(u.username as string, ig);
        if (u.email) igMap.set(u.email as string, ig);
      }
    }
  }

  const subIds = submissions.map((s) => String(s._id));
  const vIds = submissions
    .map((s) => s.vorlageId as string | undefined)
    .filter((id): id is string => typeof id === "string" && ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const linkedVorlagen =
    subIds.length > 0 || vIds.length > 0
      ? await vorlagenCol
          .find({
            $or: [
              ...(subIds.length > 0 ? [{ submissionId: { $in: subIds } }] : []),
              ...(vIds.length > 0 ? [{ _id: { $in: vIds } }] : []),
            ],
          })
          .toArray()
      : [];

  const bySubId = new Map(
    linkedVorlagen
      .filter((v) => typeof v.submissionId === "string" && v.submissionId)
      .map((v) => [v.submissionId as string, v]),
  );
  const byId = new Map(linkedVorlagen.map((v) => [v._id!.toHexString(), v]));

  const entries: EnrichedReelEntry[] = [];

  for (const s of submissions) {
    const sid = String(s._id);
    const v = bySubId.get(sid) || (s.vorlageId ? byId.get(String(s.vorlageId)) : undefined) || null;
    entries.push({
      item: {
        _id: sid,
        bookTitle: String(s.bookTitle ?? ""),
        author: String(s.author ?? ""),
        genre: String(s.genre ?? ""),
        geschlecht: (s.geschlecht as string) || v?.geschlecht,
        instagram: (s.instagram as string) || v?.instagram || null,
        authorInstagram: igMap.get(s.submittedBy as string) || null,
        beschreibung: (s.beschreibung as string) || v?.beschreibung,
        notes: s.notes as string | undefined,
        status: s.status as string | undefined,
        vorlage: v
          ? {
              thema: v.thema,
              hauptfigur: v.hauptfigur,
              inhalte: v.inhalte,
              autorHerkunft: v.autorHerkunft,
              autorBeruf: v.autorBeruf,
              autorStil: v.autorStil,
              erscheinungsjahr: v.erscheinungsjahr,
              verlag: v.verlag,
            }
          : null,
      },
      vorlage: v,
      videoStorageKey:
        v?.renderedVideo?.storageKey || (s.videoStorageKey as string | undefined),
    });
  }

  for (const v of unsubmittedVorlagen) {
    const vid = v._id!.toHexString();
    entries.push({
      item: {
        _id: vid,
        bookTitle: v.buchtitel || "",
        author: v.autorName || "",
        genre: v.genre || "",
        geschlecht: v.geschlecht,
        instagram: v.instagram || null,
        authorInstagram: igMap.get(v.username) || null,
        beschreibung: v.beschreibung,
        notes: v.notiz,
        status: "generated",
        vorlage: {
          thema: v.thema,
          hauptfigur: v.hauptfigur,
          inhalte: v.inhalte,
          autorHerkunft: v.autorHerkunft,
          autorBeruf: v.autorBeruf,
          autorStil: v.autorStil,
          erscheinungsjahr: v.erscheinungsjahr,
          verlag: v.verlag,
        },
      },
      vorlage: v,
      videoStorageKey: v.renderedVideo?.storageKey,
    });
  }

  return entries;
}

/**
 * GET /api/bucharena/submissions/admin/batch-v2?format=excel&status=done
 * Allows direct download of Excel table for reels.
 */
export async function GET(request: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "done";
    const format = searchParams.get("format") || "excel";
    const scope: "neu" | "alt" = searchParams.get("scope") === "neu" ? "neu" : "alt";

    const entries = await fetchEnrichedEntries(undefined, status, status === "done", scope);
    const items = entries.map((e) => e.item);
    const today = new Date().toISOString().slice(0, 10);

    if (format === "excel") {
      const excelBuf = generateReelsExcelBuffer(items, "v2");
      const fileName = `Reels_Version02_${status === "done" ? "Erledigt" : status}_${today}.xlsx`;
      return new NextResponse(Buffer.from(excelBuf) as unknown as BodyInit, {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"`,
        },
      });
    }

    return NextResponse.json({ success: true, count: items.length, items });
  } catch (error) {
    console.error("Fehler in batch-v2 GET:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}

/**
 * POST /api/bucharena/submissions/admin/batch-v2
 * Body: { ids?: string[]; allDone?: boolean; status?: string; format?: "mp4-txt" | "pptx"; includeExcel?: boolean; maxCount?: number }
 */
export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      ids?: string[];
      allDone?: boolean;
      status?: string;
      format?: "mp4-txt" | "pptx";
      scope?: "neu" | "alt";
      includeExcel?: boolean;
      maxCount?: number;
    };

    const format = body.format || "mp4-txt";
    const scope: "neu" | "alt" = body.scope || (format === "mp4-txt" ? "neu" : "alt");
    const entries = await fetchEnrichedEntries(body.ids, body.status, body.allDone, scope);
    if (entries.length === 0) {
      return NextResponse.json({ success: false, error: "Keine Einreichungen gefunden" }, { status: 404 });
    }

    const maxCount = Math.min(body.maxCount || (format === "mp4-txt" ? 40 : 30), 50);
    const selectedEntries = entries.slice(0, maxCount);

    const zip = new JSZip();
    const usedNames = new Set<string>();
    const uniqueName = (base: string, ext: string) => {
      let candidate = `${base}${ext}`;
      let i = 2;
      while (usedNames.has(candidate)) {
        candidate = `${base} (${i})${ext}`;
        i++;
      }
      usedNames.add(candidate);
      return candidate;
    };

    let generatedCount = 0;
    let onDemandRenders = 0;
    const MAX_ON_DEMAND_RENDERS = 15;

    for (const entry of selectedEntries) {
      const baseName = buildReelBaseFileName(entry.item.bookTitle, entry.item.author);

      if (format === "mp4-txt") {
        // Always include the companion .txt
        zip.file(uniqueName(baseName, ".txt"), buildReelInfoTxt(entry.item));

        // Load cached MP4 or render on-demand (up to cap)
        let bytes = entry.videoStorageKey
          ? await getReelVideoAsset(entry.videoStorageKey)
          : null;

        if (!bytes && entry.vorlage?._id && onDemandRenders < MAX_ON_DEMAND_RENDERS) {
          onDemandRenders++;
          try {
            const updated = await enqueueAndRenderReelVorlage(entry.vorlage._id, {
              waitMs: 45_000,
            });
            const key = updated?.renderedVideo?.storageKey;
            if (key) bytes = await getReelVideoAsset(key);
          } catch (err) {
            console.error(`On-demand MP4 render failed for ${entry.item.bookTitle}:`, err);
          }
        }

        if (bytes) {
          zip.file(uniqueName(baseName, ".mp4"), bytes);
          generatedCount++;
        }
      } else {
        if (!entry.vorlage) continue;
        try {
          const pptxBuffer = await buildKurzVideoPptx(entry.vorlage, { version: "v2" });
          const fileName = buildReelFileName(entry.item.bookTitle, entry.item.author, "v2");
          zip.file(fileName, pptxBuffer);
          generatedCount++;
        } catch (err) {
          console.error(`Fehler bei Generierung von Reel ${entry.item.bookTitle}:`, err);
        }
      }
    }

    if (body.includeExcel !== false) {
      const excelBuf = generateReelsExcelBuffer(
        selectedEntries.map((e) => e.item),
        "v2",
      );
      const today = new Date().toISOString().slice(0, 10);
      zip.file(`Reels_Tabelle_${today}.xlsx`, excelBuf);
    }

    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: format === "mp4-txt" ? 1 : 6 },
    });

    const today = new Date().toISOString().slice(0, 10);
    const label = format === "mp4-txt" ? "Reels_Videos_TXT" : "Reels_Version02_PPTX";
    const zipName = `${label}_${generatedCount}_Videos_${today}.zip`;

    return new NextResponse(zipBuffer as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(zipName)}"`,
        "Content-Length": zipBuffer.length.toString(),
      },
    });
  } catch (error) {
    console.error("Fehler in batch-v2 POST:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}
