import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { canManageBuchvideo, isBuchvideoAdmin } from "@/lib/buchvideo-access";
import { getBuchvideoProjectsCollection, parseBuchvideoObjectId } from "@/lib/buchvideo-db";
import { deliverBuchvideoMessage, getBuchvideoReviewUrl } from "@/lib/buchvideo-notifications";
import { BUCHVIDEO_SPEAKER_CONTACT_TEXT_LIMIT, canSendBuchvideoFeedback } from "@/lib/buchvideo-types";
import { getUsersCollection } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServerAccount } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const account = await getServerAccount();
    if (!account) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });

    const { id } = await params;
    const projectId = parseBuchvideoObjectId(id);
    if (!projectId) return NextResponse.json({ error: "Ungültige Projekt-ID." }, { status: 400 });

    const payload = (await request.json().catch(() => null)) as { text?: unknown; requestId?: unknown } | null;
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    if (!text || text.length > BUCHVIDEO_SPEAKER_CONTACT_TEXT_LIMIT) {
      return NextResponse.json({ error: `Bitte gib eine Nachricht mit 1 bis ${BUCHVIDEO_SPEAKER_CONTACT_TEXT_LIMIT} Zeichen ein.` }, { status: 400 });
    }
    const requestId = payload?.requestId;
    if (typeof requestId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)) {
      return NextResponse.json({ error: "Ungültige Nachrichten-Anfrage." }, { status: 400 });
    }
    if (!checkRateLimit(`buchvideo:contact-speaker:${account.username}`, 5, 60_000)) {
      return NextResponse.json({ error: "Zu viele Nachrichten in kurzer Zeit. Bitte warte einen Moment." }, { status: 429 });
    }

    const projects = await getBuchvideoProjectsCollection();
    const project = await projects.findOne({ _id: projectId });
    if (!project || !canManageBuchvideo(account, project)) {
      return NextResponse.json({ error: "Projekt nicht gefunden." }, { status: 404 });
    }
    if (project.ownerUsername !== account.username && !isBuchvideoAdmin(account)) {
      return NextResponse.json({ error: "Nur der Projekteigentümer kann den Sprecher kontaktieren." }, { status: 403 });
    }
    if (!project.speakerUsername) {
      return NextResponse.json({ error: "Für dieses Projekt ist noch kein Sprecher zugewiesen." }, { status: 409 });
    }
    if (!canSendBuchvideoFeedback(project)) {
      return NextResponse.json({ error: "Der Sprecher kann kontaktiert werden, sobald mindestens ein Video fertig ist." }, { status: 409 });
    }

    const users = await getUsersCollection();
    const [sender, recipient] = await Promise.all([
      users.findOne({ username: account.username }, { projection: { blockedUsers: 1 } }),
      users.findOne({ username: project.speakerUsername, status: { $ne: "deactivated" } }, { projection: { blockedUsers: 1 } }),
    ]);
    if (!recipient) return NextResponse.json({ error: "Das Sprecherkonto ist nicht verfügbar." }, { status: 409 });
    if (recipient.blockedUsers?.includes(account.username) || sender?.blockedUsers?.includes(project.speakerUsername)) {
      return NextResponse.json({ error: "Nachrichten zwischen diesen Konten sind derzeit nicht möglich." }, { status: 403 });
    }

    const messageId = new ObjectId(createHash("sha256")
      .update(JSON.stringify(["buchvideo-speaker-contact", account.username, id, requestId, text]))
      .digest("hex").slice(0, 24));
    await deliverBuchvideoMessage({
      messageId,
      createdAt: new Date(),
      senderUsername: account.username,
      recipientUsername: project.speakerUsername,
      subject: `Rückfrage zum Buchvideo: ${project.slides.buchtitel}`,
      body: `Nachricht von ${account.username} zum Buchvideo „${project.slides.buchtitel}“:\n\n${text}\n\nProjekt: ${getBuchvideoReviewUrl(id)}`,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[buchvideo/projects/[id]/contact-speaker POST]", error);
    return NextResponse.json({ error: "Die Nachricht konnte nicht gesendet werden. Bitte versuche es erneut." }, { status: 500 });
  }
}
