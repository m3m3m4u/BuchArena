import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server-auth";
import {
  getSprechervideoProjectsCollection,
  parseSprechervideoObjectId,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";
import {
  buildCustomSprechervideoVariantSpec,
  getMissingSprechervideoAudioSlides,
  STANDARD_SPRECHERVIDEO_VARIANTS,
  type SprechervideoAspect,
  type SprechervideoVariantSpec,
} from "@/lib/sprechervideo-types";
import { enqueueSprechervideoRenderJob } from "@/lib/sprechervideo-worker";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/sprechervideo/projects/[id]/render — Admin triggert Standard- oder Custom-Rendering */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseSprechervideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getSprechervideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }
    if (
      doc.status === "audio_ready" ||
      doc.status === "rendering" ||
      doc.status === "published"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Das Projekt wird bereits gerendert oder ist veröffentlicht.",
        },
        { status: 409 },
      );
    }

    const body = await request.json().catch(() => ({}));
    let variants: SprechervideoVariantSpec[] = STANDARD_SPRECHERVIDEO_VARIANTS;

    if (body.mode === "custom") {
      const aspect: SprechervideoAspect =
        body.aspect === "16:9" ? "16:9" : "9:16";
      try {
        variants = [
          buildCustomSprechervideoVariantSpec(
            aspect,
            body.slides,
            typeof body.label === "string" ? body.label : undefined,
          ),
        ];
      } catch (err) {
        return NextResponse.json(
          {
            success: false,
            error: err instanceof Error ? err.message : "Ungültige Auswahl",
          },
          { status: 400 },
        );
      }
    } else if (typeof body.variantKey === "string") {
      const found = STANDARD_SPRECHERVIDEO_VARIANTS.find(
        (v) => v.key === body.variantKey,
      );
      if (found) {
        variants = [found];
      }
    }

    const missingSlides = new Set(
      getMissingSprechervideoAudioSlides(
        variants.flatMap((variant) => variant.slides),
        doc.slideAudios,
      ),
    );
    if (missingSlides.size > 0) {
      const list = Array.from(missingSlides)
        .sort((a, b) => a - b)
        .join(", ");
      return NextResponse.json(
        { success: false, error: `Audio für Folie ${list} fehlt noch.` },
        { status: 400 },
      );
    }

    const jobId = await enqueueSprechervideoRenderJob(
      oid,
      variants,
      admin.username,
    );
    if (!jobId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Das Projekt wurde inzwischen geändert. Bitte versuche es erneut.",
        },
        { status: 409 },
      );
    }

    const updated = await col.findOne({ _id: oid });
    return NextResponse.json({
      success: true,
      jobId,
      project: updated ? serializeSprechervideoProject(updated) : null,
    });
  } catch (err) {
    console.error("[sprechervideo/projects/[id]/render POST]", err);
    return NextResponse.json(
      { success: false, error: "Fehler beim Starten des Renderings." },
      { status: 500 },
    );
  }
}
