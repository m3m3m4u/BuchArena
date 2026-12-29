import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

/** GET – Öffentliche Statistiken: Anzahl Bücher, Autoren, Blogger, Sprecher */
export async function GET() {
  try {
    const db = await getDatabase();
    const users = db.collection("users");

    const activeOnly = { $or: [{ status: { $exists: false } }, { status: "active" }] };

    const [bookCount, authorCount, bloggerCount, speakerCount, testleserCount, lektorenCount, verlageCount] = await Promise.all([
      db.collection("books").countDocuments({}),
      users.countDocuments({ ...activeOnly, "profile.name.value": { $exists: true, $ne: "" }, "profile.deaktiviert": { $ne: true } }),
      users.countDocuments({ ...activeOnly, "bloggerProfile.name.value": { $exists: true, $ne: "" }, "bloggerProfile.deaktiviert": { $ne: true } }),
      users.countDocuments({ ...activeOnly, "speakerProfile.name.value": { $exists: true, $ne: "" }, "speakerProfile.deaktiviert": { $ne: true } }),
      users.countDocuments({ ...activeOnly, "testleserProfile.name.value": { $exists: true, $ne: "" }, "testleserProfile.deaktiviert": { $ne: true } }),
      users.countDocuments({ ...activeOnly, "lektorenProfile.name.value": { $exists: true, $ne: "" }, "lektorenProfile.deaktiviert": { $ne: true } }),
      users.countDocuments({ ...activeOnly, "verlageProfile.name.value": { $exists: true, $ne: "" }, "verlageProfile.deaktiviert": { $ne: true } }),
    ]);

    const res = NextResponse.json({ bookCount, authorCount, bloggerCount, speakerCount, testleserCount, lektorenCount, verlageCount });
    res.headers.set("Cache-Control", "public, s-maxage=120, stale-while-revalidate=600");
    return res;
  } catch {
    return NextResponse.json({ error: "Fehler beim Laden" }, { status: 500 });
  }
}
