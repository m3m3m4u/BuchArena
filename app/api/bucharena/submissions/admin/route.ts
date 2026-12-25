import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  getBucharenaSubmissionsCollection,
  getBucharenaReelVorlagenCollection,
} from "@/lib/bucharena-db";
import { requireAdmin } from "@/lib/server-auth";
import { getUsersCollection } from "@/lib/mongodb";

export const runtime = "nodejs";

function serializeRenderedVideo(rv: Record<string, unknown> | undefined) {
  if (!rv) return null;
  return {
    status: rv.status,
    storageKey: rv.storageKey,
    fileName: rv.fileName,
    sizeBytes: rv.sizeBytes,
    durationSec: rv.durationSec,
    musikTrackId: rv.musikTrackId ?? null,
    contentHash: rv.contentHash,
    error: rv.error,
    renderedAt:
      rv.renderedAt instanceof Date
        ? rv.renderedAt.toISOString()
        : rv.renderedAt
          ? String(rv.renderedAt)
          : undefined,
  };
}

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const type = searchParams.get("type");

    const isReelType = type === "reel" || type === "reel-neu";
    const query: Record<string, unknown> = { status: { $ne: "withdrawn" } };
    if (status && ["pending", "approved", "rejected", "done"].includes(status)) {
      query.status = status;
    }
    if (type === "reel-neu") {
      query.type = "reel";
      query.videoStorageKey = { $exists: true, $ne: "" };
    } else if (type === "reel") {
      query.type = "reel";
      query.$or = [
        { videoStorageKey: { $exists: false } },
        { videoStorageKey: "" },
        { videoStorageKey: null },
      ];
    } else if (type === "standard") {
      query.type = { $ne: "reel" };
    } else if (!type) {
      query.type = { $ne: "reel" };
    }

    const col = await getBucharenaSubmissionsCollection();
    const submissions =
      type === "reel-neu" && status === "generated"
        ? []
        : await col.find(query).sort({ createdAt: -1 }).toArray();

    // For new MP4 reels only, also include unsubmitted vorlagen that have a generated MP4 video
    let unsubmittedVorlagen: Record<string, unknown>[] = [];
    if (type === "reel-neu" && (!status || status === "all" || status === "generated")) {
      const vorlagenCol = await getBucharenaReelVorlagenCollection();
      unsubmittedVorlagen = (await vorlagenCol
        .find({
          $or: [{ submissionId: { $exists: false } }, { submissionId: "" }, { submissionId: undefined }],
          "renderedVideo.status": "ready",
        })
        .sort({ updatedAt: -1 })
        .project({ coverImg: 0, autorImg: 0 })
        .toArray()) as unknown as Record<string, unknown>[];
    }

    // Look up Instagram accounts from author profiles
    const usernames = [
      ...new Set([
        ...submissions.map((s) => s.submittedBy as string).filter(Boolean),
        ...unsubmittedVorlagen.map((v) => v.username as string).filter(Boolean),
      ]),
    ];
    const igMap = new Map<string, string>();
    if (usernames.length > 0) {
      const users = await getUsersCollection();
      const docs = await users
        .find({
          $or: [{ username: { $in: usernames } }, { email: { $in: usernames } }],
        })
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

    // Look up associated vorlagen metadata (without large images)
    let vorlageBySubId = new Map<string, Record<string, unknown>>();
    let vorlageById = new Map<string, Record<string, unknown>>();
    if (isReelType || submissions.some((s) => s.type === "reel")) {
      const subIds = submissions.map((s) => s._id.toString());
      const vIds = submissions
        .map((s) => s.vorlageId)
        .filter((v): v is string => typeof v === "string" && ObjectId.isValid(v));

      const vorlagenCol = await getBucharenaReelVorlagenCollection();
      const vorlagen = (await vorlagenCol
        .find({
          $or: [
            { submissionId: { $in: subIds } },
            ...(vIds.length > 0 ? [{ _id: { $in: vIds.map((id) => new ObjectId(id)) } }] : []),
          ],
        })
        .project({
          submissionId: 1,
          thema: 1,
          hauptfigur: 1,
          inhalte: 1,
          autorHerkunft: 1,
          autorBeruf: 1,
          autorStil: 1,
          erscheinungsjahr: 1,
          verlag: 1,
          coverDesign: 1,
          hintergrund: 1,
          geschlecht: 1,
          notiz: 1,
          beschreibung: 1,
          instagram: 1,
          renderedVideo: 1,
        })
        .toArray()) as unknown as Record<string, unknown>[];

      vorlageBySubId = new Map(
        vorlagen
          .filter((v) => typeof v.submissionId === "string" && v.submissionId)
          .map((v) => [v.submissionId as string, v]),
      );
      vorlageById = new Map(vorlagen.map((v) => [String(v._id), v]));
    }

    const enriched = submissions.map((s) => {
      const sid = s._id.toString();
      const v = vorlageBySubId.get(sid) || (s.vorlageId ? vorlageById.get(s.vorlageId) : undefined);
      const vorlageRv = serializeRenderedVideo(
        v?.renderedVideo as Record<string, unknown> | undefined,
      );
      const renderedVideo =
        vorlageRv ??
        (s.videoStorageKey
          ? {
              status: "ready",
              storageKey: s.videoStorageKey,
              fileName: s.videoFileName || s.fileName,
              sizeBytes: s.videoSizeBytes || s.fileSize,
              durationSec: s.videoDurationSec,
            }
          : null);

      return {
        ...s,
        vorlageId: s.vorlageId || (v ? String(v._id) : undefined),
        instagram: s.instagram || (v?.instagram as string) || undefined,
        authorInstagram: igMap.get(s.submittedBy as string) || null,
        hasVorlage: Boolean(v),
        renderedVideo,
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
              coverDesign: v.coverDesign,
              hintergrund: v.hintergrund,
            }
          : null,
      };
    });

    const extraGenerated = unsubmittedVorlagen.map((v) => {
      const vid = String(v._id);
      const rv = serializeRenderedVideo(
        v.renderedVideo as Record<string, unknown> | undefined,
      );
      return {
        _id: vid,
        vorlageId: vid,
        isUnsubmittedVorlage: true,
        bookTitle: (v.buchtitel as string) || "Ohne Titel",
        author: (v.autorName as string) || "Unbekannt",
        genre: (v.genre as string) || "",
        geschlecht: (v.geschlecht as string) || "Autorin",
        fileName: (rv?.fileName as string) || "Reel.mp4",
        fileSize: (rv?.sizeBytes as number) || 0,
        filePath: (rv?.storageKey as string) || "",
        notes: (v.notiz as string) || "",
        beschreibung: (v.beschreibung as string) || "",
        instagram: (v.instagram as string) || "",
        authorInstagram: igMap.get(v.username as string) || null,
        submittedBy: v.username as string,
        status: "generated",
        hasVorlage: true,
        renderedVideo: rv,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
        vorlage: {
          thema: v.thema,
          hauptfigur: v.hauptfigur,
          inhalte: v.inhalte,
          autorHerkunft: v.autorHerkunft,
          autorBeruf: v.autorBeruf,
          autorStil: v.autorStil,
          erscheinungsjahr: v.erscheinungsjahr,
          verlag: v.verlag,
          coverDesign: v.coverDesign,
          hintergrund: v.hintergrund,
        },
      };
    });

    const merged = [...extraGenerated, ...enriched];

    return NextResponse.json({ success: true, submissions: merged });
  } catch (error) {
    console.error("Fehler:", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}
