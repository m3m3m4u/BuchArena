// Usage: node --import tsx scripts/affiliatize-amazon-links.mjs [--apply]
// Default: read-only Dry-Run. --apply schreibt die Affiliate-Links in die Datenbank.
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { isAmazonShortlink, resolveAmazonShortlink } from "../lib/amazon-affiliate.ts";
import {
  getAmazonPartnerTag,
  normalizeBuyLinkUrl,
  toAmazonAffiliateUrl,
} from "../lib/books.ts";

dotenv.config({ path: ".env.local", quiet: true });

const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error("MONGODB_URI ist nicht konfiguriert.");
}

const dbName = process.env.MONGODB_DB || "bucharena";
const tag = getAmazonPartnerTag();
const client = new MongoClient(uri);

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveWithRetry(url) {
  let resolved = await resolveAmazonShortlink(url, { timeoutMs: 6000 });
  if (!resolved) {
    await sleep(500);
    resolved = await resolveAmazonShortlink(url, { timeoutMs: 8000 });
  }
  return resolved;
}

async function resolveAllShortlinks(shortlinks) {
  const map = new Map();
  const list = [...shortlinks];
  const concurrency = 6;
  let index = 0;
  let resolvedDe = 0;
  let resolvedNonDe = 0;
  let unresolved = 0;
  const unresolvedList = [];

  async function worker() {
    while (index < list.length) {
      const i = index++;
      const url = list[i];
      const target = await resolveWithRetry(url);
      if (target) {
        try {
          const host = new URL(target).hostname.toLowerCase();
          if (host === "amazon.de" || host.endsWith(".amazon.de")) {
            map.set(url, toAmazonAffiliateUrl(target, tag));
            resolvedDe++;
          } else {
            resolvedNonDe++;
          }
        } catch {
          unresolved++;
          unresolvedList.push(url);
        }
      } else {
        unresolved++;
        unresolvedList.push(url);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, list.length || 1) }, () => worker()));
  return { map, total: list.length, resolvedDe, resolvedNonDe, unresolved, unresolvedList };
}

function transformUrl(rawUrl, shortlinkMap) {
  const normalized = normalizeBuyLinkUrl(rawUrl);
  if (!normalized) return rawUrl;
  if (shortlinkMap.has(normalized)) {
    return shortlinkMap.get(normalized);
  }
  return toAmazonAffiliateUrl(normalized, tag);
}

try {
  await client.connect();
  const db = client.db(dbName);

  const booksCol = db.collection("books");
  const subsCol = db.collection("buch_der_woche_submissions");
  const histCol = db.collection("buch_der_woche_history");
  const settingsCol = db.collection("settings");

  const books = await booksCol
    .find({}, { projection: { title: 1, ownerUsername: 1, isUnclaimed: 1, buyLinks: 1 } })
    .toArray();
  const subs = await subsCol
    .find({ buyUrl: { $exists: true, $type: "string", $ne: "" } }, { projection: { title: 1, buyUrl: 1 } })
    .toArray();
  const hist = await histCol
    .find({ buyUrl: { $exists: true, $type: "string", $ne: "" } }, { projection: { title: 1, buyUrl: 1 } })
    .toArray();
  const bdwSetting = await settingsCol.findOne({ key: "buchDerWoche" });

  // Collect all unique shortlinks
  const shortlinks = new Set();
  for (const b of books) {
    for (const link of Array.isArray(b.buyLinks) ? b.buyLinks : []) {
      const normalized = normalizeBuyLinkUrl(link);
      if (normalized && isAmazonShortlink(normalized)) shortlinks.add(normalized);
    }
  }
  for (const doc of [...subs, ...hist]) {
    const normalized = normalizeBuyLinkUrl(doc.buyUrl);
    if (normalized && isAmazonShortlink(normalized)) shortlinks.add(normalized);
  }
  if (bdwSetting?.value?.buyUrl) {
    const normalized = normalizeBuyLinkUrl(bdwSetting.value.buyUrl);
    if (normalized && isAmazonShortlink(normalized)) shortlinks.add(normalized);
  }

  console.log(`Partner-Tag: ${tag}`);
  console.log(`Eindeutige Amazon-Kurzlinks gefunden: ${shortlinks.size}`);
  const resolution = await resolveAllShortlinks(shortlinks);
  console.log(
    `Kurzlink-Auflösung: ${resolution.resolvedDe} -> amazon.de, ${resolution.resolvedNonDe} -> nicht-DE, ${resolution.unresolved} nicht auflösbar`,
  );
  if (resolution.unresolvedList.length > 0) {
    console.log("Nicht aufgelöste Kurzlinks (Beispiele):", resolution.unresolvedList.slice(0, 15));
  }

  let booksChanged = 0;
  let booksUnclaimedChanged = 0;
  let booksRegisteredChanged = 0;
  const sampleBookChanges = [];

  for (const book of books) {
    const current = Array.isArray(book.buyLinks) ? book.buyLinks : [];
    if (current.length === 0) continue;

    const transformed = [];
    const seen = new Set();
    for (const link of current) {
      const next = transformUrl(link, resolution.map);
      if (!seen.has(next)) {
        seen.add(next);
        transformed.push(next);
      }
    }

    if (!arraysEqual(current, transformed)) {
      booksChanged++;
      if (book.isUnclaimed) booksUnclaimedChanged++;
      else booksRegisteredChanged++;
      if (sampleBookChanges.length < 10) {
        sampleBookChanges.push({ id: String(book._id), title: book.title, alt: current, neu: transformed });
      }
      if (apply) {
        await booksCol.updateOne({ _id: book._id }, { $set: { buyLinks: transformed } });
      }
    }
  }

  let subsChanged = 0;
  for (const sub of subs) {
    const next = transformUrl(sub.buyUrl, resolution.map);
    if (next !== sub.buyUrl) {
      subsChanged++;
      console.log(`[BDW submission] ${sub._id} | ${sub.title}: ${sub.buyUrl} -> ${next}`);
      if (apply) {
        await subsCol.updateOne({ _id: sub._id }, { $set: { buyUrl: next } });
      }
    }
  }

  let histChanged = 0;
  for (const h of hist) {
    const next = transformUrl(h.buyUrl, resolution.map);
    if (next !== h.buyUrl) {
      histChanged++;
      console.log(`[BDW history] ${h._id} | ${h.title}: ${h.buyUrl} -> ${next}`);
      if (apply) {
        await histCol.updateOne({ _id: h._id }, { $set: { buyUrl: next } });
      }
    }
  }

  let settingChanged = 0;
  if (bdwSetting?.value?.buyUrl) {
    const next = transformUrl(bdwSetting.value.buyUrl, resolution.map);
    if (next !== bdwSetting.value.buyUrl) {
      settingChanged = 1;
      console.log(`[settings.buchDerWoche] ${bdwSetting.value.buyUrl} -> ${next}`);
      if (apply) {
        await settingsCol.updateOne(
          { key: "buchDerWoche" },
          { $set: { "value.buyUrl": next } },
        );
      }
    }
  }

  console.log("\nBeispiele für geänderte Bücher:");
  for (const s of sampleBookChanges) {
    console.log(`  ${s.id} | ${s.title}\n    alt: ${JSON.stringify(s.alt)}\n    neu: ${JSON.stringify(s.neu)}`);
  }

  console.log(
    `\nErgebnis (${apply ? "APPLY" : "DRY-RUN"}): ${booksChanged} Bücher (${booksUnclaimedChanged} Katalog, ${booksRegisteredChanged} registriert), ${subsChanged} BDW-Bewerbungen, ${histChanged} BDW-History, ${settingChanged} BDW-Setting.`,
  );
} finally {
  await client.close();
}
