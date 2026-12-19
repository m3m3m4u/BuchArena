export const runtime = "nodejs";
import { activateCreator } from "@/lib/schreibwerkstatt/db/accounts";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { apiError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { hasPermission } from "@/lib/schreibwerkstatt/domain/access";
export async function POST(request: Request) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    if (!hasPermission({ userId: user._id, roles: user.roles }, "course:create")) {
      return Response.json(
        {
          error:
            "Für die Kurserstellung ist eine Freischaltung erforderlich. Kontaktiere uns auf Instagram (@bucharena365) oder per E-Mail an martina@kreativstudio.net.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    await activateCreator(await getSwDatabase(), user);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
