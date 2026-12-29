import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseBuchArenaCSV } from "@/lib/bucharena-types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const csvPath = path.join(process.cwd(), "public", "data", "bucharena.csv");
    let csvContent: string;
    try {
      csvContent = await readFile(csvPath, "utf8");
    } catch {
      return NextResponse.json(
        {
          success: false,
          error:
            "BuchArena CSV-Datei nicht gefunden. Bitte lege die Datei unter public/data/bucharena.csv ab.",
        },
        { status: 404 }
      );
    }

    const books = parseBuchArenaCSV(csvContent);

    const { searchParams } = new URL(request.url);
    const buchId = searchParams.get("id");

    if (buchId) {
      const book = books.find((b) => b.id === buchId);
      if (!book) {
        return NextResponse.json(
          { success: false, error: "Buch nicht gefunden" },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, book });
    }

    return NextResponse.json({ success: true, books });
  } catch (error) {
    console.error("Fehler beim Laden der BuchArena:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler",
      },
      { status: 500 }
    );
  }
}
