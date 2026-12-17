// Usage: node --import tsx scripts/cleanup-buy-links.mjs [--apply]
// Default: read-only Dry-Run. --apply schreibt die Bereinigungen in die Datenbank.
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import {
  extractBuyLinksFromEntry,
  normalizeBuyLinkUrl,
  sanitizeBuyLinks,
} from "../lib/books.ts";

dotenv.config({ path: ".env.local", quiet: true });

const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error("MONGODB_URI ist nicht konfiguriert.");
}

const dbName = process.env.MONGODB_DB || "bucharena";
const client = new MongoClient(uri);

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

try {
  await client.connect();
  const db = client.db(dbName);

  const booksCol = db.collection("books");
  const books = await booksCol
    .find(
      {},
      { projection: { title: 1, ownerUsername: 1, buyLinks: 1, amazonOverrideUrl: 1 } },
    )
    .toArray();

  let bookChanges = 0;
  for (const book of books) {
    if (book.buyLinks !== undefined && !Array.isArray(book.buyLinks)) {
      throw new Error(`Unerwarteter buyLinks-Typ bei Buch ${book._id}: ${typeof book.buyLinks}`);
    }

    const currentLinks = Array.isArray(book.buyLinks) ? book.buyLinks : [];
    for (const item of currentLinks) {
      if (typeof item !== "string") {
        throw new Error(`Nicht-String-Eintrag in buyLinks bei Buch ${book._id}: ${JSON.stringify(item)}`);
      }
    }

    const cleanedLinks = sanitizeBuyLinks(currentLinks, Math.max(20, currentLinks.length * 2));
    const setFields = {};
    const unsetFields = {};

    if (!arraysEqual(currentLinks, cleanedLinks)) {
      setFields.buyLinks = cleanedLinks;
    }

    if (typeof book.amazonOverrideUrl === "string" && book.amazonOverrideUrl.length > 0) {
      const normalizedOverride = normalizeBuyLinkUrl(book.amazonOverrideUrl);
      if (!normalizedOverride) {
        unsetFields.amazonOverrideUrl = "";
      } else if (normalizedOverride !== book.amazonOverrideUrl) {
        setFields.amazonOverrideUrl = normalizedOverride;
      }
    }

    const hasSet = Object.keys(setFields).length > 0;
    const hasUnset = Object.keys(unsetFields).length > 0;
    if (hasSet || hasUnset) {
      bookChanges++;
      console.log(`\n[books] ${book._id} | ${book.title} (${book.ownerUsername})`);
      if (hasSet && "buyLinks" in setFields) {
        console.log("  buyLinks alt:", JSON.stringify(currentLinks));
        console.log("  buyLinks neu:", JSON.stringify(setFields.buyLinks));
      }
      if (hasSet && "amazonOverrideUrl" in setFields) {
        console.log("  amazonOverrideUrl alt:", JSON.stringify(book.amazonOverrideUrl));
        console.log("  amazonOverrideUrl neu:", JSON.stringify(setFields.amazonOverrideUrl));
      }
      if (hasUnset && "amazonOverrideUrl" in unsetFields) {
        console.log("  amazonOverrideUrl entfernen:", JSON.stringify(book.amazonOverrideUrl.slice(0, 120)));
      }

      if (apply) {
        const update = {};
        if (hasSet) update.$set = setFields;
        if (hasUnset) update.$unset = unsetFields;
        await booksCol.updateOne({ _id: book._id }, update);
      }
    }
  }

  const subsCol = db.collection("buch_der_woche_submissions");
  const subs = await subsCol
    .find(
      { buyUrl: { $exists: true, $type: "string", $ne: "" } },
      { projection: { title: 1, username: 1, buyUrl: 1 } },
    )
    .toArray();

  let subChanges = 0;
  for (const sub of subs) {
    const cleaned = extractBuyLinksFromEntry(sub.buyUrl)[0] ?? "";
    if (cleaned !== sub.buyUrl) {
      subChanges++;
      console.log(`\n[buch_der_woche_submissions] ${sub._id} | ${sub.title} (${sub.username})`);
      console.log("  buyUrl alt:", JSON.stringify(sub.buyUrl));
      console.log("  buyUrl neu:", JSON.stringify(cleaned));

      if (apply) {
        await subsCol.updateOne({ _id: sub._id }, { $set: { buyUrl: cleaned } });
      }
    }
  }

  console.log(
    `\nErgebnis (${apply ? "APPLY" : "DRY-RUN"}): ${bookChanges} Bücher, ${subChanges} BDW-Bewerbungen geändert.`,
  );
} finally {
  await client.close();
}
