import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import { decryptSecret } from "@/lib/social-publisher-crypto";
import {
  getSocialAccountsCollection,
  getSocialPostsCollection,
  getSocialSlotsCollection,
} from "@/lib/social-publisher-db";
import { revokeMetaAccess } from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ message: "Ungültige Konto-ID." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const purgePosts = searchParams.get("purgePosts") === "1";

  const accountsCol = await getSocialAccountsCollection();
  const target = await accountsCol.findOne({
    _id: new ObjectId(id),
    ownerUsername: account.username,
  });

  if (!target) {
    return NextResponse.json({ message: "Konto nicht gefunden." }, { status: 404 });
  }

  // Nur bei Facebook-Login über graph.facebook.com widerrufen (sofern keine weiteren Verknüpfungen bestehen)
  if (target.authProvider !== "instagram_login" && target.metaUserId) {
    const siblingCount = await accountsCol.countDocuments({
      ownerUsername: account.username,
      metaUserId: target.metaUserId,
      _id: { $ne: target._id },
    });
    if (siblingCount === 0) {
      try {
        const token = decryptSecret(target.encryptedAccessToken);
        await revokeMetaAccess(token);
      } catch {
        // Best effort
      }
    }
  }

  const [postsCol, slotsCol] = await Promise.all([
    getSocialPostsCollection(),
    getSocialSlotsCollection(),
  ]);

  if (purgePosts) {
    await Promise.all([
      postsCol.deleteMany({
        ownerUsername: account.username,
        accountId: target._id,
      }),
      slotsCol.deleteMany({
        ownerUsername: account.username,
        accountId: target._id,
      }),
    ]);
  } else {
    await postsCol.updateMany(
      {
        ownerUsername: account.username,
        accountId: target._id,
        status: "scheduled",
      },
      {
        $set: {
          status: "cancelled",
          errorMessage: "Verknüpftes Social-Media-Konto wurde getrennt.",
          updatedAt: new Date(),
        },
      },
    );
  }

  await accountsCol.deleteOne({ _id: target._id, ownerUsername: account.username });
  return NextResponse.json({
    message: purgePosts
      ? "Konto getrennt, Access-Token sowie verknüpfte Beiträge und Zeitslots gelöscht."
      : "Konto getrennt und Access-Token gelöscht.",
  });
}
