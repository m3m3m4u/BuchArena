export const runtime = "nodejs";
import { connection } from "next/server";
import { apiError } from "@/lib/schreibwerkstatt/api";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { selectCatalog } from "@/lib/schreibwerkstatt/db/catalog-selection";
import { categorySuggestions } from "@/lib/schreibwerkstatt/domain/category-suggestions";

export async function GET() {
  await connection();
  try {
    const values = (await selectCatalog(await getSwDatabase(), { language: "de" })).categories.map(
      (category: { name: string }) => category.name,
    );
    return Response.json({ categories: categorySuggestions(values) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
