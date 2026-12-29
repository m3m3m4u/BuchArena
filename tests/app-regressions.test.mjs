import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { Script } from "node:vm";
import test from "node:test";
import { ObjectId } from "mongodb";
import { JsxEmit, ModuleKind, ScriptTarget, transpileModule } from "typescript";

const requireModule = createRequire(import.meta.url);
const fixtureUserId = new ObjectId();

// Execute the real route/helper with isolated DB and storage dependencies.
// An unmocked application dependency fails instead of reaching external services.
function load(file, mocks = {}) {
  const code = transpileModule(readFileSync(resolve(file), "utf8"), {
    fileName: file,
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, esModuleInterop: true, jsx: JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Script(code, { filename: file }).runInNewContext({
    exports, Request, Response, Headers, URL, Buffer, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder,
    console: { ...console, error() {} },
    process: { env: { JWT_SECRET: "test-only-session-secret-never-used-in-production" } },
    require(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith("@/")) throw new Error(`Missing test mock: ${name}`);
      return requireModule(name);
    },
  });
  return exports;
}

async function sessionHarness(user) {
  let token;
  const storedUser = user ? { _id: fixtureUserId, ...user } : null;
  const auth = load("lib/server-auth.ts", {
    react: { cache: (fn) => fn },
    "next/headers": { cookies: async () => ({ get: () => token ? { value: token } : undefined }) },
    "@/lib/mongodb": { getUsersCollection: async () => ({ findOne: async () => storedUser }) },
  });
  token = await auth.createAuthToken({ username: "Test", email: "old@example.invalid", role: "ADMIN", userId: fixtureUserId.toString() });
  return { auth, token };
}

test("sessions use the current role and email instead of stale JWT claims", async () => {
  const { auth } = await sessionHarness({ username: "Test", email: "new@example.invalid", role: "USER" });
  const account = await auth.getServerAccount();
  assert.equal(account.role, "USER");
  assert.equal(account.email, "new@example.invalid");
});

for (const [label, user] of [
  ["deleted accounts", null],
  ["deactivated accounts", { username: "Test", role: "ADMIN", status: "deactivated" }],
  ["sessions revoked by a password change", { username: "Test", role: "ADMIN", sessionVersion: 1 }],
]) {
  test(`sessions reject ${label}`, async () => {
    const { auth } = await sessionHarness(user);
    assert.equal(await auth.getServerAccount(), null);
  });
}

test("normal admins cannot pass the superadmin guard", async () => {
  const { auth } = await sessionHarness({ username: "Test", email: "test@example.invalid", role: "ADMIN" });
  assert.equal(await auth.requireSuperAdmin(), null);
  assert.equal((await auth.requireAdmin()).role, "ADMIN");
});

test("superadmins retain their access", async () => {
  const { auth } = await sessionHarness({ username: "Test", email: "test@example.invalid", role: "SUPERADMIN" });
  assert.equal((await auth.requireSuperAdmin()).role, "SUPERADMIN");
});

test("new logins work after the session version has increased", async () => {
  const user = { username: "Test", email: "test@example.invalid", role: "USER", sessionVersion: 2 };
  const { auth } = await sessionHarness(user);
  const token = await auth.createAuthToken(user);
  assert.equal((await auth.getAccountFromToken(token)).username, "Test");
});

test("reusing a deleted username does not revive the previous owner's session", async () => {
  const { auth } = await sessionHarness({ _id: new ObjectId(), username: "Test", email: "old@example.invalid", role: "USER" });
  assert.equal(await auth.getServerAccount(), null);
});

test("a database outage returns 503 instead of logging the user out", async () => {
  const route = load("app/api/auth/check/route.ts", {
    "@/lib/server-auth": { getServerAccount: async () => { throw new Error("DB unavailable"); } },
  });
  assert.equal((await route.GET()).status, 503);
});

test("logout expires the HTTP-only session and impersonation cookies", async () => {
  const route = load("app/api/auth/logout/route.ts");
  const response = await route.POST();
  assert.equal(response.status, 200);
  for (const name of ["auth_token", "logged_in_account", "impersonation_return_token", "impersonating_as"]) {
    const cookie = response.cookies.get(name);
    assert.equal(cookie.value, "");
    assert.equal(cookie.maxAge, 0);
  }
  assert.equal(response.cookies.get("auth_token").httpOnly, true);
});

function mp3Harness(account) {
  let deleted = 0;
  let updated = 0;
  const route = load("app/api/bucharena/sprecher/[id]/mp3/route.ts", {
    "@/lib/server-auth": {
      getServerAccount: async () => account,
      requireAdmin: async () => account && ["ADMIN", "SUPERADMIN"].includes(account.role) ? account : null,
    },
    "@/lib/bucharena-db": { getBucharenaSprecherCollection: async () => ({
      findOne: async () => ({ mp3Files: [{ path: "fixture.mp3" }] }),
      updateOne: async () => { updated++; },
    }) },
    "@/lib/bucharena-webdav": { davDelete: async () => { deleted++; } },
  });
  return { route, writes: () => deleted + updated };
}
const mp3Context = { params: Promise.resolve({ id: "0123456789abcdef01234567" }) };

test("anonymous MP3 uploads are rejected before reading files or storage", async () => {
  const h = mp3Harness(null);
  assert.equal((await h.route.POST(new Request("http://test.invalid", { method: "POST" }), mp3Context)).status, 401);
  assert.equal(h.writes(), 0);
});

for (const role of [null, "USER"]) {
  test(`MP3 deletion rejects ${role ?? "anonymous visitors"}`, async () => {
    const h = mp3Harness(role ? { username: "Test", role } : null);
    assert.equal((await h.route.DELETE(new Request("http://test.invalid?mp3Index=0"), mp3Context)).status, 403);
    assert.equal(h.writes(), 0);
  });
}

test("MP3 deletion validates its index and still permits admins", async () => {
  const h = mp3Harness({ username: "Test", role: "ADMIN" });
  for (const value of ["NaN", "1.5", "0abc", "-1", ""]) {
    assert.equal((await h.route.DELETE(new Request(`http://test.invalid?mp3Index=${value}`), mp3Context)).status, 400);
  }
  assert.equal(h.writes(), 0);
  assert.equal((await h.route.DELETE(new Request("http://test.invalid?mp3Index=0"), mp3Context)).status, 200);
  assert.equal(h.writes(), 2);
});

test("a visitor cannot subscribe or reactivate someone else's newsletter address", async () => {
  const route = load("app/api/newsletter/subscribers/route.ts", {
    "@/lib/server-auth": { requireAdmin: async () => null },
    "@/lib/newsletter": { getSubscribersCollection: async () => { throw new Error("DB must not be accessed"); } },
  });
  assert.equal((await route.POST(new Request("http://test.invalid", { method: "POST" }))).status, 403);
});

function buchvideoStudioHarness({ role = "ADMIN", status = "rendered", conflict = false } = {}) {
  const types = load("lib/buchvideo-types.ts");
  const validation = load("lib/buchvideo-validation.ts", { "@/lib/buchvideo-types": types });
  const id = new ObjectId();
  const updatedAt = new Date("2026-12-01T10:00:00Z");
  const project = {
    _id: id, ownerUsername: "Test", status, updatedAt, arenaReleasedAt: updatedAt,
    slides: { ...types.createEmptySlideData(), buchtitel: "Testbuch", autorName: "Test", inhalt: "Vorher" },
    speakerTexts: ["Titel", "Fakten", "Alter Text", "Autor", ""],
    slideAudios: [null, null, { storageKey: "audio.mp3" }],
    renderedVideos: [
      { status: "ready", slides: [1, 3, 5], storageKey: "book.mp4" },
      { status: "ready", slides: [1, 2, 5], storageKey: "facts.mp4" },
    ],
  };
  const writes = [];
  const route = load("app/api/buchvideo/projects/[id]/route.ts", {
    "@/lib/buchvideo-types": types,
    "@/lib/buchvideo-validation": validation,
    "@/lib/buchvideo-speaker-contact": { addBuchvideoSpeakerContact: async (project) => project },
    "@/lib/buchvideo-storage": { deleteBuchvideoAsset: () => { throw new Error("Edits must preserve media files"); } },
    "@/lib/server-auth": { getServerAccount: async () => ({ username: "Test", role }) },
    "@/lib/buchvideo-access": { canManageBuchvideo: () => true, isBuchvideoAdmin: (account) => account.role === "ADMIN" },
    "@/lib/buchvideo-db": {
      parseBuchvideoObjectId: () => id,
      serializeBuchvideoProject: (doc) => doc,
      getBuchvideoProjectsCollection: async () => ({
        findOne: async () => project,
        findOneAndUpdate: async (filter, update) => {
          writes.push({ filter, update });
          if (conflict) return null;
          assert.equal(filter.updatedAt, updatedAt);
          assert.equal(filter.status, status);
          const result = { ...project, ...update.$set };
          for (const key of Object.keys(update.$unset ?? {})) delete result[key];
          return result;
        },
      }),
    },
  });
  const save = (patch) => route.PATCH(new Request("http://test.invalid", {
    method: "PATCH", body: JSON.stringify({ editContent: true, updatedAt: updatedAt.toISOString(), ...patch }),
  }), { params: Promise.resolve({ id: id.toHexString() }) });
  return { save, writes };
}

test("studio edits preserve recordings and invalidate only affected MP4s and their approval", async () => {
  const { save } = buchvideoStudioHarness();
  const response = await save({ slides: { inhalt: "Neue Fassung" }, speakerTexts: [null, null, "Neuer Sprechertext"] });
  assert.equal(response.status, 200);
  const { project } = await response.json();
  assert.equal(project.slides.inhalt, "Neue Fassung");
  assert.equal(project.speakerTexts[2], "Neuer Sprechertext");
  assert.equal(project.slideAudios[2].storageKey, "audio.mp3");
  assert.equal(project.renderedVideos[0].status, "outdated");
  assert.equal(project.renderedVideos[0].storageKey, "book.mp4");
  assert.equal(project.renderedVideos[1].status, "ready");
  assert.equal(project.arenaReleasedAt, undefined);
});

test("studio speaker text edits alone do not claim that existing recordings or videos changed", async () => {
  const { save } = buchvideoStudioHarness();
  const response = await save({ speakerTexts: ["Neue Einleitung"] });
  assert.equal(response.status, 200);
  const { project } = await response.json();
  assert.equal(project.speakerTexts[0], "Neue Einleitung");
  assert.equal(project.renderedVideos[0].status, "ready");
  assert.ok(project.arenaReleasedAt);
});

test("studio content saves reject non-admins, active exports and stale drafts", async () => {
  for (const [options, patch, status] of [
    [{ role: "USER" }, {}, 403],
    [{ status: "audio_ready" }, {}, 409],
    [{ status: "rendering" }, {}, 409],
    [{ status: "published" }, {}, 409],
    [{}, { updatedAt: "old" }, 409],
    [{}, { slides: { buchtitel: "" } }, 400],
  ]) {
    const { save, writes } = buchvideoStudioHarness(options);
    assert.equal((await save(patch)).status, status);
    assert.equal(writes.length, 0);
  }
  const { save } = buchvideoStudioHarness({ conflict: true });
  assert.equal((await save({ slides: { inhalt: "Neue Fassung" } })).status, 409);
});

const zirkel = { _id: new ObjectId(), veranstalterUsername: "Author", typ: "betaleser", agbPflicht: true };
for (const [label, participant, accepted, expected] of [
  ["no participation", null, true, false],
  ["withdrawn participation", { abgebrochen: true }, true, false],
  ["missing NDA consent", {}, false, false],
  ["active participation with consent", {}, true, true],
]) {
  test(`confidential book circle access: ${label}`, async () => {
    const access = load("lib/buchzirkel-access.ts", {
      "@/lib/mongodb": {
        getBuchzirkelTeilnahmenCollection: async () => ({ findOne: async () => participant }),
        getBuchzirkelBewerbungenCollection: async () => ({ findOne: async () => ({ agbAkzeptiert: accepted }) }),
      },
    });
    assert.equal(await access.canAccessBuchzirkel(zirkel, "Reader"), expected);
  });
}

test("authors can read their own manuscripts without a participant record", async () => {
  const access = load("lib/buchzirkel-access.ts", { "@/lib/mongodb": {} });
  assert.equal(await access.canAccessBuchzirkel(zirkel, "Author"), true);
});

test("calendar validation rejects impossible dates and times", () => {
  const calendar = load("lib/kalender.ts");
  for (const date of ["2026-99-99", "2026-02-29", "2026-04-31", "invalid"]) assert.equal(calendar.isValidCalendarDate(date), false);
  for (const date of ["2028-02-29", "2026-11-24"]) assert.equal(calendar.isValidCalendarDate(date), true);
  for (const time of ["99:99", "24:00", "12:60", "1:30"]) assert.equal(calendar.isValidCalendarTime(time), false);
  for (const time of ["00:00", "23:59", "12:30"]) assert.equal(calendar.isValidCalendarTime(time), true);
});

test("author pages accept encoded names but redirect merged profiles", async () => {
  const author = { username: "Hanna Julian" };
  const { default: page } = load("app/autor/[username]/page.tsx", {
    "@/lib/author-detail": { getPublicAuthorDetail: async () => author },
    "./author-profile-client": () => null,
    "next/navigation": { permanentRedirect: (url) => { throw new Error(url); } },
  });
  const render = (username) => page({ params: Promise.resolve({ username }) });
  for (const username of ["Hanna Julian", "Hanna%20Julian"]) {
    assert.equal((await render(username)).props.initialAuthor, author);
  }
  author.profileSlug = "Hanna J.";
  assert.equal((await render("Hanna%20J.")).props.initialAuthor, author);
  await assert.rejects(render("Altprofil"), { message: "/autor/Hanna%20J." });
});

test("legacy profiles resolve encoded names without including private fields in the rendered payload", async () => {
  const username = "Altes Profil@beispiel.invalid";
  const profiles = load("lib/public-profile.ts", {
    react: { cache: (fn) => fn },
    "@/lib/mongodb": {
      findUserBySlugOrUsername: async (identifier) => identifier === username ? {
        username,
        speakerProfile: {
          name: { value: "Öffentlicher Name", visibility: "public" },
          socialEmail: { value: "privat@beispiel.invalid", visibility: "internal" },
        },
        lektorenProfile: { deaktiviert: true },
      } : null,
    },
  });
  const payload = await profiles.getPublicRoleProfile(encodeURIComponent(username), "sprecher");
  assert.equal(payload.profile.name.value, "Öffentlicher Name");
  assert.equal(payload.profile.socialEmail, undefined);
  assert.equal(profiles.publicProfilePath("sprecher", payload), "/sprecher/Altes%20Profil%40beispiel.invalid");
  assert.equal(await profiles.getPublicRoleProfile(username, "lektoren"), null);
  assert.equal(await profiles.getPublicRoleProfile(username, "verlage"), null);
  assert.equal(await profiles.getPublicRoleProfile("ungültig%", "sprecher"), null);
});

test("the sitemap lists canonical, active URLs and does not invent modification dates", async () => {
  const active = {
    username: "Altes Profil",
    speakerProfile: {
      name: { value: "Altes Profil", visibility: "public" },
      ueberMich: { value: "Erfahrener Sprecher für Hörbücher.", visibility: "public" },
    },
    profile: { name: { value: "" } },
  };
  const inactive = { username: "abgeschaltet", status: "deactivated", profile: { name: { value: "Archiv" } } };
  const userDocs = [active, inactive];
  const validDesc = "Eine ausführliche Beschreibung eines sichtbaren Buches für den Katalog.";
  const books = [
    { _id: "sichtbar", ownerUsername: active.username, description: validDesc },
    { _id: "inaktiv", ownerUsername: inactive.username, description: validDesc },
  ];
  const mongodb = {
    getUsersCollection: async () => ({ find: () => ({ toArray: async () => userDocs }) }),
    getBooksCollection: async () => ({ find: () => ({ toArray: async () => books }) }),
  };
  const profiles = load("lib/public-profile.ts", { react: { cache: (fn) => fn }, "@/lib/mongodb": mongodb });
  const { default: sitemap } = load("app/sitemap.ts", {
    "@/lib/mongodb": mongodb,
    "@/lib/public-profile": profiles,
    "@/lib/genres": load("lib/genres.ts"),
    "@/lib/book-catalog-path": load("lib/book-catalog-path.ts"),
    "@/lib/blog": { getBlogCollection: async () => ({ find: () => ({ toArray: async () => [] }) }) },
    "@/lib/schreibwerkstatt/catalog": { getCatalogIndex: async () => ({ courses: ["roman-schreiben"], creators: ["anna-autorin"] }) },
  });
  const pages = await sitemap();
  const paths = pages.map((page) => new URL(page.url).pathname);
  assert.ok(paths.includes("/buch/sichtbar"));
  assert.ok(paths.includes("/sprecher/Altes%20Profil"));
  assert.ok(paths.includes("/schreibwerkstatt"));
  assert.ok(paths.includes("/schreibwerkstatt/kurse/roman-schreiben"));
  assert.ok(paths.includes("/schreibwerkstatt/creator/anna-autorin"));
  assert.ok(!paths.includes("/buch/inaktiv"));
  assert.ok(!paths.includes("/autor/abgeschaltet"));
  assert.ok(!paths.includes("/datenschutz"));
  assert.ok(!paths.includes("/fuer-autoren"));
  assert.ok(pages.every((entry) => entry.lastModified === undefined));
});

test("author discovery prioritizes self-created profiles, including older ones without source", async () => {
  const profile = { name: { value: "Author", visibility: "public" } };
  const users = [
    { username: "imported", profile, source: "imported", isUnclaimed: true },
    { username: "claimed", profile, source: "imported", isUnclaimed: false },
    { username: "legacy-catalog", profile, isUnclaimed: true },
    { username: "legacy-user", profile },
    { username: "manual", profile, source: "manual" },
  ];
  const find = (docs) => ({ find: () => ({ toArray: async () => docs }) });
  const route = load("app/api/authors/discover/route.ts", {
    "@/lib/catalog-settings": {
      isRegisteredAuthorUser: async () => false,
      getCatalogSettings: async () => ({ hideUnclaimedAuthors: false, hideUnclaimedBooks: false }),
    },
    "@/lib/mongodb": {
      getBooksCollection: async () => find([]),
      getUsersCollection: async () => ({
        find: (_filter, { projection }) => ({
          toArray: async () => users.map((user) => Object.fromEntries(
            Object.entries(user).filter(([field]) => projection[field]),
          )),
        }),
      }),
    },
    "@/lib/lesezeichen": { getLesezeichenCollection: async () => find([{ username: "claimed", total: 999 }]) },
  });
  const response = await route.GET();
  assert.equal(response.status, 200);
  const { authors } = await response.json();
  assert.deepEqual(authors.map(({ username, isSelfCreated }) => [username, isSelfCreated]), [
    ["legacy-user", true], ["manual", true], ["imported", false], ["claimed", false], ["legacy-catalog", false],
  ]);
});

test("book discovery sorts by origin before pagination and includes priority in search results", async () => {
  const pipelines = [];
  const book = { _id: new ObjectId(), title: "Author's book", isSelfCreated: true };
  const { discoverBooks } = load("lib/book-discovery.ts", {
    "@/lib/mongodb": {
      getBooksCollection: async () => ({
        aggregate: (pipeline) => {
          pipelines.push(pipeline);
          const rows = pipeline.at(-1).$facet ? [{ items: [book], count: [{ total: 11 }] }] : [book];
          return { toArray: async () => rows };
        },
      }),
      getDatabase: async () => ({ collection: () => ({ aggregate: () => ({ toArray: async () => [] }) }) }),
    },
    "@/lib/books": load("lib/books.ts"),
    "@/lib/genres": load("lib/genres.ts"),
    "@/lib/book-catalog-path": load("lib/book-catalog-path.ts"),
    "@/lib/catalog-settings": {
      isRegisteredAuthorUser: async () => false,
      getCatalogSettings: async () => ({ hideUnclaimedAuthors: false, hideUnclaimedBooks: false }),
    },
  });
  const browse = await discoverBooks({ page: 2 });
  const search = await discoverBooks({ q: "book" });
  assert.equal(browse.total, 11);
  assert.equal(browse.books[0].isSelfCreated, true);
  assert.equal(search.books[0].isSelfCreated, true);

  const [browsePipeline, searchPipeline] = pipelines;
  const [{ $sort }, { $skip }, { $limit }] = browsePipeline.at(-1).$facet.items;
  assert.deepEqual(Object.entries($sort), [["isSelfCreated", -1], ["createdAt", -1], ["_id", -1]]);
  assert.equal($skip, 10);
  assert.equal($limit, 10);
  assert.equal(browsePipeline.at(-2).$project.isSelfCreated, 1);
  assert.equal(searchPipeline.at(-1).$project.isSelfCreated, 1);
  assert.deepEqual(Object.entries(searchPipeline.at(-2).$sort), Object.entries($sort));
});

test("the calendar endpoint rejects invalid dates before writing a record", async () => {
  const calendar = load("lib/kalender.ts");
  let writes = 0;
  const route = load("app/api/kalender/create/route.ts", {
    "@/lib/server-auth": { getServerAccount: async () => ({ username: "Test", role: "USER" }) },
    "@/lib/kalender": calendar,
    "@/lib/lesezeichen": { awardTerminErstellt: async () => 0 },
    "@/lib/mongodb": { getKalenderCollection: async () => ({ insertOne: async () => { writes++; } }) },
  });
  const response = await route.POST(new Request("http://test.invalid", {
    method: "POST", body: JSON.stringify({ title: "Test", description: "Test", category: "Sonstiges", date: "2026-99-99" }),
  }));
  assert.equal(response.status, 400);
  assert.equal(writes, 0);
});

test("a confidential file is not fetched when access is denied", async () => {
  let downloads = 0;
  const route = load("app/api/buchzirkel/[id]/datei/[dateiId]/route.ts", {
    "@/lib/server-auth": { getServerAccount: async () => ({ username: "Reader", role: "USER" }) },
    "@/lib/mongodb": { getBuchzirkelCollection: async () => ({ findOne: async () => zirkel }) },
    "@/lib/buchzirkel-access": { canAccessBuchzirkel: async () => false },
    "@/lib/bucharena-webdav": { davGet: async () => { downloads++; } },
  });
  const response = await route.GET(new Request("http://test.invalid"), {
    params: Promise.resolve({ id: zirkel._id.toString(), dateiId: "file" }),
  });
  assert.equal(response.status, 403);
  assert.equal(downloads, 0);
});

test("profile maps exclude internal names and locations while retaining public fields", async () => {
  const profile = {
    name: { value: "Internal name", visibility: "internal" },
    city: { value: "Private city", visibility: "hidden" },
    postalCode: { value: "6800", visibility: "public" },
    country: { value: "AT", visibility: "public" },
  };
  const route = load("app/api/profile-map/route.ts", {
    "@/lib/mongodb": {
      getUsersCollection: async () => ({ find: () => ({ toArray: async () => [{ username: "PublicUser", profile }] }) }),
      getDatabase: async () => ({ collection: () => ({ find: () => ({ toArray: async () => [] }) }) }),
    },
  });
  const response = await route.GET(new Request("http://test.invalid/api/profile-map?category=autoren"));
  assert.equal(response.status, 200);
  const { users } = await response.json();
  assert.equal(users[0].displayName, "PublicUser");
  assert.equal(users[0].city, "");
  assert.equal(users[0].postalCode, "6800");
  assert.equal(users[0].country, "AT");
});

test("book-of-the-week admin submissions are excluded from shared caches", async () => {
  const booksMock = load("lib/books.ts");
  const route = load("app/api/buch-der-woche/route.ts", {
    "@/lib/server-auth": { requireAdmin: async () => ({ username: "Admin", role: "ADMIN" }) },
    "@/lib/mongodb": { getDatabase: async () => ({ collection: () => ({ findOne: async () => null }) }) },
    "@/lib/books": booksMock,
    "@/lib/amazon-affiliate": load("lib/amazon-affiliate.ts", { "@/lib/books": booksMock, "./books": booksMock }),
    "@/lib/buch-der-woche": {
      ensureBuchDerWocheSelection: async () => {}, getBdwCycleInfo: () => ({}),
      getBdwSubmissionsCollection: async () => ({ find: () => ({ sort: () => ({ toArray: async () => [] }) }) }),
    },
    "@/lib/lesezeichen": { getLesezeichenCollection: async () => ({ find: () => ({ toArray: async () => [] }) }) },
  });
  const adminResponse = await route.GET({ nextUrl: new URL("http://test.invalid/api/buch-der-woche?admin=1") });
  assert.equal(adminResponse.status, 200);
  assert.equal(adminResponse.headers.get("Cache-Control"), "private, no-store");
  const publicResponse = await route.GET({ nextUrl: new URL("http://test.invalid/api/buch-der-woche") });
  assert.equal(publicResponse.status, 200);
  assert.match(publicResponse.headers.get("Cache-Control"), /^public,/);
  assert.equal(Object.hasOwn(await publicResponse.json(), "submissions"), false);
});

test("genre slugs are unique, normalize German characters and aliases, and enforce SEO eligibility", () => {
  const genres = load("lib/genres.ts");
  const slugs = genres.GENRE_OPTIONS.map((genre) => genres.genreToSlug(genre));
  assert.equal(new Set(slugs).size, genres.GENRE_OPTIONS.length);
  assert.equal(genres.genreToSlug("Märchen / Sagen"), "maerchen-sagen");

  for (const genre of genres.GENRE_OPTIONS) {
    assert.equal(genres.genreFromSlug(genres.genreToSlug(genre)), genre);
  }

  assert.equal(genres.getGenreSlug("Krimi und Thriller"), "krimi-thriller");
  assert.equal(genres.getGenreSlug("Sachbücher"), "sachbuch");
  assert.equal(genres.getGenreSlug("Gegenwartsliteratur"), "contemporary-gegenwartsliteratur");
  assert.equal(genres.getGenreSlug("Kinderbücher und Vorlesebücher"), null);

  assert.equal(genres.isGenreSeoEligible("Fantasy", genres.INDEXABLE_GENRE_MIN_BOOKS), true);
  assert.equal(genres.isGenreSeoEligible("Fantasy", genres.INDEXABLE_GENRE_MIN_BOOKS - 1), false);
  assert.equal(genres.isGenreSeoEligible("Sonstiges", 100), false);
});

test("book discovery matches genres as whole comma-separated tokens and includes canonical/alias variants", async () => {
  const pipelines = [];
  const { discoverBooks } = load("lib/book-discovery.ts", {
    "@/lib/mongodb": {
      getBooksCollection: async () => ({
        aggregate: (pipeline) => {
          pipelines.push(pipeline);
          return { toArray: async () => [{ items: [], count: [] }] };
        },
      }),
      getDatabase: async () => ({ collection: () => ({ aggregate: () => ({ toArray: async () => [] }) }) }),
    },
    "@/lib/books": load("lib/books.ts"),
    "@/lib/genres": load("lib/genres.ts"),
    "@/lib/book-catalog-path": load("lib/book-catalog-path.ts"),
    "@/lib/catalog-settings": {
      isRegisteredAuthorUser: async () => false,
      getCatalogSettings: async () => ({ hideUnclaimedAuthors: false, hideUnclaimedBooks: false }),
    },
  });

  await discoverBooks({ genre: "Fantasy", page: 1 });
  await discoverBooks({ genre: "Krimi und Thriller", page: 1 });

  const fantasyMatch = pipelines[0].find((stage) => stage.$match && stage.$match.genre)?.$match;
  assert.equal(fantasyMatch.genre.$regex, "(?:^|,)\\s*Fantasy\\s*(?:,|$)");
  assert.equal(new RegExp(fantasyMatch.genre.$regex, "i").test("Fantasy"), true);
  assert.equal(new RegExp(fantasyMatch.genre.$regex, "i").test("Romantasy, Fantasy"), true);
  assert.equal(new RegExp(fantasyMatch.genre.$regex, "i").test("Fantasy – High Fantasy"), false);
  assert.equal(new RegExp(fantasyMatch.genre.$regex, "i").test("Grounded Fantasy Sci-Fi"), false);

  const krimiMatch = pipelines[1].find((stage) => stage.$match && stage.$match.$or)?.$match;
  const regexes = krimiMatch.$or.map((cond) => cond.genre.$regex);
  assert.ok(regexes.includes("(?:^|,)\\s*Krimi / Thriller\\s*(?:,|$)"));
  assert.ok(regexes.includes("(?:^|,)\\s*krimi und thriller\\s*(?:,|$)"));
});

test("the sitemap includes eligible genre pages and excludes thin, Sonstiges, and deactivated-owner counts", async () => {
  const active = { username: "Aktiv", profile: { name: { value: "Autor" } } };
  const inactive = { username: "Inaktiv", status: "deactivated", profile: { name: { value: "Alt" } } };
  const validDesc = "Eine ausführliche Beschreibung mit deutlich mehr als fünfzig Zeichen Länge.";
  const books = [
    ...Array.from({ length: 5 }, (_, i) => ({ _id: `f-${i}`, ownerUsername: active.username, genre: "Fantasy, Fantasy", description: validDesc })),
    ...Array.from({ length: 4 }, (_, i) => ({ _id: `k-${i}`, ownerUsername: active.username, genre: "Krimi", description: validDesc })),
    { _id: "k-inactive", ownerUsername: inactive.username, genre: "Krimi", description: validDesc },
    ...Array.from({ length: 6 }, (_, i) => ({ _id: `s-${i}`, ownerUsername: active.username, genre: "Sonstiges", description: validDesc })),
  ];
  const mongodb = {
    getUsersCollection: async () => ({ find: () => ({ toArray: async () => [active, inactive] }) }),
    getBooksCollection: async () => ({ find: () => ({ toArray: async () => books }) }),
  };
  const profiles = load("lib/public-profile.ts", { react: { cache: (fn) => fn }, "@/lib/mongodb": mongodb });
  const { default: sitemap } = load("app/sitemap.ts", {
    "@/lib/mongodb": mongodb,
    "@/lib/public-profile": profiles,
    "@/lib/genres": load("lib/genres.ts"),
    "@/lib/book-catalog-path": load("lib/book-catalog-path.ts"),
    "@/lib/blog": { getBlogCollection: async () => ({ find: () => ({ toArray: async () => [] }) }) },
    "@/lib/schreibwerkstatt/catalog": { getCatalogIndex: async () => ({ courses: [], creators: [] }) },
  });

  const pages = await sitemap();
  const paths = pages.map((page) => new URL(page.url).pathname);
  assert.ok(paths.includes("/buecher/genre/fantasy"));
  assert.ok(!paths.includes("/buecher/genre/krimi"));
  assert.ok(!paths.includes("/buecher/genre/sonstiges"));
  const fantasyEntry = pages.find((page) => new URL(page.url).pathname === "/buecher/genre/fantasy");
  assert.equal(fantasyEntry.lastModified, undefined);
});

test("sitemap Stage 1 cleanup excludes legal pages, merged accounts, thin books, and private or empty profiles", async () => {
  const validDesc = "Dieser Roman erzählt eine vollständige Geschichte mit über fünfzig Zeichen.";
  const longBio = "Autorin für fantastische Literatur und historische Romane aus Österreich.";
  const userDocs = [
    {
      username: "merged-user",
      mergedInto: "book-author",
      profile: { name: { value: "Merged", visibility: "public" }, ueberMich: { value: longBio, visibility: "public" } },
    },
    {
      username: "internal-author",
      profile: { name: { value: "Privat", visibility: "internal" }, ueberMich: { value: longBio, visibility: "public" } },
    },
    {
      username: "empty-author",
      profile: { name: { value: "Ohne Bio", visibility: "public" }, ueberMich: { value: "Kurz", visibility: "public" } },
    },
    {
      username: "bio-author",
      profile: { name: { value: "Mit Bio", visibility: "public" }, ueberMich: { value: longBio, visibility: "public" } },
    },
    {
      username: "book-author",
      profile: { name: { value: "Mit Buch", visibility: "public" }, ueberMich: { value: "", visibility: "internal" } },
    },
    {
      username: "empty-roles",
      testleserProfile: {},
      bloggerProfile: { name: { value: "", visibility: "internal" }, beschreibung: { value: "Text", visibility: "public" } },
    },
    {
      username: "filled-roles",
      testleserProfile: { name: { value: "Leserin", visibility: "public" }, genres: "Fantasy, Krimi" },
      bloggerProfile: { name: { value: "Blogger", visibility: "public" }, beschreibung: { value: "Rezensionen und Buchtipps.", visibility: "public" } },
    },
  ];
  const books = [
    { _id: "valid-book", ownerUsername: "book-author", description: validDesc, genre: "Fantasy" },
    { _id: "short-book", ownerUsername: "book-author", description: "Zu kurz.", genre: "Fantasy" },
    { _id: "empty-book", ownerUsername: "book-author", description: "", genre: "Fantasy" },
  ];
  const mongodb = {
    getUsersCollection: async () => ({ find: () => ({ toArray: async () => userDocs }) }),
    getBooksCollection: async () => ({ find: () => ({ toArray: async () => books }) }),
  };
  const profiles = load("lib/public-profile.ts", { react: { cache: (fn) => fn }, "@/lib/mongodb": mongodb });
  const { default: sitemap } = load("app/sitemap.ts", {
    "@/lib/mongodb": mongodb,
    "@/lib/public-profile": profiles,
    "@/lib/genres": load("lib/genres.ts"),
    "@/lib/book-catalog-path": load("lib/book-catalog-path.ts"),
    "@/lib/blog": { getBlogCollection: async () => ({ find: () => ({ toArray: async () => [] }) }) },
    "@/lib/schreibwerkstatt/catalog": { getCatalogIndex: async () => ({ courses: [], creators: [] }) },
  });

  const pages = await sitemap();
  const paths = pages.map((page) => new URL(page.url).pathname);

  assert.ok(!paths.includes("/impressum"));
  assert.ok(!paths.includes("/nutzungsbedingungen"));

  assert.ok(paths.includes("/buch/valid-book"));
  assert.ok(!paths.includes("/buch/short-book"));
  assert.ok(!paths.includes("/buch/empty-book"));

  assert.ok(!paths.includes("/autor/merged-user"));
  assert.ok(!paths.includes("/autor/internal-author"));
  assert.ok(!paths.includes("/autor/empty-author"));
  assert.ok(paths.includes("/autor/bio-author"));
  assert.ok(paths.includes("/autor/book-author"));

  assert.ok(!paths.includes("/testleser/empty-roles"));
  assert.ok(!paths.includes("/blogger/empty-roles"));
  assert.ok(paths.includes("/testleser/filled-roles"));
  assert.ok(paths.includes("/blogger/filled-roles"));
});

test("snippets reject arbitrary WebDAV paths and sanitize filenames", async () => {
  const inserted = [];
  const route = load("app/api/bucharena/snippets/route.ts", {
    "@/lib/server-auth": { getServerAccount: async () => ({ username: "User", role: "USER" }) },
    "@/lib/rate-limit": { checkRateLimit: () => true },
    "@/lib/bucharena-db": {
      getBucharenaSnippetsCollection: async () => ({
        insertOne: async (doc) => { inserted.push(doc); return { insertedId: new ObjectId() }; },
      }),
    },
    "@/lib/bucharena-webdav": { davPut: async () => ({ url: "https://example.invalid/x.mp3" }) },
  });
  const fd = new FormData();
  fd.set("bookTitle", "Testbuch");
  fd.set("text", "Leseprobe");
  fd.set("audioFileName", 'ok"bad\r\n.mp3');
  fd.set("audioFilePath", "buchzirkel/secret.pdf");
  fd.set("audioFileSize", "123");
  const badRes = await route.POST(new Request("http://test.invalid/api/bucharena/snippets", { method: "POST", body: fd }));
  assert.equal(badRes.status, 400);
  assert.equal(inserted.length, 0);
});

test("buch-match incoming applications reject foreign offerId", async () => {
  const ownOfferId = new ObjectId();
  const foreignOfferId = new ObjectId();
  const route = load("app/api/social-media/buch-match/applications/route.ts", {
    "@/lib/server-auth": { getServerAccount: async () => ({ username: "Alice", role: "USER" }) },
    "@/lib/buchmatch-db": {
      getBuchMatchOffersCollection: async () => ({
        find: () => ({ toArray: async () => [{ _id: ownOfferId, authorUsername: "Alice" }] }),
      }),
      getBuchMatchApplicationsCollection: async () => ({
        find: () => ({ sort: () => ({ toArray: async () => [] }) }),
      }),
    },
    "@/lib/mongodb": {
      getMessagesCollection: async () => ({}),
      getMessageConversationsCollection: async () => ({}),
    },
    "@/lib/messages-unread-cache": { invalidateUnreadCountCache: () => {} },
  });
  const res = await route.GET(new Request(`http://test.invalid/api/social-media/buch-match/applications?role=incoming&offerId=${foreignOfferId.toHexString()}`));
  assert.equal(res.status, 403);
});

test("buchvideo-speaker-contact projects speakerProfile.name and motto for fallback", async () => {
  let capturedProjection = null;
  const mod = load("lib/buchvideo-speaker-contact.ts", {
    "@/lib/mongodb": {
      getUsersCollection: async () => ({
        find: (_query, opts) => {
          capturedProjection = opts?.projection;
          return {
            toArray: async () => [{
              username: "Speaker1",
              speakerProfile: {
                name: { value: "Max Sprecher", visibility: "public" },
                motto: { value: "Klare Stimmen", visibility: "public" },
              },
            }],
          };
        },
      }),
    },
  });
  const contacts = await mod.loadBuchvideoSpeakerContacts(["Speaker1"]);
  assert.equal(capturedProjection["speakerProfile.name"], 1);
  assert.equal(capturedProjection["speakerProfile.motto"], 1);
  assert.equal(contacts.get("Speaker1")?.speakerName, "Max Sprecher");
  assert.equal(contacts.get("Speaker1")?.motto, "Klare Stimmen");
});

test("messages/send enforces cold-outreach URL filter even when a fake threadId is supplied", async () => {
  const route = load("app/api/messages/send/route.ts", {
    "@/lib/server-auth": { getServerAccount: async () => ({ username: "NewUser", role: "USER" }) },
    "@/lib/rate-limit": { checkRateLimit: () => true },
    "@/lib/spam-protection": {
      hasPriorConversation: async () => false,
      isSenderTrusted: async () => false,
      containsUrl: (text) => /https?:\/\//i.test(text),
      getColdOutreachCount24h: async () => 0,
    },
    "@/lib/mongodb": {
      getUsersCollection: async () => ({
        findOne: async ({ username }) => ({ username, status: "active" }),
      }),
      getMessagesCollection: async () => ({
        findOne: async () => null,
        insertOne: async () => { throw new Error("Should have been blocked"); },
      }),
      getMessageConversationsCollection: async () => ({}),
    },
    "@/lib/messages-unread-cache": { invalidateUnreadCountCache: () => {} },
  });
  const res = await route.POST(new Request("http://test.invalid/api/messages/send", {
    method: "POST",
    body: JSON.stringify({
      recipientUsername: "Victim",
      subject: "Hallo",
      body: "Schau mal https://spam.example",
      threadId: new ObjectId().toHexString(),
    }),
  }));
  assert.equal(res.status, 400);
});
