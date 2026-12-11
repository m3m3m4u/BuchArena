// Usage: node --import tsx scripts/import-reviewed-buchliste.mjs <editions.json>
// Default: read-only live comparison. --apply saves; --verify <browser-checks.json>
// finishes only after all rendered detail pages, covers and links were checked.
import { catalogKey as normalize, isCatalogPlaceholder, matchingAuthors, selectAuthor } from "./catalog-quality.mjs";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildAmazonAffiliateUrl, isbn13ToIsbn10 } from "../lib/book-fetcher.ts";
import { createDefaultProfile } from "../lib/profile.ts";
import { GENRE_OPTIONS } from "../lib/genres.ts";

dotenv.config({ path: ".env.local", quiet: true });
const args = process.argv.slice(2);
const editionsPath = args[0];
if (!editionsPath || editionsPath.startsWith("--")) throw Error("Ausgabendatei fehlt.");
const apply = args.includes("--apply");
const verifyIndex = args.indexOf("--verify");
if (apply && verifyIndex !== -1) throw Error("Speichern und Abschlussprüfung getrennt ausführen.");
const checks = verifyIndex === -1 ? null : JSON.parse(readFileSync(args[verifyIndex + 1], "utf8"));
if ((apply || checks) && !/^[a-z0-9][a-z0-9-]*-\d{2}$/i.test(process.env.AMAZON_PARTNER_TAG || "")) {
  throw Error("Für den Katalogimport muss AMAZON_PARTNER_TAG ausdrücklich und gültig konfiguriert sein.");
}
const editions = JSON.parse(readFileSync(editionsPath, "utf8"));
const date = new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
function isbn13(value = "") {
  const clean = value.replace(/[^0-9X]/gi, "").toUpperCase();
  if (clean.length !== 10) return clean;
  const core = `978${clean.slice(0, 9)}`;
  const sum = [...core].reduce((s, n, i) => s + Number(n) * (i % 2 ? 3 : 1), 0);
  return core + (10 - sum % 10) % 10;
}
let markdown = readFileSync("BUCHLISTE.md", "utf8");
function rowFor(id) {
  const line = markdown.split(/\r?\n/).find(l => l.startsWith(`| ${id} |`));
  if (!line) throw Error(`Unbekannte Buchlisten-ID ${id}`);
  return { line, cells: line.split("|").slice(1, -1).map(v => v.trim()) };
}
function saveRow(e, status, reference) {
  const { line, cells } = rowFor(e.id);
  cells[2] = e.title;
  cells[3] = [e.author, ...(e.coAuthors || [])].join(" / ");
  cells[5] = e.isbn;
  cells[6] = status;
  cells[7] = `Codex / ${date}`;
  cells[8] = reference;
  markdown = markdown.replace(line, `| ${cells.join(" | ")} |`);
  writeFileSync("BUCHLISTE.md", markdown, "utf8");
}
const ids = new Set();
const isbns = new Set();
for (const e of editions) {
  rowFor(e.id);
  if (ids.has(e.id) || isbns.has(e.isbn)) throw Error(`Doppelter Eintrag ${e.id}`);
  ids.add(e.id); isbns.add(e.isbn);
  if (!/^978\d{10}$/.test(e.isbn) || [...e.isbn].reduce((s, n, i) => s + Number(n) * (i % 2 ? 3 : 1), 0) % 10) throw Error(`${e.id}: ISBN-Prüfziffer ungültig`);
  if (e.publisherAsin && e.publisherAsin !== isbn13ToIsbn10(e.isbn)) throw Error(`${e.id}: Produkt-ID des Verlags passt nicht zur ISBN`);
  if (e.language !== "Deutsch" || !e.author?.trim() || !e.title?.trim() || !e.publisher?.trim() || !GENRE_OPTIONS.includes(e.genre) || !Number.isInteger(e.pageCount) || e.pageCount <= 0 || !Number.isInteger(e.publicationYear) || e.publicationYear < 1000 || e.publicationYear > new Date().getFullYear() || !Number.isInteger(e.ageFrom) || e.ageFrom < 0 || e.ageTo < e.ageFrom || (isCatalogPlaceholder(e.description) || !e.description?.includes("\n\n"))) throw Error(`${e.id}: geprüfte Pflichtdaten fehlen`);
  for (const url of [e.sourceUrl, e.coverImageUrl]) if (new URL(url).protocol !== "https:") throw Error(`${e.id}: HTTPS-Quelle fehlt`);
}

async function validateCover(e) {
  const r = await fetch(e.coverImageUrl, { signal: AbortSignal.timeout(15000) });
  const data = new Uint8Array(await r.arrayBuffer());
  const jpeg = data[0] === 0xff && data[1] === 0xd8;
  const png = data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
  if (!r.ok || !r.headers.get("content-type")?.startsWith("image/") || data.length < 3000 || (!jpeg && !png)) throw Error(`${e.id}: Cover fehlt oder ist ein Platzhalter`);
}
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
const results = [];
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB_NAME || "bucharena");
  const books = db.collection("books");
  const users = db.collection("users");
  const before = await books.countDocuments();
  const liveBooks = await books.find({}, { projection: { title: 1, isbn: 1, ownerUsername: 1, coAuthors: 1 } }).toArray();
  const loadAuthors = () => users.find({}, { projection: { username: 1, name: 1, displayName: 1, "profile.name": 1, "profile.deaktiviert": 1, status: 1, isUnclaimed: 1, source: 1, mergedInto: 1 } }).toArray();
  let liveUsers = await loadAuthors();
  function authorsFor(name) {
    return matchingAuthors(liveUsers, name);
  }
  async function ensureAuthor(name, usernameHint) {
    const existing = selectAuthor(liveUsers, name, usernameHint);
    const preferred = `autor-${normalize(name).replace(/[^a-z0-9]/g, "")}`;
    if (existing) {
      if (existing.status === "deactivated" || existing.profile?.deaktiviert) throw Error(`Autorenprofil deaktiviert: ${name}`);
      // Older imported profiles stored only a top-level name. Reuse them and
      // make that bibliographic name visible through the current profile API.
      if (existing.isUnclaimed && existing.source === "imported" && !existing.profile?.name?.value) {
        const profile = { ...createDefaultProfile(), ...existing.profile, name: { value: name, visibility: "public" } };
        const updated = await users.updateOne({ _id: existing._id, isUnclaimed: true, source: "imported", status: { $ne: "deactivated" } }, { $set: { "profile.name": profile.name, displayName: name } });
        if (!updated.matchedCount) throw Error(`Profil wurde inzwischen geändert: ${name}`);
        Object.assign(existing, { profile, displayName: name });
      }
      return existing.username;
    }
    const profile = createDefaultProfile();
    profile.name = { value: name, visibility: "public" };
    const username = `autor-${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    if (liveUsers.some(u => u.username === username || u.username === preferred)) throw Error(`Benutzername bereits vergeben: ${name}`);
    const user = { username, catalogAuthorKey: normalize(name), displayName: name, email: `${username}@bucharena.local`, passwordHash: "!UNCLAIMED_PROFILE!", role: "USER", profile, source: "imported", isUnclaimed: true, createdAt: new Date() };
    await users.insertOne(user);
    liveUsers.push(user);
    return username;
  }
  // Validate every cover before making the first database change.
  if (apply) {
    for (const e of editions) await validateCover(e);
    // Two simultaneous imports can spell the same name with different punctuation
    // and produce different usernames. Only newly generated identities get a key.
    await users.createIndex({ catalogAuthorKey: 1 }, { unique: true, partialFilterExpression: { catalogAuthorKey: { $type: "string" } } });
  }
  for (const e of editions) {
    const names = [e.author, ...(e.coAuthors || [])];
    const authorUsernames = names.flatMap(name => {
      const hint = e.authorUsernames?.[name];
      return hint ? [selectAuthor(liveUsers, name, hint).username] : authorsFor(name).map(u => u.username);
    });
    const originalTitle = rowFor(e.id).cells[2];
    const titles = new Set([e.title, originalTitle, ...(e.titleAliases || [])].map(normalize));
    // Same work under any matching author profile also blocks another edition.
    let existing = liveBooks.find(b => isbn13(b.isbn) === e.isbn) ?? liveBooks.find(b => authorUsernames.includes(b.ownerUsername) && titles.has(normalize(b.title)));
    if (!existing || e.authorUsernames) {
      for (const name of names) selectAuthor(liveUsers, name, e.authorUsernames?.[name]);
    } else if (!liveBooks.some(b => isbn13(b.isbn) === e.isbn)) {
      // A shared name and title cannot establish which person wrote this work.
      for (const name of names) selectAuthor(liveUsers, name);
    }
    if (checks) {
      if (!existing) throw Error(`${e.id}: gespeichertes Buch fehlt`);
      const c = checks.find(c => c.id === e.id && c.bookId === existing._id.toString());
      if (!c || !c.coverLoaded || !c.unclaimedLabel || !c.affiliateHint || c.title !== e.title || c.authorName !== e.author || c.buyLinkUrl !== buildAmazonAffiliateUrl(e.isbn) || !Number.isFinite(Date.parse(c.checkedAt)) || Math.abs(Date.now() - Date.parse(c.checkedAt)) > 86400000) throw Error(`${e.id}: aktuelle Browserprüfung fehlt oder ist unvollständig`);
      const base = process.env.NEXT_PUBLIC_APP_URL;
      const r = await fetch(`${base}/api/books/get?id=${existing._id}`, { signal: AbortSignal.timeout(15000), cache: "no-store" });
      const data = await r.json();
      const fields = ["isbn", "title", "description", "publisher", "pageCount", "publicationYear", "genre", "ageFrom", "ageTo", "language", "coverImageUrl"];
      if (!r.ok || fields.some(key => data.book?.[key] !== e[key]) || data.author?.name !== e.author || !data.book?.isUnclaimed || !data.author?.isUnclaimed || !data.book?.buyLinks?.includes(c.buyLinkUrl) || (e.coAuthors || []).some(name => !data.coAuthors?.some(a => a.name === name))) throw Error(`${e.id}: Live-Detaildaten weichen ab`);
      saveRow(e, rowFor(e.id).cells[8].includes("Detailprüfung ausstehend") ? "Eingebaut" : rowFor(e.id).cells[6] === "Eingebaut" ? "Eingebaut" : "Bereits vorhanden", `/buch/${existing._id} / geprüft am ${date}`);
      results.push({ id: e.id, bookId: existing._id.toString(), title: e.title, status: "verified" });
    } else if (!apply) {
      results.push({ id: e.id, title: e.title, status: existing ? "already-present" : "ready", bookId: existing?._id.toString(), reuseAuthor: authorsFor(e.author).map(u => u.username) });
    } else if (existing) {
      results.push({ id: e.id, title: e.title, bookId: existing._id.toString(), status: "already-present" });
    } else {
      liveUsers = await loadAuthors();
      const ownerUsername = await ensureAuthor(e.author, e.authorUsernames?.[e.author]);
      const coAuthors = [];
      for (const name of e.coAuthors || []) coAuthors.push({ username: await ensureAuthor(name, e.authorUsernames?.[name]), status: "confirmed", invitedAt: new Date(), confirmedAt: new Date() });
      const amazonAffiliateUrl = buildAmazonAffiliateUrl(e.isbn);
      // Repeat the live ISBN/title comparison immediately before inserting.
      const fresh = await books.find({}, { projection: { isbn: 1, title: 1, ownerUsername: 1 } }).toArray();
      if (fresh.some(b => isbn13(b.isbn) === e.isbn || ([...authorUsernames, ownerUsername].includes(b.ownerUsername) && titles.has(normalize(b.title))))) throw Error(`${e.id}: während des Imports hinzugekommen; bitte neu abgleichen`);
      const doc = { ownerUsername, title: e.title, subtitle: e.subtitle || "", isbn: e.isbn, publicationYear: e.publicationYear, publisher: e.publisher, language: e.language, pageCount: e.pageCount, genre: e.genre, ageFrom: e.ageFrom, ageTo: e.ageTo, description: e.description, coverImageUrl: e.coverImageUrl, buyLinks: [amazonAffiliateUrl], amazonAffiliateUrl, presentationVideoUrl: "", presentationVideoInternal: true, excerpts: [], coAuthors, isUnclaimed: true, source: "imported", createdAt: new Date() };
      const result = await books.insertOne(doc);
      existing = { ...doc, _id: result.insertedId };
      liveBooks.push(existing);
      // Saved is not yet verified: do not claim a completed page check here.
      saveRow(e, "Bereit", `/buch/${result.insertedId} / gespeichert am ${date}; Detailprüfung ausstehend`);
      results.push({ id: e.id, bookId: result.insertedId.toString(), title: e.title, status: "created" });
    }
  }
  const report = { mode: checks ? "verified" : apply ? "apply" : "dry-run", before, after: await books.countDocuments(), results };
  if (apply || checks) { mkdirSync("output", { recursive: true }); writeFileSync("output/reviewed-import-result.json", JSON.stringify(report, null, 2)); }
  console.log(JSON.stringify(report, null, 2));
} finally { await client.close(); }
