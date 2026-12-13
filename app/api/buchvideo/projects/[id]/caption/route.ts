import { NextResponse } from "next/server";
import { generateBuchvideoCaption } from "@/lib/buchvideo-caption-ai";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/buchvideo/projects/[id]/caption — Caption per KI-Service generieren */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    const dto = serializeBuchvideoProject(doc);
    const caption = await generateBuchvideoCaption(dto);
    const now = new Date();

    await col.updateOne(
      { _id: oid },
      {
        $set: {
          caption: {
            text: caption.text,
            provider: caption.provider,
            aiConnected: caption.aiConnected,
            promptPreview: caption.promptPreview,
            generatedAt: now,
            updatedAt: now,
          },
          updatedAt: now,
        },
      },
    );

    const updated = await col.findOne({ _id: oid });
    return NextResponse.json({
      success: true,
      caption,
      project: updated ? serializeBuchvideoProject(updated) : null,
    });
  } catch (err) {
    console.error("[buchvideo/projects/[id]/caption POST]", err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Fehler bei der Caption-Generierung.",
      },
      { status: 500 },
    );
  }
}

/** PATCH /api/buchvideo/projects/[id]/caption — manuell bearbeitete Caption speichern */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 5000) : "";
    const now = new Date();

    await col.updateOne(
      { _id: oid },
      {
        $set: {
          caption: {
            text,
            provider: doc.caption?.provider ?? "manual",
            aiConnected: doc.caption?.aiConnected ?? false,
            promptPreview: doc.caption?.promptPreview,
            generatedAt: doc.caption?.generatedAt,
            updatedAt: now,
          },
          updatedAt: now,
        },
      },
    );

    const updated = await col.findOne({ _id: oid });
    return NextResponse.json({
      success: true,
      project: updated ? serializeBuchvideoProject(updated) : null,
    });
  } catch (err) {
    console.error("[buchvideo/projects/[id]/caption PATCH]", err);
    return NextResponse.json(
      { success: false, error: "Fehler beim Speichern der Caption." },
      { status: 500 },
    );
  }
}
