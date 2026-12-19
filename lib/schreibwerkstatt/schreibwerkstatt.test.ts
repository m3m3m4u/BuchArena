import test from "node:test";
import assert from "node:assert/strict";
import { SW_COLLECTIONS } from "./db/collection-names";
import { emptyDraft, localDraftSchema } from "./domain/local-draft";
import { publicationIssues } from "./domain/publication";
import { retainedNetCents, saleRevenueSplit, AFFILIATE_RATE_BPS } from "./domain/affiliates";
import { allocateCents, allocateRefund } from "./domain/payments";
import { learningQuizDto, learningQuizState } from "./domain/learning-quiz";
import { formatMoney } from "./i18n/config";
import { siteOrigin } from "./domain/site-url";
import { resolveLegalDetails } from "./domain/legal";

test("SW_COLLECTIONS uses unique sw_ prefix for every collection", () => {
  const values = Object.values(SW_COLLECTIONS);
  assert.ok(values.length >= 30);
  for (const name of values) {
    assert.ok(name.startsWith("sw_"), `Expected sw_ prefix on ${name}`);
  }
  assert.equal(new Set(values).size, values.length, "Collection names must be unique");
});

test("emptyDraft passes localDraftSchema and fails publicationIssues until populated", () => {
  const parsed = localDraftSchema.safeParse(emptyDraft);
  assert.equal(parsed.success, true);
  const issues = publicationIssues(emptyDraft);
  assert.ok(issues.length > 0, "Empty draft must not be publishable");
});

test("saleRevenueSplit preserves exact cent totals with and without affiliate", () => {
  const withoutAffiliate = saleRevenueSplit(1999, 0, 0);
  assert.equal(withoutAffiliate.affiliateCents, 0);
  assert.equal(withoutAffiliate.authorCents + withoutAffiliate.platformCents, 1999);
  assert.equal(withoutAffiliate.platformCents, 400);
  assert.equal(withoutAffiliate.authorCents, 1599);

  const withAffiliate = saleRevenueSplit(1999, 0, AFFILIATE_RATE_BPS);
  assert.equal(
    withAffiliate.affiliateCents + withAffiliate.platformCents + withAffiliate.authorCents,
    1999,
  );
  assert.equal(withAffiliate.affiliateCents, 1000);
  assert.equal(withAffiliate.platformCents, 200);
  assert.equal(withAffiliate.authorCents, 799);
});

test("saleRevenueSplit deducts tax first, then affiliate, then 80/20", () => {
  // 100.00 EUR gross with 20% AT VAT (16.67 EUR tax -> 83.33 EUR net)
  const noAff = saleRevenueSplit(10000, 0, 0, 1667);
  assert.equal(noAff.retainedCents, 8333);
  assert.equal(noAff.taxCents, 1667);
  assert.equal(noAff.affiliateCents, 0);
  assert.equal(noAff.platformCents, 1667);
  assert.equal(noAff.authorCents, 6666);
  assert.equal(noAff.taxCents + noAff.affiliateCents + noAff.platformCents + noAff.authorCents, 10000);

  const withAff = saleRevenueSplit(10000, 0, AFFILIATE_RATE_BPS, 1667);
  assert.equal(withAff.retainedCents, 8333);
  assert.equal(withAff.taxCents, 1667);
  assert.equal(withAff.affiliateCents, 4167);
  assert.equal(withAff.platformCents, 833);
  assert.equal(withAff.authorCents, 3333);
  assert.equal(withAff.taxCents + withAff.affiliateCents + withAff.platformCents + withAff.authorCents, 10000);

  // 50% partial refund scales tax and net proportionally
  assert.equal(retainedNetCents(10000, 5000, 1667), 4167);
  const partialNoAff = saleRevenueSplit(10000, 5000, 0, 1667);
  assert.equal(partialNoAff.retainedGrossCents, 5000);
  assert.equal(partialNoAff.retainedCents, 4167);
  assert.equal(partialNoAff.taxCents, 833);
  assert.equal(
    partialNoAff.taxCents + partialNoAff.affiliateCents + partialNoAff.platformCents + partialNoAff.authorCents,
    5000,
  );

  const partialWithAff = saleRevenueSplit(10000, 5000, AFFILIATE_RATE_BPS, 1667);
  assert.equal(
    partialWithAff.taxCents + partialWithAff.affiliateCents + partialWithAff.platformCents + partialWithAff.authorCents,
    5000,
  );

  // Full refund zeroes every share
  const fullRefund = saleRevenueSplit(10000, 10000, AFFILIATE_RATE_BPS, 1667);
  assert.deepEqual(fullRefund, {
    retainedCents: 0,
    retainedGrossCents: 0,
    taxCents: 0,
    affiliateCents: 0,
    authorCents: 0,
    platformCents: 0,
  });
});

test("allocateCents and allocateRefund preserve exact totals", () => {
  const split = allocateCents(1000, [100, 100, 100]);
  assert.equal(split.reduce((a, b) => a + b, 0), 1000);
  assert.deepEqual(split, [334, 333, 333]);

  const refunds = allocateRefund(500, split);
  assert.equal(refunds.reduce((a, b) => a + b, 0), 500);
  assert.deepEqual(refunds, [334, 166, 0]);
});

test("learningQuizDto keeps aiAvailable false and hides freeText model answer before submission", () => {
  const questionId = "11111111-1111-4111-8111-111111111111";
  const questions = [
    {
      id: questionId,
      type: "freeText" as const,
      prompt: "Beschreibe den Spannungsbogen.",
      explanation: "",
      sampleAnswer: "GEHEIME_MUSTERLOESUNG",
      criteria: "Einstieg, Konflikt, Auflösung",
    },
  ];
  const state = learningQuizState(questions, 1, undefined);
  const dto = learningQuizDto(questions, state, false, false);
  assert.ok(dto);
  assert.equal(dto.aiAvailable, false);
  assert.equal(JSON.stringify(dto).includes("GEHEIME_MUSTERLOESUNG"), false);
});

test("formatMoney formats German EUR values", () => {
  const formatted = formatMoney(2490);
  assert.ok(formatted.includes("24,90"));
  assert.ok(formatted.includes("€"));
});

test("siteOrigin uses NEXT_PUBLIC_APP_URL or SITE_URL", () => {
  assert.equal(siteOrigin({ SITE_URL: "https://bucharena.org/" }), "https://bucharena.org");
  assert.equal(siteOrigin({ NEXT_PUBLIC_APP_URL: "https://bucharena.org" }), "https://bucharena.org");
  assert.equal(siteOrigin({}), "http://localhost:3000");
});

test("resolveLegalDetails unescapes literal \\n in LEGAL_ADDRESS", () => {
  const details = resolveLegalDetails({ LEGAL_ADDRESS: "Herrengutgasse 16b\\n6923 Lauterach" });
  assert.equal(details.address, "Herrengutgasse 16b\n6923 Lauterach");
});
