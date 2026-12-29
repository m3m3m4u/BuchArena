import { NextRequest, NextResponse } from "next/server";
import { getUsersCollection } from "@/lib/mongodb";
import { getServerAccount } from "@/lib/server-auth";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * GET /api/messages/search-users?q=abc
 * Returns active users whose username starts with the given query (case-insensitive).
 * Excludes the currently logged-in user.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getServerAccount();
    if (!user) {
      return NextResponse.json({ users: [] }, { status: 401 });
    }

    // Rate-Limiting: max 60 Suchen pro Minute pro User
    if (!checkRateLimit(`search-users:${user.username}`, 60, 60 * 1000)) {
      return NextResponse.json({ users: [] }, { status: 429 });
    }

    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q.length < 1) {
      return NextResponse.json({ users: [] });
    }

    const usersCol = await getUsersCollection();

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const list = await usersCol
      .find(
        {
          $and: [
            { $or: [{ status: { $exists: false } }, { status: "active" }] },
            {
              $or: [
                { username: { $regex: escaped, $options: "i" } },
                { "profile.name.value": { $regex: escaped, $options: "i" } },
                { "speakerProfile.name.value": { $regex: escaped, $options: "i" } },
                { "bloggerProfile.name.value": { $regex: escaped, $options: "i" } },
                { "testleserProfile.name.value": { $regex: escaped, $options: "i" } },
                { "lektorenProfile.name.value": { $regex: escaped, $options: "i" } },
                { "verlageProfile.name.value": { $regex: escaped, $options: "i" } },
                { displayName: { $regex: escaped, $options: "i" } },
              ],
            },
          ],
        },
        { projection: { _id: 0, username: 1, displayName: 1, "profile.name": 1, "lektorenProfile.name": 1, "verlageProfile.name": 1, "testleserProfile.name": 1, "bloggerProfile.name": 1, "speakerProfile.name": 1, "profile.profileImage": 1 } },
      )
      .sort({ username: 1 })
      .limit(15)
      .toArray();

    const publicVal = (field?: { value?: string; visibility?: string }) =>
      field?.visibility === "public" && field.value ? field.value : "";

    const users = list
      .filter((u) => u.username !== user.username)
      .map((u) => {
        const displayName =
          publicVal(u.profile?.name) ||
          publicVal(u.speakerProfile?.name) ||
          publicVal(u.bloggerProfile?.name) ||
          publicVal(u.testleserProfile?.name) ||
          publicVal(u.lektorenProfile?.name) ||
          publicVal(u.verlageProfile?.name) ||
          u.displayName ||
          u.username;
        return {
          username: u.username,
          displayName,
          profileImage: publicVal(u.profile?.profileImage),
        };
      });

    return NextResponse.json({ users });
  } catch {
    return NextResponse.json({ users: [] }, { status: 500 });
  }
}
