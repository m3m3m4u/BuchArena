import bcrypt from "bcryptjs";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { getUsersCollection } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rate-limit";

type ResetPayload = {
  token?: string;
  password?: string;
};

/** Hash a reset token with SHA-256 to match stored hash. */
function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    if (!checkRateLimit(`reset-password:${ip}`, 10, 60 * 60 * 1000)) {
      return NextResponse.json(
        { message: "Zu viele Versuche. Bitte warte eine Stunde." },
        { status: 429 },
      );
    }
    const body = (await request.json()) as ResetPayload;
    const token = body.token?.trim();
    const password = body.password?.trim();

    if (!token || !password) {
      return NextResponse.json(
        { message: "Token und neues Passwort sind erforderlich." },
        { status: 400 },
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { message: "Das Passwort muss mindestens 8 Zeichen haben." },
        { status: 400 },
      );
    }

    const users = await getUsersCollection();
    const tokenHash = hashToken(token);
    const user = await users.findOne(
      {
        resetToken: tokenHash,
        resetTokenExpiresAt: { $gt: new Date() },
      },
      { projection: { username: 1 } },
    );

    if (!user) {
      return NextResponse.json(
        { message: "Ungültiger oder abgelaufener Link." },
        { status: 400 },
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await users.updateOne(
      { username: user.username },
      {
        $set: { passwordHash },
        $inc: { sessionVersion: 1 },
        $unset: { resetToken: "", resetTokenExpiresAt: "" },
      },
    );

    return NextResponse.json({
      message: "Passwort wurde erfolgreich zurückgesetzt. Du kannst dich jetzt einloggen.",
    });
  } catch (err) {
    console.error("Reset-password error:", err);
    return NextResponse.json(
      { message: "Passwort-Reset fehlgeschlagen." },
      { status: 500 },
    );
  }
}
