// node --env-file=.env.local scripts/merge-reviewed-catalog-authors.mjs [--apply]
// Only the two reviewed account IDs of each pair may participate; never merge by name alone.
import { readFileSync } from "node:fs";
import { MongoClient, ObjectId } from "mongodb";
import { catalogKey } from "./catalog-quality.mjs";

const pairs = JSON.parse(readFileSync(new URL("../docs/katalog-profildubletten-2026-12-11.json", import.meta.url)));
const apply = process.argv.includes("--apply");
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });

try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB_NAME || "bucharena");
  const users = db.collection("users");
  const books = db.collection("books");
  const topology = await db.command({ hello: 1 });
  const transactional = Boolean(topology.setName || topology.msg === "isdbgrid");

  async function merge({ name, from, fromId, to, toId }, session) {
    const options = session ? { session } : {};
    const imported = { isUnclaimed: true, source: "imported", role: { $nin: ["ADMIN", "SUPERADMIN"] } };
    const sourceFilter = { ...imported, _id: new ObjectId(fromId), username: from };
    const targetFilter = { ...imported, _id: new ObjectId(toId), username: to, status: { $ne: "deactivated" }, "profile.deaktiviert": { $ne: true }, mergedInto: { $exists: false } };
    const source = await users.findOne(sourceFilter, options);
    const target = await users.findOne(targetFilter, options);
    function matches(user) {
      return user && [user.name, user.displayName, user.profile?.name?.value].some(n => n && catalogKey(n) === catalogKey(name));
    }
    if (!matches(source) || !matches(target) || (source.mergedInto && source.mergedInto !== to)) throw Error(`${name}: Profilidentität oder Übernahmestatus geändert`);
    const related = { $or: [{ ownerUsername: from }, { "coAuthors.username": from }] };
    const refs = await books.find(related, { ...options, projection: { ownerUsername: 1, coAuthors: 1, isUnclaimed: 1 } }).toArray();
    if (source.mergedInto === to && source.status === "deactivated" && !refs.length) return { name, status: "bereits zusammengeführt" };
    if ((source.status === "deactivated" || source.profile?.deaktiviert) && source.mergedInto !== to) throw Error(`${name}: gesperrtes Profil`);
    const pending = await db.collection("author_claims").findOne({ authorUsername: { $in: [from, to] }, status: "pending" }, options);
    if (pending) throw Error(`${name}: laufende Profilübernahme`);
    for (const book of refs) {
      const owner = book.ownerUsername === from ? to : book.ownerUsername;
      const names = [owner, ...(book.coAuthors || []).map(a => a.username === from ? to : a.username)];
      if (new Set(names).size !== names.length || (book.ownerUsername === from && !book.isUnclaimed)) throw Error(`${name}: Buch ${book._id} benötigt Einzelprüfung`);
    }
    if (!apply) return { name, status: "geprüft", books: refs.length };

    // On standalone Mongo these steps are resumable: reserve the alias, move
    // references, then (and only then) retire the empty profile. IDs are kept.
    const reserved = await users.updateOne({ ...sourceFilter, $or: [{ mergedInto: { $exists: false } }, { mergedInto: to }] }, { $set: { mergedInto: to } }, options);
    if (!reserved.matchedCount) throw Error(`${name}: Quellprofil geändert`);
    const named = await users.updateOne(targetFilter, { $set: { displayName: name, "profile.name": { value: name, visibility: "public" } } }, options);
    if (!named.matchedCount) throw Error(`${name}: Zielprofil geändert`);
    for (const book of refs) {
      const fields = {};
      if (book.ownerUsername === from) fields.ownerUsername = to;
      if (book.coAuthors?.some(a => a.username === from)) {
        fields.coAuthors = book.coAuthors.map(a => a.username === from ? { ...a, username: to } : a);
      }
      const saved = await books.updateOne({
        _id: book._id, ownerUsername: book.ownerUsername, coAuthors: book.coAuthors ?? { $exists: false },
        ...(book.ownerUsername === from ? { isUnclaimed: true } : {}),
      }, { $set: fields }, options);
      if (!saved.matchedCount) throw Error(`${name}: gleichzeitige Buchänderung; erneut abgleichen`);
    }
    if (await books.findOne(related, options)) throw Error(`${name}: neue Buchreferenz; erneut abgleichen`);
    const retired = await users.updateOne({ ...sourceFilter, mergedInto: to }, { $set: { status: "deactivated" } }, options);
    if (!retired.matchedCount) throw Error(`${name}: Quellprofil nicht abgeschlossen`);
    return { name, status: "zusammengeführt", books: refs.length };
  }

  for (const pair of pairs) {
    const result = apply && transactional
      ? await client.withSession(session => session.withTransaction(() => merge(pair, session)))
      : await merge(pair);
    console.log(JSON.stringify(result));
  }
} finally {
  await client.close();
}
