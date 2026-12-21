import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import { decryptSecret } from "@/lib/social-publisher-crypto";
import { getSocialAccountsCollection } from "@/lib/social-publisher-db";
import { fetchInstagramProfilePicture } from "@/lib/social-publisher-meta";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await requirePublisherAccess();
  if (!viewer) return new NextResponse(null, { status: 403 });

  const { id } = await params;
  if (!ObjectId.isValid(id)) return new NextResponse(null, { status: 404 });

  const accounts = await getSocialAccountsCollection();
  const filter = {
    _id: new ObjectId(id),
    ownerUsername: viewer.username,
    platform: "instagram" as const,
    status: "active" as const,
  };
  const account = await accounts.findOne(filter);
  if (!account) return new NextResponse(null, { status: 404 });

  let url: string | null;
  try {
    url = await fetchInstagramProfilePicture(
      account.externalAccountId,
      decryptSecret(account.encryptedAccessToken),
      account.authProvider === "instagram_login" ? "instagram" : "facebook",
    );
  } catch {
    return new NextResponse(null, { status: 502 });
  }
  if (!url) return new NextResponse(null, { status: 404 });

  if (url !== account.profilePictureUrl) {
    // Do not overwrite a newer connection, and let the image load even if saving the URL fails.
    await accounts.updateOne(
      { ...filter, encryptedAccessToken: account.encryptedAccessToken },
      { $set: { profilePictureUrl: url } },
    ).catch(() => undefined);
  }
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, no-store" } });
}
