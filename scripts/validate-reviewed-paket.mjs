// Usage: node scripts/validate-reviewed-paket.mjs <editions.json>
// Splits a large research package into importable records and rejects incomplete ones.
import { readFileSync, writeFileSync } from "node:fs";
import { isCatalogPlaceholder } from "./catalog-quality.mjs";

const file = process.argv[2];
if (!file) throw new Error("Paketdatei fehlt.");
const editions = JSON.parse(readFileSync(file, "utf8"));
const seenIds = new Set();
const seenIsbns = new Set();
const accepted = [];
const rejected = [];

for (const edition of editions) {
  const reasons = [];
  if (!/^B\d+$/.test(edition.id ?? "")) reasons.push("ID fehlt");
  if (seenIds.has(edition.id)) reasons.push("doppelte ID");
  if (!/^978\d{10}$/.test(edition.isbn ?? "")) reasons.push("ungültige ISBN");
  if (seenIsbns.has(edition.isbn)) reasons.push("doppelte ISBN");
  if (!edition.title?.trim()) reasons.push("Titel fehlt");
  if (!edition.author?.trim()) reasons.push("Autor fehlt");
  if (!Number.isInteger(edition.pageCount) || edition.pageCount <= 0) reasons.push("Seitenzahl fehlt");
  if (!Number.isInteger(edition.publicationYear)) reasons.push("Erscheinungsjahr fehlt");
  if (isCatalogPlaceholder(edition.description) || !edition.description?.includes("\n\n")) reasons.push("Beschreibung fehlt");
  for (const field of ["sourceUrl", "coverImageUrl"]) {
    try { if (new URL(edition[field]).protocol !== "https:") reasons.push(`${field} ist keine HTTPS-URL`); }
    catch { reasons.push(`${field} fehlt`); }
  }
  if (reasons.length) rejected.push({ id: edition.id, title: edition.title, reasons });
  else accepted.push(edition);
  seenIds.add(edition.id);
  seenIsbns.add(edition.isbn);
}

const output = file.replace(/\.json$/i, "-validated.json");
writeFileSync(output, `${JSON.stringify(accepted, null, 2)}\n`);
console.log(JSON.stringify({ input: editions.length, accepted: accepted.length, rejected: rejected.length, rejectedRecords: rejected, output }, null, 2));
