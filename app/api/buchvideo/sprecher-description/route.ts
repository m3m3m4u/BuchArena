import { NextResponse } from "next/server";
import { getUsersCollection } from "@/lib/mongodb";
import { getBuchvideoSpeaker } from "@/lib/buchvideo-access";

export const runtime = "nodejs";

const LIMITS = { instagram: 200, website: 500, speakerName: 120, motto: 300 } as const;
type DescriptionFields = keyof typeof LIMITS;

function valueOrPublic(value: unknown, visibility: unknown): string {
  return typeof value === "string" && (visibility === "public" || visibility === undefined)
    ? value.trim()
    : "";
}

export async function GET() {
  try {
    const account = await getBuchvideoSpeaker();
    if (!account) return NextResponse.json({ success: false, error: "Kein Zugriff als Sprecher." }, { status: 403 });

    const users = await getUsersCollection();
    const user = await users.findOne({ username: account.username }, { projection: { speakerProfile: 1 } });
    const speaker = user?.speakerProfile;
    const saved = speaker?.videoDescription;
    return NextResponse.json({
      success: true,
      fields: {
        instagram: saved?.instagram ?? valueOrPublic(speaker?.socialInstagram?.value, speaker?.socialInstagram?.visibility),
        website: saved?.website ?? (valueOrPublic(speaker?.webseite?.value, speaker?.webseite?.visibility) || valueOrPublic(speaker?.socialWebsite?.value, speaker?.socialWebsite?.visibility)),
        speakerName: saved?.speakerName ?? valueOrPublic(speaker?.name?.value, speaker?.name?.visibility),
        motto: saved?.motto ?? valueOrPublic(speaker?.motto?.value, speaker?.motto?.visibility),
      },
    });
  } catch (error) {
    console.error("[buchvideo/sprecher-description GET]", error);
    return NextResponse.json({ success: false, error: "Angaben konnten nicht geladen werden." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const account = await getBuchvideoSpeaker();
    if (!account) return NextResponse.json({ success: false, error: "Kein Zugriff als Sprecher." }, { status: 403 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: "Ungültige Angaben." }, { status: 400 });
    }
    const fields = {} as Record<DescriptionFields, string>;
    for (const key of Object.keys(LIMITS) as DescriptionFields[]) {
      if (typeof body[key] !== "string") {
        return NextResponse.json({ success: false, error: "Bitte fülle alle Felder gültig aus." }, { status: 400 });
      }
      fields[key] = body[key].trim();
      if (fields[key].length > LIMITS[key]) {
        return NextResponse.json({ success: false, error: `Das Feld „${key}“ ist zu lang.` }, { status: 400 });
      }
    }

    const users = await getUsersCollection();
    await users.updateOne(
      { username: account.username },
      { $set: { "speakerProfile.videoDescription": fields } },
    );
    return NextResponse.json({ success: true, fields });
  } catch (error) {
    console.error("[buchvideo/sprecher-description PUT]", error);
    return NextResponse.json({ success: false, error: "Angaben konnten nicht gespeichert werden." }, { status: 500 });
  }
}
