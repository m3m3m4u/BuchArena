import { NextRequest, NextResponse } from "next/server";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import { decryptSecret } from "@/lib/social-publisher-crypto";
import { saveYouTubeChannel, youtubePendingSelection } from "@/lib/social-publisher-youtube";

export async function POST(request: NextRequest) {
  const account = await requirePublisherAccess();
  const cookie = request.cookies.get(youtubePendingSelection)?.value;
  if (!account || !cookie) return NextResponse.json({ message: "Kanal-Auswahl abgelaufen. Bitte erneut verbinden." }, { status: 401 });
  try {
    const pending = JSON.parse(decryptSecret(cookie)) as { username: string; userId: string; refreshToken: string; channels: Array<{ id: string; name: string }>; expiresAt: number };
    if (pending.username !== account.username || pending.userId !== account.userId || pending.expiresAt < Date.now()) throw new Error("expired");
    const body = await request.json() as { channelId?: string };
    const channel = pending.channels.find((item) => item.id === body.channelId);
    if (!channel) return NextResponse.json({ message: "Ungültiger Kanal." }, { status: 400 });
    await saveYouTubeChannel(account.username, pending.refreshToken, channel);
    const response = NextResponse.json({ connected: channel.name });
    response.cookies.set(youtubePendingSelection, "", { path: "/api/social-media/publisher/youtube/select", maxAge: 0 });
    return response;
  } catch (err) {
    console.error("[youtube/select]", err);
    if (err instanceof SyntaxError) {
      return NextResponse.json({ message: "Ungültige Anfrage." }, { status: 400 });
    }
    return NextResponse.json({ message: "Kanal-Auswahl abgelaufen. Bitte erneut verbinden." }, { status: 401 });
  }
}
