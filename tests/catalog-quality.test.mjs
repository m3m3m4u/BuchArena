import assert from "node:assert/strict";
import test from "node:test";
import { isCatalogPlaceholder, selectAuthor } from "../scripts/catalog-quality.mjs";

test("import rejects stock descriptions, even with extra paragraphs", () => {
  for (const text of [null, " ", "Importierter Katalogeintrag. Schlagwörter: Krimi.", "Titel\n\nKatalogeintrag: Roman", "Beschreibung folgt."]) {
    assert.equal(isCatalogPlaceholder(text), true);
  }
  assert.equal(isCatalogPlaceholder("Pippi nimmt ihre Freunde mit auf das Schiff ihres Vaters."), false);
});

test("legacy names and archived aliases resolve to the original catalog identity", () => {
  const original = { username: "astrid-lindgren", name: "Astrid Lindgren", isUnclaimed: true };
  const duplicate = { username: "autor-astrid-lindgren", displayName: "Astrid Lindgren", isUnclaimed: true };
  assert.throws(() => selectAuthor([original, duplicate], "Astrid Lindgren"), /Autorenzuordnung prüfen/);
  assert.equal(selectAuthor([original, { ...duplicate, mergedInto: original.username }], "Astrid Lindgren"), original);
});

test("a real account and a catalog namesake are never silently combined", () => {
  const account = { username: "schreibt", displayName: "Martin Meyer" };
  const essayist = { username: "essayist", name: "Martin Meyer", isUnclaimed: true };
  assert.throws(() => selectAuthor([account], "Martin Meyer"));
  assert.throws(() => selectAuthor([{ username: "altkonto", name: "Martin Meyer" }], "Martin Meyer"));
  assert.throws(() => selectAuthor([account, essayist], "Martin Meyer"));
  assert.equal(selectAuthor([account, essayist], "Martin Meyer", "essayist"), essayist);
  assert.throws(() => selectAuthor([account, essayist], "Anderer Name", "essayist"));
  assert.throws(() => selectAuthor([{ ...essayist, status: "deactivated" }], "Martin Meyer"));
});
