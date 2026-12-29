import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getBucharenaSprecherCollection } from "@/lib/bucharena-db";
import { getServerAccount, requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const account = await getServerAccount();
    if (!account) return NextResponse.json({ success: false, error: "Nicht angemeldet." }, { status: 401 });
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) return NextResponse.json({ success: false, error: "Ungültige ID." }, { status: 400 });
    const col = await getBucharenaSprecherCollection();
    const text = await col.findOne({ _id: new ObjectId(id) });
    if (!text) return NextResponse.json({ success: false, error: "Text nicht gefunden" }, { status: 404 });
    return NextResponse.json({ success: true, text });
  } catch (error) {
    console.error("Fehler beim Laden:", error);
    return NextResponse.json({ success: false, error: "Fehler beim Laden" }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const account = await getServerAccount();
    if (!account) return NextResponse.json({ success: false, error: "Bitte zuerst anmelden." }, { status: 401 });
    const isAdmin = account.role === "ADMIN" || account.role === "SUPERADMIN";
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) return NextResponse.json({ success: false, error: "Ungültige ID." }, { status: 400 });
    const body = await request.json();

    const col = await getBucharenaSprecherCollection();
    const text = await col.findOne({ _id: new ObjectId(id) });
    if (!text) return NextResponse.json({ success: false, error: "Text nicht gefunden" }, { status: 404 });

    const updateDoc: Record<string, unknown> = { updatedAt: new Date() };
    const bookedBy = (text as { bookedBy?: string }).bookedBy;
    const isOwner = Boolean(bookedBy && bookedBy === account.username);

    if (body.sprecherName !== undefined) {
      if (typeof body.sprecherName !== "string" || body.sprecherName.trim().length > 120) return NextResponse.json({ success: false, error: "Ungültiger Sprechername." }, { status: 400 });
      const nextName = body.sprecherName.trim();
      if (!isAdmin) {
        if (nextName) {
          if (text.status !== "offen" && !isOwner) {
            return NextResponse.json({ success: false, error: "Dieser Text ist bereits von jemand anderem gebucht." }, { status: 409 });
          }
          if (!bookedBy) updateDoc.bookedBy = account.username;
        } else {
          if (!isOwner && text.status !== "offen") {
            return NextResponse.json({ success: false, error: "Nur die buchende Person oder ein Admin kann die Buchung aufheben." }, { status: 403 });
          }
          updateDoc.bookedBy = null;
        }
      }
      updateDoc.sprecherName = nextName;
      if (nextName && !text.bookedAt) {
        updateDoc.bookedAt = new Date();
        updateDoc.status = "gebucht";
      } else if (!nextName) {
        updateDoc.bookedAt = null;
        if (text.mp3Files.length === 0) {
          updateDoc.status = "offen";
        }
      }
    }

    if (body.status !== undefined) {
      const admin = await requireAdmin();
      if (!admin) return NextResponse.json({ success: false, error: "Nur Administratoren können den Status ändern" }, { status: 403 });
      if (["offen", "gebucht", "erledigt"].includes(body.status)) {
        updateDoc.status = body.status;
        if (body.status === "offen") {
          updateDoc.sprecherName = null;
          updateDoc.bookedAt = null;
        }
      }
    }

    if (body.title !== undefined) {
      const admin = await requireAdmin();
      if (!admin) return NextResponse.json({ success: false, error: "Nur Administratoren können den Titel ändern" }, { status: 403 });
      updateDoc.title = body.title;
    }

    const result = await col.findOneAndUpdate({ _id: new ObjectId(id) }, { $set: updateDoc }, { returnDocument: "after" });
    return NextResponse.json({ success: true, text: result });
  } catch (error) {
    console.error("Fehler beim Aktualisieren:", error);
    return NextResponse.json({ success: false, error: "Fehler beim Aktualisieren" }, { status: 500 });
  }
}
