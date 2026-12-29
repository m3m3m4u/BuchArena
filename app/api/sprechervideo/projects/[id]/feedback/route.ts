import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { deliverBuchvideoMessage } from "@/lib/buchvideo-notifications";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServerAccount } from "@/lib/server-auth";
import { canManageSprechervideo } from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  parseSprechervideoObjectId,
} from "@/lib/sprechervideo-db";
import {
  canSendSprechervideoFeedback,
  SPRECHERVIDEO_FEEDBACK_TEXT_LIMIT,
} from "@/lib/sprechervideo-types";
import { getSprechervideoReviewUrl } from "@/lib/sprechervideo-worker";

export const runtime = "nodejs";

const RECIPIENT = "Kopernikus";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { error: "Bitte melde dich an." },
        { status: 401 },
      );
    }

    const { id } = await params;
    const projectId = parseSprechervideoObjectId(id);
    if (!projectId) {
      return NextResponse.json(
        { error: "Ungültige Projekt-ID." },
        { status: 400 },
      );
    }

    const payload = (await request.json().catch(() => null)) as {
      text?: unknown;
      requestId?: unknown;
    } | null;
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    if (!text || text.length > SPRECHERVIDEO_FEEDBACK_TEXT_LIMIT) {
      return NextResponse.json(
        {
          error: `Bitte gib Feedback mit 1 bis ${SPRECHERVIDEO_FEEDBACK_TEXT_LIMIT} Zeichen ein.`,
        },
        { status: 400 },
      );
    }
    const requestId = payload?.requestId;
    if (
      typeof requestId !== "string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)
    ) {
      return NextResponse.json(
        { error: "Ungültige Feedback-Anfrage." },
        { status: 400 },
      );
    }
    if (!checkRateLimit(`sprechervideo:feedback:${account.username}`, 5, 60_000)) {
      return NextResponse.json(
        { error: "Zu viele Meldungen in kurzer Zeit. Bitte warte einen Moment." },
        { status: 429 },
      );
    }

    const projects = await getSprechervideoProjectsCollection();
    const project = await projects.findOne({ _id: projectId });
    if (!project || !canManageSprechervideo(account, project)) {
      return NextResponse.json(
        { error: "Projekt nicht gefunden." },
        { status: 404 },
      );
    }
    if (!canSendSprechervideoFeedback(project)) {
      return NextResponse.json(
        { error: "Für Feedback muss mindestens ein fertiges Video vorliegen." },
        { status: 409 },
      );
    }

    const messageKey = createHash("sha256")
      .update(
        JSON.stringify([
          "sprechervideo-feedback",
          account.username,
          id,
          requestId,
          text,
        ]),
      )
      .digest("hex");
    await deliverBuchvideoMessage({
      messageId: new ObjectId(messageKey.slice(0, 24)),
      createdAt: new Date(),
      senderUsername: account.username === RECIPIENT ? "BuchArena" : account.username,
      recipientUsername: RECIPIENT,
      subject: `Sprechervideo-Feedback: ${project.slides.sprecherName}`,
      body: `Feedback von ${account.username} zur Sprechervorstellung „${project.slides.sprecherName}“:\n\n${text}\n\nProjekt: ${getSprechervideoReviewUrl(id)}`,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[sprechervideo/projects/[id]/feedback POST]", error);
    return NextResponse.json(
      {
        error:
          "Das Feedback konnte nicht gesendet werden. Bitte versuche es erneut.",
      },
      { status: 500 },
    );
  }
}
