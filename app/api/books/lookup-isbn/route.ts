import { NextResponse } from "next/server";
import { lookupBookByIsbn } from "@/lib/book-fetcher";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    if (!checkRateLimit(`lookup-isbn:${ip}`, 30, 60_000)) {
      return NextResponse.json({ message: "Zu viele Anfragen. Bitte kurz warten." }, { status: 429 });
    }
    const { searchParams } = new URL(request.url);
    const isbn = searchParams.get("isbn");

    if (!isbn) {
      return NextResponse.json({ message: "Parameter 'isbn' fehlt." }, { status: 400 });
    }

    const data = await lookupBookByIsbn(isbn);
    if (!data) {
      return NextResponse.json({ message: "Keine Buchdaten für diese ISBN gefunden." }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("API /api/books/lookup-isbn Fehler:", error);
    return NextResponse.json({ message: "Serverfehler beim Abrufen der Buchdaten." }, { status: 500 });
  }
}
