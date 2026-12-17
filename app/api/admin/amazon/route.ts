import { NextResponse } from "next/server";
import { ObjectId, type UpdateFilter } from "mongodb";
import { getBooksCollection, getUsersCollection } from "@/lib/mongodb";
import {
  applyAmazonOverride,
  getAllAmazonLinks,
  normalizeBuyLinkUrl,
  toAmazonAffiliateUrl,
  type BookDocument,
} from "@/lib/books";
import { requireSuperAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

async function requireKopernikus() {
  const account = await requireSuperAdmin();
  if (!account || account.username !== "Kopernikus") {
    return null;
  }
  return account;
}

export async function GET() {
  try {
    const account = await requireKopernikus();
    if (!account) {
      return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
    }

    const usersCol = await getUsersCollection();
    const unclaimedUsers = await usersCol
      .find({ isUnclaimed: true }, { projection: { username: 1 } })
      .toArray();
    const unclaimedUsernames = new Set(unclaimedUsers.map((u) => u.username));

    const col = await getBooksCollection();
    const allBooks = await col
      .find({
        $or: [
          { buyLinks: { $elemMatch: { $regex: "amazon|amzn\\.to|amzn\\.eu", $options: "i" } } },
          { amazonOverrideUrl: { $exists: true, $ne: "" } },
        ],
      })
      .sort({ title: 1, ownerUsername: 1 })
      .toArray();

    // Katalogautoren und unbeanspruchte Bücher ausschließen (haben bereits BuchArena-Affiliate-Links)
    const registeredBooks = allBooks.filter(
      (b) => b.isUnclaimed !== true && !unclaimedUsernames.has(b.ownerUsername)
    );
    const unclaimedExcludedCount = allBooks.length - registeredBooks.length;

    return NextResponse.json({
      books: registeredBooks.map((book) => ({
        id: book._id?.toString() ?? "",
        title: book.title,
        author: book.ownerUsername,
        amazonUrls: getAllAmazonLinks(book.buyLinks),
        amazonUrlOverride: book.amazonOverrideUrl ?? "",
        effectiveAmazonUrls: getAllAmazonLinks(applyAmazonOverride(book.buyLinks, book.amazonOverrideUrl)),
      })),
      unclaimedExcludedCount,
    });
  } catch (error) {
    console.error("Fehler beim Laden der Amazon-Links:", error);
    return NextResponse.json({ message: "Amazon-Links konnten nicht geladen werden." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const account = await requireKopernikus();
    if (!account) {
      return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
    }

    const body = (await request.json()) as { id?: string; amazonUrlOverride?: string };
    const id = body.id?.trim();
    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json({ message: "Ungültige Buch-ID." }, { status: 400 });
    }

    const rawOverrideUrl = body.amazonUrlOverride?.trim() ?? "";
    let overrideUrl = "";
    if (rawOverrideUrl) {
      const normalizedOverride = normalizeBuyLinkUrl(rawOverrideUrl);
      if (!normalizedOverride) {
        return NextResponse.json(
          { message: "Ungültiger Amazon-Link. Bitte eine gültige URL (z. B. https://www.amazon.de/...) eingeben." },
          { status: 400 }
        );
      }
      overrideUrl = toAmazonAffiliateUrl(normalizedOverride);
    }

    const col = await getBooksCollection();
    const update: UpdateFilter<BookDocument> = overrideUrl
      ? {
          $set: {
            amazonOverrideUrl: overrideUrl,
          },
        }
      : {
          $unset: { amazonOverrideUrl: true },
        };

    const result = await col.findOneAndUpdate(
      { _id: new ObjectId(id) },
      update,
      { returnDocument: "after" }
    );

    if (!result) {
      return NextResponse.json({ message: "Buch nicht gefunden." }, { status: 404 });
    }

    return NextResponse.json({
      message: "Amazon-Link gespeichert.",
      book: {
        id: result._id?.toString() ?? id,
        title: result.title,
        author: result.ownerUsername,
        amazonUrls: getAllAmazonLinks(result.buyLinks),
        amazonUrlOverride: result.amazonOverrideUrl ?? "",
        effectiveAmazonUrls: getAllAmazonLinks(applyAmazonOverride(result.buyLinks, result.amazonOverrideUrl)),
      },
    });
  } catch (error) {
    console.error("Fehler beim Speichern des Amazon-Overrides:", error);
    return NextResponse.json({ message: "Amazon-Link konnte nicht gespeichert werden." }, { status: 500 });
  }
}