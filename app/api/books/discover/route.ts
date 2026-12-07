import { NextRequest, NextResponse } from "next/server";
import { discoverBooks } from "@/lib/book-discovery";

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const age = params.get("age")?.trim();
    const result = await discoverBooks({
      q: params.get("q")?.trim(),
      genre: params.get("genre")?.trim(),
      age: age && Number.isFinite(Number(age)) ? Number(age) : undefined,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ message: "Bücher konnten nicht geladen werden." }, { status: 500 });
  }
}
