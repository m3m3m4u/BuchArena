import { NextResponse } from "next/server";
import {
  getSprechervideoSpeaker,
  isSprechervideoAdmin,
} from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";

export const runtime = "nodejs";

/** GET /api/sprechervideo/sprecher — offene Sprechervorstellungen und eigene Reservierungen */
export async function GET(request: Request) {
  try {
    const account = await getSprechervideoSpeaker();
    if (!account) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Für den Sprecher-Bereich brauchst du ein Sprecherprofil mit Namen.",
        },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const filterParam = searchParams.get("filter") || "offen";

    const query: Record<string, unknown> = {
      status: { $ne: "draft" },
    };

    if (filterParam === "offen") {
      query.status = "open_for_speaker";
    } else if (filterParam === "meine") {
      query.speakerUsername = account.username;
    } else if (filterParam === "fertig") {
      query.status = {
        $in: [
          "audio_ready",
          "rendering",
          "rendered",
          "render_error",
          "published",
        ],
      };
    }

    if (!isSprechervideoAdmin(account) && filterParam !== "offen") {
      if (filterParam === "fertig" || filterParam === "meine") {
        query.speakerUsername = account.username;
      } else {
        query.$or = [
          { status: "open_for_speaker" },
          { speakerUsername: account.username },
        ];
      }
    }

    const col = await getSprechervideoProjectsCollection();
    const docs = await col
      .find(query)
      .sort({ updatedAt: -1 })
      .limit(150)
      .toArray();

    return NextResponse.json({
      success: true,
      projects: docs.map(serializeSprechervideoProject),
    });
  } catch (err) {
    console.error("[sprechervideo/sprecher GET]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
