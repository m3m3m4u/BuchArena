import fs from "node:fs";
import crypto from "node:crypto";
import { MongoClient } from "mongodb";

const env = fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8");
function readEnv(key) {
  const m = env.match(new RegExp("^" + key + "=(.*)$", "m"));
  return m ? m[1].trim().replace(/^"|"$/g, "") : null;
}

// Key ableiten wie lib/social-publisher-crypto.ts
const configured = readEnv("SOCIAL_TOKEN_ENCRYPTION_KEY");
const jwtSecret = readEnv("JWT_SECRET") || "";
const raw = configured ? configured : `${jwtSecret}:social-publisher-token-key`;
const key = crypto.createHash("sha256").update(raw, "utf8").digest();

function decryptSecret(ciphertext) {
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") throw new Error("Ungültiges Format");
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64url")), decipher.final()]).toString("utf8");
}

const uri = readEnv("MONGODB_URI");
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
try {
  await client.connect();
  const db = client.db("bucharena");
  const acc = db.collection("social_publisher_accounts");
  const fbAcc = await acc.findOne({ platform: "facebook", status: "active" });
  if (!fbAcc) { console.log("Kein aktiver Facebook-Account"); process.exit(0); }
  const token = decryptSecret(fbAcc.encryptedAccessToken);
  console.log("Page:", fbAcc.linkedPageName || fbAcc.username, "PageId:", fbAcc.linkedPageId);

  // 1. Seiteninfo: Visibility / Verification
  const pageRes = await fetch(`https://graph.facebook.com/v21.0/${fbAcc.linkedPageId}?fields=name,fan_count,verification_status,link&access_token=${encodeURIComponent(token)}`);
  const pageInfo = await pageRes.json();
  console.log("Seiteninfo:", JSON.stringify(pageInfo));

  // 2. Letzten Beitrag abrufen: is_published / visibility
  const postRes = await fetch(`https://graph.facebook.com/v21.0/122155242099095236?fields=id,message,is_published,created_time,permalink_url,shares&access_token=${encodeURIComponent(token)}`);
  const postData = await postRes.json();
  console.log("Beitrag:", JSON.stringify(postData));

  // 3. Alle letzten Beiträge der Seite mit Status
  const postsRes = await fetch(`https://graph.facebook.com/v21.0/${fbAcc.linkedPageId}/posts?fields=id,message,is_published,created_time,permalink_url&limit=5&access_token=${encodeURIComponent(token)}`);
  const postsData = await postsRes.json();
  if (postsData.data) {
    console.log("\nLetzte Seitenbeiträge:");
    for (const p of postsData.data) {
      console.log("-", p.created_time, "published:", p.is_published, (p.message || "").slice(0, 60).replace(/\n/g, " "), p.permalink_url || "");
    }
  } else {
    console.log("Beitragsliste-Fehler:", JSON.stringify(postsData).slice(0, 300));
  }
} catch (e) {
  console.error("FEHLER:", e.message);
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
}