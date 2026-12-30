import { ObjectId } from "mongodb";
import { Readable } from "node:stream";
import { objectIdMatchVariants, toObjectId } from "./social-publisher-db";
import { connectYouTube, uploadYouTubeVideo, youtubeScopes, YouTubeReconnectError } from "./social-publisher-youtube";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  buildCarouselChildParams,
  buildCarouselParentParams,
  buildReelContainerParams,
  buildSingleImageContainerParams,
  computeNextAvailableSlot,
  filterQueuePosts,
  getUpcomingSlotPreviews,
  groupQueuePostsByDayAndTime,
  normalizeCollaborators,
  validateInstagramPostInput,
} from "./social-publisher";
import {
  createOAuthStateToken,
  decryptSecret,
  encryptSecret,
  parseMetaSignedRequest,
  signMediaAccessParams,
  verifyMediaAccessParams,
  verifyOAuthStateToken,
} from "./social-publisher-crypto";
import {
  buildInstagramOAuthUrl,
  buildMetaOAuthUrl,
  completeMetaOAuth,
  FACEBOOK_PAGE_SCOPES,
  fetchInstagramProfilePicture,
  publishFacebookPhoto,
  readFacebookReelStatus,
  requestFacebookReelPublication,
  uploadFacebookReel,
  getInstagramLoginScopes,
  getMetaOAuthScopes,
  redactOAuthUrlForLog,
} from "./social-publisher-meta";

test("Instagram refreshes an avatar through the connection's Graph API and accepts only Meta CDN URLs", async t => {
  let url = "https://scontent.cdninstagram.com/avatar.jpg";
  const requests: URL[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    requests.push(new URL(input));
    return Response.json({ profile_picture_url: url });
  });
  assert.equal(await fetchInstagramProfilePicture("123", "test-token", "facebook"), url);
  assert.equal(await fetchInstagramProfilePicture("123", "test-token", "instagram"), url);
  assert.deepEqual(requests.map(request => request.hostname), ["graph.facebook.com", "graph.instagram.com"]);
  assert.ok(requests.every(request => request.searchParams.get("fields") === "profile_picture_url"));

  url = "https://cdninstagram.com.example.org/avatar.jpg";
  assert.equal(await fetchInstagramProfilePicture("123", "test-token", "instagram"), null);
});

test("encryptSecret / decryptSecret roundtrip and tamper rejection", () => {
  const token = "EAAGm0PX4ZCpsBA-example-secret-token";
  const encrypted = encryptSecret(token);
  assert.ok(encrypted.startsWith("v1:"));
  assert.notEqual(encrypted, token);
  assert.equal(decryptSecret(encrypted), token);

  const tampered = encrypted.slice(0, -2) + (encrypted.endsWith("AA") ? "BB" : "AA");
  assert.throws(() => decryptSecret(tampered));
});

test("signMediaAccessParams / verifyMediaAccessParams validates expiry and signature", () => {
  const now = Date.UTC(2026, 11, 2, 10, 0, 0);
  const { exp, sig } = signMediaAccessParams("507f1f77bcf86cd799439011", 3600, now);

  assert.equal(verifyMediaAccessParams("507f1f77bcf86cd799439011", String(exp), sig, now + 1000), true);
  assert.equal(verifyMediaAccessParams("507f1f77bcf86cd799439011", String(exp), sig, now + 3_700_000), false);
  assert.equal(verifyMediaAccessParams("507f1f77bcf86cd799439099", String(exp), sig, now + 1000), false);
  assert.equal(verifyMediaAccessParams("507f1f77bcf86cd799439011", String(exp), "wrongsig", now + 1000), false);
});

test("createOAuthStateToken / verifyOAuthStateToken roundtrip", () => {
  const now = Date.UTC(2026, 11, 2, 10, 0, 0);
  const token = createOAuthStateToken({ username: "Kopernikus", nonce: "abc123" }, 600, now);
  const decoded = verifyOAuthStateToken(token, now + 10_000);
  assert.deepEqual(decoded, { username: "Kopernikus", nonce: "abc123" });
  assert.equal(verifyOAuthStateToken(token, now + 700_000), null);
  assert.equal(verifyOAuthStateToken(`${token}x`, now + 10_000), null);
});

test("parseMetaSignedRequest validates HMAC-SHA256 and rejects invalid signatures", () => {
  const secret = "test_meta_app_secret_12345";
  const payload = Buffer.from(
    JSON.stringify({ user_id: "1234567890", algorithm: "HMAC-SHA256", issued_at: Math.floor(Date.now() / 1000) }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload, "utf8").digest("base64url");
  const signedRequest = `${sig}.${payload}`;

  const parsed = parseMetaSignedRequest(signedRequest, secret);
  assert.equal(parsed.user_id, "1234567890");

  assert.throws(() => parseMetaSignedRequest(signedRequest, "wrong_secret"));

  const expiredPayload = Buffer.from(
    JSON.stringify({ user_id: "1234567890", algorithm: "HMAC-SHA256", issued_at: 1700000000 }),
    "utf8",
  ).toString("base64url");
  const expiredSig = createHmac("sha256", secret).update(expiredPayload, "utf8").digest("base64url");
  assert.throws(() => parseMetaSignedRequest(`${expiredSig}.${expiredPayload}`, secret));

  const wrongAlgoPayload = Buffer.from(
    JSON.stringify({ user_id: "123", algorithm: "MD5" }),
    "utf8",
  ).toString("base64url");
  const wrongAlgoSig = createHmac("sha256", secret).update(wrongAlgoPayload, "utf8").digest("base64url");
  assert.throws(() => parseMetaSignedRequest(`${wrongAlgoSig}.${wrongAlgoPayload}`, secret));
});

test("normalizeCollaborators strips @, deduplicates, lowercases, and flags invalid names", () => {
  const res = normalizeCollaborators(["@BuchArena.AT", "bucharena.at", " @Autor_1 ", "ungültig!"]);
  assert.deepEqual(res.collaborators, ["bucharena.at", "autor_1"]);
  assert.deepEqual(res.invalid, ["ungültig!"]);
});

test("validateInstagramPostInput enforces format rules and limits", () => {
  const now = new Date("2026-12-02T10:00:00Z");

  const validImage = validateInstagramPostInput(
    {
      accountId: "acc1",
      format: "image",
      items: [{ mediaId: "m1", kind: "image", mimeType: "image/jpeg", altText: "Buchcover" }],
      caption: "Neues Buch!",
      collaborators: ["@partner1"],
      isAiGenerated: true,
      firstComment: "#buchtipp",
      scheduleMode: "now",
    },
    now,
  );
  assert.equal(validImage.ok, true);
  if (validImage.ok) {
    assert.deepEqual(validImage.data.collaborators, ["partner1"]);
    assert.equal(validImage.data.isAiGenerated, true);
  }

  const badCarouselCount = validateInstagramPostInput(
    {
      accountId: "acc1",
      format: "carousel",
      items: [{ mediaId: "m1", kind: "image", mimeType: "image/png" }],
      caption: "Nur eins",
      scheduleMode: "now",
    },
    now,
  );
  assert.equal(badCarouselCount.ok, false);

  const altTextOnVideo = validateInstagramPostInput(
    {
      accountId: "acc1",
      format: "reel",
      items: [{ mediaId: "v1", kind: "video", mimeType: "video/mp4", altText: "Nicht erlaubt" }],
      caption: "Reel",
      scheduleMode: "now",
    },
    now,
  );
  assert.equal(altTextOnVideo.ok, false);

  const pastSchedule = validateInstagramPostInput(
    {
      accountId: "acc1",
      format: "image",
      items: [{ mediaId: "m1", kind: "image", mimeType: "image/jpeg" }],
      caption: "Alt",
      scheduleMode: "scheduled",
      scheduledFor: "2026-12-02T09:00:00Z",
    },
    now,
  );
  assert.equal(pastSchedule.ok, false);
});

test("Instagram container payload builders follow Meta API rules", () => {
  const imgParams = buildSingleImageContainerParams({
    imageUrl: "https://bucharena.org/m/1.jpg",
    caption: "Hallo",
    altText: "Cover",
    collaborators: ["a", "b"],
    isAiGenerated: true,
  });
  assert.equal(imgParams.image_url, "https://bucharena.org/m/1.jpg");
  assert.equal(imgParams.alt_text, "Cover");
  assert.equal(imgParams.collaborators, '["a","b"]');
  assert.equal(imgParams.is_ai_generated, "true");

  // coverUrl hat Vorrang vor thumbOffsetMs
  const reelWithCover = buildReelContainerParams({
    videoUrl: "https://bucharena.org/m/r.mp4",
    caption: "Reel",
    shareToFeed: false,
    coverUrl: "https://bucharena.org/m/cover.jpg",
    thumbOffsetMs: 2500,
    collaborators: ["partner"],
    isAiGenerated: true,
  });
  assert.equal(reelWithCover.media_type, "REELS");
  assert.equal(reelWithCover.share_to_feed, "false");
  assert.equal(reelWithCover.cover_url, "https://bucharena.org/m/cover.jpg");
  assert.equal(reelWithCover.thumb_offset, undefined);

  const reelWithOffset = buildReelContainerParams({
    videoUrl: "https://bucharena.org/m/r.mp4",
    thumbOffsetMs: 3200,
  });
  assert.equal(reelWithOffset.thumb_offset, "3200");
  assert.equal(reelWithOffset.share_to_feed, "true");

  // Karussell-Kinder dürfen KEINE collaborators oder is_ai_generated enthalten
  const childImg = buildCarouselChildParams({
    kind: "image",
    mediaUrl: "https://bucharena.org/m/1.jpg",
    altText: "Slide 1",
  });
  assert.equal(childImg.is_carousel_item, "true");
  assert.equal(childImg.alt_text, "Slide 1");
  assert.equal("collaborators" in childImg, false);
  assert.equal("is_ai_generated" in childImg, false);

  const parent = buildCarouselParentParams({
    childrenIds: ["c1", "c2"],
    caption: "Karussell",
    collaborators: ["partner1"],
    isAiGenerated: true,
  });
  assert.equal(parent.media_type, "CAROUSEL");
  assert.equal(parent.children, "c1,c2");
  assert.equal(parent.collaborators, '["partner1"]');
  assert.equal(parent.is_ai_generated, "true");
});

test("computeNextAvailableSlot picks next free slot in Europe/Vienna and skips occupied/disabled", () => {
  // 2026-12-02 ist Mittwoch (weekday = 3)
  // 09:00 UTC = 10:00 Europe/Vienna (Winterzeit CET = UTC+1)
  const now = new Date("2026-12-02T09:00:00Z");

  const slots = [
    { id: "s1", weekday: 3, time: "10:30", timezone: "Europe/Vienna", enabled: true },
    { id: "s2", weekday: 3, time: "18:00", timezone: "Europe/Vienna", enabled: true },
    { id: "s3", weekday: 4, time: "09:00", timezone: "Europe/Vienna", enabled: false },
    { id: "s4", weekday: 5, time: "12:00", timezone: "Europe/Vienna", enabled: true },
  ];

  // s1 (heute 10:30 Wien = 09:30 UTC) ist bereits belegt
  const occupied = [new Date("2026-12-02T09:30:00Z")];

  const next = computeNextAvailableSlot(slots, occupied, now, "Europe/Vienna");
  assert.ok(next);
  assert.equal(next.slotId, "s2");
  assert.equal(next.scheduledFor.toISOString(), "2026-12-02T17:00:00.000Z");

  const previews = getUpcomingSlotPreviews(slots, occupied, now, "Europe/Vienna", 2);
  assert.equal(previews.length, 2);
  assert.equal(previews[0].slotId, "s2");
  assert.equal(previews[1].slotId, "s4"); // s3 (Donnerstag) ist deaktiviert
  assert.equal(previews[1].scheduledFor.toISOString(), "2026-12-04T11:00:00.000Z");
});

test("getMetaOAuthScopes excludes unused business_management by default and supports override", () => {
  const previous = process.env.META_OAUTH_SCOPES;
  try {
    delete process.env.META_OAUTH_SCOPES;
    const defaults = getMetaOAuthScopes();
    assert.deepEqual(defaults, [
      "instagram_basic",
      "instagram_content_publish",
      "instagram_manage_comments",
      "pages_show_list",
      "pages_read_engagement",
    ]);
    assert.equal(defaults.includes("business_management"), false);

    process.env.META_OAUTH_SCOPES = "instagram_basic, pages_show_list, instagram_basic";
    assert.deepEqual(getMetaOAuthScopes(), ["instagram_basic", "pages_show_list"]);
  } finally {
    if (previous === undefined) delete process.env.META_OAUTH_SCOPES;
    else process.env.META_OAUTH_SCOPES = previous;
  }
});

test("getInstagramLoginScopes and buildInstagramOAuthUrl use instagram.com OAuth without Facebook Page", () => {
  const prevIgId = process.env.INSTAGRAM_APP_ID;
  const prevScopes = process.env.INSTAGRAM_OAUTH_SCOPES;
  try {
    delete process.env.INSTAGRAM_OAUTH_SCOPES;
    assert.deepEqual(getInstagramLoginScopes(), [
      "instagram_business_basic",
      "instagram_business_content_publish",
      "instagram_business_manage_comments",
    ]);

    process.env.INSTAGRAM_APP_ID = "ig-app-12345";
    const authUrl = new URL(
      buildInstagramOAuthUrl(
        "state-token-xyz",
        "https://bucharena.org/api/social-media/publisher/instagram/callback",
      ),
    );
    assert.equal(authUrl.origin, "https://www.instagram.com");
    assert.equal(authUrl.pathname, "/oauth/authorize");
    assert.equal(authUrl.searchParams.get("enable_fb_login"), "0");
    assert.equal(authUrl.searchParams.get("client_id"), "ig-app-12345");
    assert.equal(
      authUrl.searchParams.get("scope"),
      "instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments",
    );
    assert.equal(authUrl.searchParams.get("state"), "state-token-xyz");
  } finally {
    if (prevIgId === undefined) delete process.env.INSTAGRAM_APP_ID;
    else process.env.INSTAGRAM_APP_ID = prevIgId;
    if (prevScopes === undefined) delete process.env.INSTAGRAM_OAUTH_SCOPES;
    else process.env.INSTAGRAM_OAUTH_SCOPES = prevScopes;
  }
});

test("buildMetaOAuthUrl uses facebook.com/dialog/oauth with config_id and NO inline scopes when META_CONFIG_ID is set", () => {
  const prevAppId = process.env.META_APP_ID;
  const prevConfigId = process.env.META_CONFIG_ID;
  const prevVersion = process.env.META_GRAPH_API_VERSION;
  try {
    process.env.META_APP_ID = "meta-app-999";
    process.env.META_CONFIG_ID = "cfg-777";
    process.env.META_GRAPH_API_VERSION = "v25.0";

    const raw = buildMetaOAuthUrl(
      "secret-state-token",
      "https://bucharena.org/api/social-media/publisher/meta/callback",
    );
    const parsed = new URL(raw);
    assert.equal(parsed.origin, "https://www.facebook.com");
    assert.equal(parsed.pathname, "/v25.0/dialog/oauth");
    assert.equal(parsed.searchParams.get("client_id"), "meta-app-999");
    assert.equal(parsed.searchParams.get("config_id"), "cfg-777");
    assert.equal(parsed.searchParams.get("response_type"), "code");
    assert.equal(parsed.searchParams.get("override_default_response_type"), "true");
    assert.equal(
      parsed.searchParams.get("redirect_uri"),
      "https://bucharena.org/api/social-media/publisher/meta/callback",
    );
    assert.equal(parsed.searchParams.has("scope"), false);
    assert.equal(parsed.searchParams.has("auth_type"), false);

    const redacted = new URL(redactOAuthUrlForLog(raw));
    assert.equal(redacted.searchParams.get("state"), "<redacted>");
    assert.equal(redacted.searchParams.get("config_id"), "cfg-777");

    delete process.env.META_CONFIG_ID;
    const legacy = new URL(
      buildMetaOAuthUrl(
        "secret-state-token",
        "https://bucharena.org/api/social-media/publisher/meta/callback",
      ),
    );
    assert.equal(legacy.searchParams.has("config_id"), false);
    assert.equal(legacy.searchParams.has("override_default_response_type"), false);
    assert.ok(legacy.searchParams.get("scope")?.includes("instagram_content_publish"));
  } finally {
    if (prevAppId === undefined) delete process.env.META_APP_ID;
    else process.env.META_APP_ID = prevAppId;
    if (prevConfigId === undefined) delete process.env.META_CONFIG_ID;
    else process.env.META_CONFIG_ID = prevConfigId;
    if (prevVersion === undefined) delete process.env.META_GRAPH_API_VERSION;
    else process.env.META_GRAPH_API_VERSION = prevVersion;
  }
});

test("Facebook-Seiten verwenden eine eigene Login-Konfiguration und ein signiertes Ziel", () => {
  const env = process.env;
  try {
    process.env = { ...env, META_APP_ID: "1151467721029389", META_CONFIG_ID: "ig" };
    delete process.env.META_FACEBOOK_CONFIG_ID;
    const state = createOAuthStateToken({ username: "test", nonce: "abc", platform: "facebook" });
    assert.equal(verifyOAuthStateToken(state)?.platform, "facebook");
    const build = () => new URL(buildMetaOAuthUrl(state, "https://example.org/cb", "facebook")).searchParams;
    assert.equal(build().get("config_id"), "1170329019196996");
    assert.equal(build().has("scope"), false);
    process.env.META_APP_ID = "test";
    assert.equal(build().get("scope"), FACEBOOK_PAGE_SCOPES.join(","));
    assert.equal(build().has("config_id"), false);
  } finally { process.env = env; }
});

test("Facebook: nur beschreibbare Seiten, alle Ergebnisseiten und erteilte Rechte", async t => {
  const env = process.env;
  let granted = true;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/oauth/access_token")) return Response.json({ access_token: "user" });
    if (url.pathname.endsWith("/me")) return Response.json({ id: "owner" });
    if (url.pathname.endsWith("/me/permissions")) {
      return Response.json({ data: FACEBOOK_PAGE_SCOPES.map(permission => ({
        permission, status: granted ? "granted" : "declined",
      })) });
    }
    assert.ok(url.pathname.endsWith("/me/accounts"));
    if (!url.searchParams.has("after")) return Response.json({
      data: [{ id: "1", name: "Lesen", tasks: ["ANALYZE"], access_token: "no" }],
      paging: { next: "next", cursors: { after: "cursor" } },
    });
    return Response.json({ data: [{ id: "2", name: "Seite", tasks: ["CREATE_CONTENT"], access_token: "page" }] });
  });
  try {
    process.env = { ...env, META_APP_ID: "app", META_APP_SECRET: "secret", META_FACEBOOK_CONFIG_ID: "fb" };
    const connect = () => completeMetaOAuth("code", "https://example.org/cb", "facebook");
    const result = await connect();
    assert.equal(result.accounts.length, 1);
    assert.equal(result.accounts[0].accessToken, "page");
    assert.equal(result.metaUserId, "owner");
    granted = false;
    await assert.rejects(connect(), /Fehlende Facebook-Rechte/);
  } finally { process.env = env; }
});

test("Facebook: Bild mit Seitentoken posten, bei Lesefehler nicht erneut veröffentlichen", async t => {
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    if (init.method === "POST") {
      posts++;
      assert.ok(new URL(input).pathname.endsWith("/42/photos"));
      const form = new URLSearchParams(String(init.body));
      assert.equal(form.get("access_token"), "page");
      assert.equal(form.get("url"), "https://example.org/photo");
      assert.equal(form.get("caption"), "Buch");
      assert.equal(form.get("alt_text_custom"), "Cover");
      return Response.json({ id: "photo", post_id: "42_1" });
    }
    assert.equal(new URL(input).searchParams.get("fields"), "permalink_url");
    return Response.json({ error: { message: "failed" } }, { status: 400 });
  });
  const result = await publishFacebookPhoto("42", "page", "https://example.org/photo", "Buch", "Cover");
  assert.equal(result.remotePermalink, "https://www.facebook.com/42_1");
  assert.equal(posts, 1);
});

test("Facebook-Seite akzeptiert Einzelbilder und Reels mit Zeitslot, aber keine Instagram-Optionen", () => {
  const input = {
    platform: "facebook", format: "image", accountId: "page", caption: "Test", scheduleMode: "slot",
    items: [{ mediaId: "1", kind: "image" }],
  } satisfies Parameters<typeof validateInstagramPostInput>[0];
  assert.equal(validateInstagramPostInput(input).ok, true);
  assert.equal(validateInstagramPostInput({ ...input, firstComment: "hi" }).ok, false);
  const reel = { ...input, format: "reel" as const, items: [{ mediaId: "2", kind: "video" as const }] };
  assert.equal(validateInstagramPostInput(reel).ok, true);
  assert.equal(validateInstagramPostInput({ ...reel, items: input.items }).ok, false);
  assert.equal(validateInstagramPostInput({ ...reel, coverMediaId: "3" }).ok, false);
  assert.equal(validateInstagramPostInput({ ...input, format: "carousel" }).ok, false);
});

test("Facebook-Reel: gehostetes Video hochladen, Veröffentlichung anstoßen und auf Bestätigung warten", async t => {
  const calls: string[] = [];
  let phase = "in_progress";
  t.mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "rupload.facebook.com") {
      calls.push("upload");
      assert.equal(init.redirect, "error");
      assert.equal(new Headers(init.headers).get("Authorization"), "OAuth page-token");
      assert.equal(new Headers(init.headers).get("file_url"), "https://example.org/reel.mp4");
      return Response.json({ success: true });
    }
    assert.equal(url.hostname, "graph.facebook.com");
    if (init.method === "GET") {
      assert.ok(url.pathname.endsWith("/123"));
      calls.push("check");
      return Response.json({ status: { video_status: "ready", publishing_phase: { status: phase } } });
    }
    assert.ok(url.pathname.endsWith("/me/video_reels"));
    const form = new URLSearchParams(String(init.body));
    assert.equal(form.get("access_token"), "page-token");
    if (form.get("upload_phase") === "start") {
      calls.push("start");
      return Response.json({ video_id: "123", upload_url: "https://rupload.facebook.com/video-upload/v25.0/123" });
    }
    calls.push("finish");
    assert.equal(form.get("upload_phase"), "finish");
    assert.equal(form.get("video_id"), "123");
    assert.equal(form.get("video_state"), "PUBLISHED");
    assert.equal(form.get("description"), "Mein neues Buch");
    return Response.json({ success: true });
  });
  const videoId = await uploadFacebookReel("page-token", "https://example.org/reel.mp4");
  await requestFacebookReelPublication("page-token", videoId, "Mein neues Buch");
  assert.equal((await readFacebookReelStatus("page-token", videoId)).state, "pending");
  phase = "complete";
  assert.deepEqual(await readFacebookReelStatus("page-token", videoId), {
    state: "published", permalink: "https://www.facebook.com/reel/123",
  });
  phase = "error";
  assert.equal((await readFacebookReelStatus("page-token", videoId)).state, "failed");
  assert.deepEqual(calls, ["start", "upload", "finish", "check", "check", "check"]);
});

test("Facebook-Reel: Seitentoken wird nicht an eine fremde Upload-Adresse gesendet", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ video_id: "123", upload_url: "https://example.org/video-upload/v25.0/123" }),
  );
  await assert.rejects(uploadFacebookReel("page-token", "https://example.org/reel.mp4"), /ungültige Reel-Upload-Adresse/);
  assert.equal(fetch.mock.callCount(), 1);
});

const ytOptions = {
  title: "Lesung", privacyStatus: "unlisted", selfDeclaredMadeForKids: false, containsSyntheticMedia: true,
} as const;

test("YouTube: nur ein Video mit Titel, Zielgruppe und gültiger Sichtbarkeit", () => {
  const draft = {
    platform: "youtube" as const, accountId: "channel", caption: "Buch", scheduleMode: "slot" as const,
    format: "reel" as const, items: [{ mediaId: "1", kind: "video" as const }], youtube: ytOptions,
  };
  const valid = validateInstagramPostInput(draft);
  assert.ok(valid.ok);
  assert.deepEqual(valid.data.youtube, ytOptions);
  for (const change of [
    { youtube: undefined }, { youtube: { ...ytOptions, title: " " } }, { caption: "<>" },
    { format: "image" as const }, { items: [...draft.items, ...draft.items] }, { firstComment: "Nein" },
  ]) assert.equal(validateInstagramPostInput({ ...draft, ...change }).ok, false);
});

test("YouTube: OAuth benötigt beide Berechtigungen und ordnet den eigenen Kanal zu", async t => {
  let scope = youtubeScopes[0];
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    if (input.endsWith("/token")) return Response.json({ access_token: "access", refresh_token: "refresh", scope });
    assert.equal(new URL(input).searchParams.get("mine"), "true");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer access");
    return Response.json({ items: [{ id: "channel", snippet: { title: "BuchArena" } }] });
  });
  await assert.rejects(connectYouTube("code", "callback"), /Berechtigungen/);
  scope = youtubeScopes.join(" ");
  assert.deepEqual(await connectYouTube("code", "callback"), {
    channels: [{ id: "channel", name: "BuchArena" }],
    refreshToken: "refresh",
  });
});

test("YouTube: Refresh, Metadaten, WebDAV-Stream und erzwungene private Sichtbarkeit", async t => {
  const media = {
    ownerUsername: "test", remotePath: "/test", originalName: "test.mp4", fileName: "test.mp4",
    kind: "video" as const, mimeType: "video/mp4", size: 3, createdAt: new Date(),
  };
  let revoked = false;
  const location = "https://www.googleapis.com/upload/test";
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    if (input.endsWith("/token")) {
      assert.equal(new URLSearchParams(String(init.body)).get("refresh_token"), "refresh");
      return revoked ? Response.json({ error: "invalid_grant" }, { status: 400 }) : Response.json({ access_token: "access" });
    }
    if (init.method === "POST") {
      const { title, ...status } = ytOptions;
      assert.deepEqual(JSON.parse(String(init.body)), { snippet: { title, description: "Buch" }, status });
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer access");
      return new Response(null, { headers: { location } });
    }
    assert.equal(input, location);
    assert.equal(init.method, "PUT");
    assert.equal(await new Response(init.body).text(), "abc");
    return Response.json({ id: "123", status: { privacyStatus: "private" } });
  });
  const upload = () => uploadYouTubeVideo("refresh", media, ytOptions, "Buch", () => Readable.from([Buffer.from("abc")]));
  assert.equal((await upload()).youtubePrivacy, "private");
  revoked = true;
  await assert.rejects(upload(), YouTubeReconnectError);
});

test("toObjectId and objectIdMatchVariants normalize string and ObjectId references", () => {
  const id = new ObjectId("6b33d457d40f592106a8dccb");
  const fromObj = toObjectId(id);
  const fromStr = toObjectId(id.toString());

  assert.ok(fromObj instanceof ObjectId);
  assert.equal(fromObj.toString(), id.toString());
  assert.ok(fromStr instanceof ObjectId);
  assert.equal(fromStr.toString(), id.toString());

  assert.equal(toObjectId("not-an-object-id"), null);
  assert.equal(toObjectId(""), null);
  assert.equal(toObjectId(null), null);
  assert.equal(toObjectId(undefined), null);

  const variants = objectIdMatchVariants(id);
  assert.equal(variants.length, 2);
  assert.ok(variants[0] instanceof ObjectId);
  assert.equal(variants[0].toString(), id.toString());
  assert.equal(variants[1], id.toString());
});

test("filterQueuePosts combines status, format, and brand filters", () => {
  const posts = [
    {
      id: "1",
      format: "reel" as const,
      accountId: "brand-a",
      status: "scheduled" as const,
      scheduledFor: "2026-12-30T15:00:00Z",
      publishedAt: null,
      createdAt: "2026-12-29T10:00:00Z",
    },
    {
      id: "2",
      format: "reel" as const,
      accountId: "brand-b",
      status: "publishing" as const,
      scheduledFor: "2026-12-30T14:00:00Z",
      publishedAt: null,
      createdAt: "2026-12-29T11:00:00Z",
    },
    {
      id: "3",
      format: "image" as const,
      accountId: "brand-a",
      status: "scheduled" as const,
      scheduledFor: "2026-12-31T13:00:00Z",
      publishedAt: null,
      createdAt: "2026-12-29T12:00:00Z",
    },
    {
      id: "4",
      format: "carousel" as const,
      accountId: "brand-a",
      status: "published" as const,
      scheduledFor: "2026-12-28T13:00:00Z",
      publishedAt: "2026-12-28T13:01:00Z",
      createdAt: "2026-12-27T12:00:00Z",
    },
  ];

  // "scheduled" schließt laufende "publishing"-Jobs ein
  assert.deepEqual(
    filterQueuePosts(posts, { status: "scheduled", format: "all", accountId: "all" }).map((p) => p.id),
    ["1", "2", "3"],
  );
  assert.deepEqual(
    filterQueuePosts(posts, { status: "scheduled", format: "reel", accountId: "all" }).map((p) => p.id),
    ["1", "2"],
  );
  assert.deepEqual(
    filterQueuePosts(posts, { status: "scheduled", format: "reel", accountId: "brand-a" }).map((p) => p.id),
    ["1"],
  );
  assert.deepEqual(
    filterQueuePosts(posts, { status: "published", format: "carousel", accountId: "brand-a" }).map((p) => p.id),
    ["4"],
  );
  assert.deepEqual(
    filterQueuePosts(posts, { status: "all", format: "all", accountId: "brand-a" }).map((p) => p.id),
    ["1", "3", "4"],
  );
});

test("groupQueuePostsByDayAndTime sorts upcoming ascending and history descending by day and time", () => {
  // 2026-12-30T12:00:00Z = 30.12.2026, 13:00 in Europe/Vienna (CET = UTC+1)
  const now = new Date("2026-12-30T12:00:00Z");

  const upcoming = [
    {
      id: "later-day",
      format: "image" as const,
      accountId: "a",
      status: "scheduled" as const,
      scheduledFor: "2026-12-31T13:00:00Z", // 31.12. 14:00 Wien (Morgen)
      publishedAt: null,
      createdAt: "2026-12-29T08:00:00Z",
    },
    {
      id: "today-14",
      format: "reel" as const,
      accountId: "a",
      status: "scheduled" as const,
      scheduledFor: "2026-12-30T13:00:00Z", // 30.12. 14:00 Wien (Heute)
      publishedAt: null,
      createdAt: "2026-12-29T09:00:00Z",
    },
    {
      id: "today-10-b",
      format: "reel" as const,
      accountId: "b",
      status: "scheduled" as const,
      scheduledFor: "2026-12-30T09:00:00Z", // 30.12. 10:00 Wien (Heute)
      publishedAt: null,
      createdAt: "2026-12-29T10:00:00Z",
    },
    {
      id: "today-10-a",
      format: "image" as const,
      accountId: "a",
      status: "scheduled" as const,
      scheduledFor: "2026-12-30T09:00:00Z", // 30.12. 10:00 Wien (Heute, gleiche Uhrzeit)
      publishedAt: null,
      createdAt: "2026-12-29T09:30:00Z",
    },
  ];

  const groupedUpcoming = groupQueuePostsByDayAndTime(upcoming, {
    order: "asc",
    mode: "upcoming",
    timeZone: "Europe/Vienna",
    now,
  });

  assert.equal(groupedUpcoming.length, 2);
  assert.equal(groupedUpcoming[0].dayKey, "2026-12-30");
  assert.equal(groupedUpcoming[0].relativeLabel, "Heute");
  assert.equal(groupedUpcoming[0].postCount, 3);
  assert.deepEqual(
    groupedUpcoming[0].timeGroups.map((tg) => [tg.timeLabel, tg.posts.map((p) => p.id)]),
    [
      ["10:00 Uhr", ["today-10-a", "today-10-b"]],
      ["14:00 Uhr", ["today-14"]],
    ],
  );
  assert.equal(groupedUpcoming[1].dayKey, "2026-12-31");
  assert.equal(groupedUpcoming[1].relativeLabel, "Morgen");
  assert.equal(groupedUpcoming[1].timeGroups[0].timeLabel, "14:00 Uhr");

  const history = [
    {
      id: "draft-no-date",
      format: "image" as const,
      accountId: "a",
      status: "draft" as const,
      scheduledFor: null,
      publishedAt: null,
      createdAt: "2026-12-30T11:00:00Z",
    },
    {
      id: "old-pub",
      format: "image" as const,
      accountId: "a",
      status: "published" as const,
      scheduledFor: "2026-12-28T13:00:00Z",
      publishedAt: "2026-12-28T13:05:00Z",
      createdAt: "2026-12-27T10:00:00Z",
    },
    {
      id: "new-pub",
      format: "reel" as const,
      accountId: "b",
      status: "published" as const,
      scheduledFor: "2026-12-29T13:00:00Z",
      publishedAt: "2026-12-29T13:02:00Z",
      createdAt: "2026-12-28T10:00:00Z",
    },
  ];

  const groupedHistory = groupQueuePostsByDayAndTime(history, {
    order: "desc",
    mode: "history",
    timeZone: "Europe/Vienna",
    now,
  });

  assert.deepEqual(
    groupedHistory.map((g) => g.dayKey),
    ["2026-12-29", "2026-12-28", "unscheduled"],
  );
  assert.equal(groupedHistory[0].relativeLabel, "Gestern");
  assert.equal(groupedHistory[0].timeGroups[0].timeLabel, "14:02 Uhr");
  assert.equal(groupedHistory[2].dayLabel, "Ohne Termin");
  assert.equal(groupedHistory[2].timeGroups[0].timeLabel, "Kein Zeitpunkt");
});
