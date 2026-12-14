import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { canManageBuchvideo } from "@/lib/buchvideo-access";
import { getBuchvideoProjectsCollection, parseBuchvideoObjectId } from "@/lib/buchvideo-db";
import { deliverBuchvideoMessage, getBuchvideoReviewUrl } from "@/lib/buchvideo-notifications";
import { BUCHVIDEO_FEEDBACK_TEXT_LIMIT, canSendBuchvideoFeedback } from "@/lib/buchvideo-types";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServerAccount } from "@/lib/server-auth";

const RECIPIENT = "Kopernikus";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const account = await getServerAccount();
    if (!account) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401 });

    const { id } = await params;
    const projectId = parseBuchvideoObjectId(id);
    if (!projectId) return NextResponse.json({ error: "Ungültige Projekt-ID." }, { status: 400 });

    const payload = (await request.json().catch(() => null)) as { text?: unknown; requestId?: unknown } | null;
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    if (!text || text.length > BUCHVIDEO_FEEDBACK_TEXT_LIMIT) {
      return NextResponse.json({ error: `Bitte gib Feedback mit 1 bis ${BUCHVIDEO_FEEDBACK_TEXT_LIMIT} Zeichen ein.` }, { status: 400 });
    }
    const requestId = payload?.requestId;
    if (typeof requestId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId)) {
      return NextResponse.json({ error: "Ungültige Feedback-Anfrage." }, { status: 400 });
    }
    if (!checkRateLimit(`buchvideo:feedback:${account.username}`, 5, 60_000)) {
      return NextResponse.json({ error: "Zu viele Meldungen in kurzer Zeit. Bitte warte einen Moment." }, { status: 429 });
    }

    const projects = await getBuchvideoProjectsCollection();
    const project = await projects.findOne({ _id: projectId });
    if (!project || !canManageBuchvideo(account, project)) {
      return NextResponse.json({ error: "Projekt nicht gefunden." }, { status: 404 });
    }
    if (!canSendBuchvideoFeedback(project)) {
      return NextResponse.json({ error: "Für Feedback muss mindestens ein fertiges Video vorliegen." }, { status: 409 });
    }

    // Keep retries for this submission in the same message, without trusting a client-chosen database ID.
    const messageKey = createHash("sha256")
      .update(JSON.stringify(["buchvideo-feedback", account.username, id, requestId, text]))
      .digest("hex");
    await deliverBuchvideoMessage({
      messageId: new ObjectId(messageKey.slice(0, 24)),
      createdAt: new Date(),
      senderUsername: account.username === RECIPIENT ? "BuchArena" : account.username,
      recipientUsername: RECIPIENT,
      subject: `Buchvideo-Feedback: ${project.slides.buchtitel}`,
      body: `Feedback von ${account.username} zum Buchvideo „${project.slides.buchtitel}“:\n\n${text}\n\nProjekt: ${getBuchvideoReviewUrl(id)}`,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[buchvideo/projects/[id]/feedback POST]", error);
    return NextResponse.json({ error: "Das Feedback konnte nicht gesendet werden. Bitte versuche es erneut." }, { status: 500 });
  }
}
