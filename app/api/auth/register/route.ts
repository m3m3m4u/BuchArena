import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { getUsersCollection, isDuplicateKeyError } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rate-limit";

type RegisterPayload = {
  username?: string;
  email?: string;
  password?: string;
  newsletterOptIn?: boolean;
  website?: string; // Honeypot-Feld: Wenn ausgefüllt, ist es ein Bot
};

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for") ?? "unknown";
    if (!checkRateLimit(`register:${ip}`, 5, 60 * 60 * 1000)) {
      return NextResponse.json(
        { message: "Zu viele Registrierungsversuche. Bitte warte eine Stunde." },
        { status: 429 }
      );
    }

    const body = (await request.json()) as RegisterPayload;

    // Honeypot: Wenn ausgefüllt, lautlos erfolgreichen Status vortäuschen, aber nichts anlegen
    if (body.website && body.website.trim().length > 0) {
      return NextResponse.json(
        { message: "Registrierung erfolgreich. Du kannst dich jetzt einloggen." },
        { status: 201 }
      );
    }
    const username = body.username?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password?.trim();

    if (!username || !email || !password) {
      return NextResponse.json(
        { message: "Bitte Benutzername, E-Mail und Passwort eingeben." },
        { status: 400 }
      );
    }

    if (username.length < 3 || username.length > 30) {
      return NextResponse.json(
        { message: "Der Benutzername muss zwischen 3 und 30 Zeichen lang sein." },
        { status: 400 }
      );
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      return NextResponse.json(
        { message: "Der Benutzername darf nur Buchstaben, Zahlen, - und _ enthalten." },
        { status: 400 }
      );
    }

    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(email) || email.length > 254) {
      return NextResponse.json(
        { message: "Bitte eine gültige E-Mail-Adresse eingeben." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { message: "Das Passwort muss mindestens 8 Zeichen haben." },
        { status: 400 }
      );
    }

    const users = await getUsersCollection();
    const existingUser = await users.findOne(
      { $or: [{ username }, { email }] },
      { projection: { _id: 1 } }
    );

    if (existingUser) {
      return NextResponse.json(
        { message: "Benutzername oder E-Mail ist bereits vergeben." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const insertResult = await users.insertOne({
      username,
      email,
      passwordHash,
      role: "USER",
      createdAt: new Date(),
      newsletterOptIn: !!body.newsletterOptIn,
    });

    // Optional affiliate attribution for Schreibwerkstatt referrals (never blocks registration).
    try {
      const cookieHeader = request.headers.get("cookie") ?? "";
      const match = /(?:^|;\s*)bucharena_sw_referral=([^;]+)/.exec(cookieHeader);
      const token = match ? decodeURIComponent(match[1]) : null;
      if (token) {
        const [{ getSwDatabase }, { ensureSwUser }, { attributeAffiliateRegistration }] = await Promise.all([
          import("@/lib/schreibwerkstatt/db/client"),
          import("@/lib/schreibwerkstatt/auth"),
          import("@/lib/schreibwerkstatt/db/affiliates"),
        ]);
        const swDb = await getSwDatabase();
        const swUser = await ensureSwUser(swDb, {
          username,
          email,
          role: "USER",
          userId: insertResult.insertedId.toString(),
        });
        await attributeAffiliateRegistration(swDb, swUser, token);
      }
    } catch {
      // Non-fatal: registration always succeeds independently of affiliate tracking.
    }

    return NextResponse.json(
      { message: "Registrierung erfolgreich. Du kannst dich jetzt einloggen." },
      { status: 201 }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { message: "Benutzername oder E-Mail ist bereits vergeben." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { message: "Registrierung fehlgeschlagen." },
      { status: 500 }
    );
  }
}
