export const runtime = "nodejs";
import { activateCreator } from "@/lib/schreibwerkstatt/db/accounts";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { apiError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    await activateCreator(await getSwDatabase(), user);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
