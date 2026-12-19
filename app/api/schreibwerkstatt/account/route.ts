export const runtime = "nodejs";
import { currentIdentity } from "@/lib/schreibwerkstatt/auth";
import { apiError } from "@/lib/schreibwerkstatt/api";

export async function GET(request: Request) {
  try {
    const identity = await currentIdentity(request.headers);
    const user = identity?.user;
    return Response.json(
      {
        user: user
          ? {
              id: user._id,
              name: user.name,
              email: user.email,
              roles: user.roles,
              managedStudent: false,
            }
          : null,
        impersonation: null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
