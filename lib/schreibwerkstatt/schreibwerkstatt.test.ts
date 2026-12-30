import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SW_COLLECTIONS } from "./db/collection-names";
import { emptyDraft, localDraftSchema } from "./domain/local-draft";
import { publicationIssues } from "./domain/publication";
import { retainedNetCents, saleRevenueSplit, pickLatestAffiliateCandidate, AFFILIATE_RATE_BPS } from "./domain/affiliates";
import { authorSaleSchema } from "./domain/author-report";
import { allocateCents, allocateRefund } from "./domain/payments";
import { applyAiAssessment, quizActionSchema, applyQuizAction, learningQuizDto, learningQuizState } from "./domain/learning-quiz";
import {
  draftQuestionSchema,
  duplicateDraftQuestion,
  gradeAnswer,
  isClozeAttemptValid,
  questionFeedbackParts,
  questionReadinessIssues,
  questionTypes,
} from "./domain/quiz";
import { EXAMPLE_COURSE_DRAFT, EXAMPLE_VIDEO_URL } from "./domain/example-course";
import { videoSource } from "./domain/video-source";
import { hasVideoSignature } from "./domain/video-upload";
import { isFullscreenCourseStudyPath } from "./fullscreen-study";
import { enrollmentSchema } from "./domain/schemas";
import { hasTrailingInputs } from "./domain/lesson-sequence";
import { shouldAutoCompleteAfterQuiz } from "./db/lesson-completion";
import {
  calculateVoucherPricing,
  checkVoucherEligibility,
  generateRandomVoucherCode,
  normalizeVoucherCode,
  viennaEndOfDay,
  voucherCodeSchema,
} from "./domain/vouchers";
import { isBuiltinExampleAssetUrl, isLessonInputReady, lessonInputSchema } from "./domain/lesson-input";
import { mergeGlossaryEntries, parseGlossaryText } from "./domain/glossary-import";
import { formatMoney } from "./i18n/config";
import { siteOrigin } from "./domain/site-url";
import { resolveLegalDetails } from "./domain/legal";
import { hasPermission, resolveSwAccountRoles } from "./domain/access";
import { extractRichTextMediaIds, richTextDocumentSchema } from "./domain/rich-text";
import { hasMediaSignature, isInlineSafeDownload, resolveUploadMime } from "./domain/media-upload";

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

test("resolveSwAccountRoles and hasPermission enforce creator approval gate", () => {
  const userId = "22222222-2222-4222-8222-222222222222";

  const unapprovedRoles = resolveSwAccountRoles("USER", false);
  assert.deepEqual(unapprovedRoles, ["user"]);
  assert.equal(hasPermission({ userId, roles: unapprovedRoles }, "learn"), true);
  assert.equal(hasPermission({ userId, roles: unapprovedRoles }, "course:create"), false);
  assert.equal(hasPermission({ userId, roles: unapprovedRoles }, "course:edit", userId), false);
  assert.equal(hasPermission({ userId, roles: unapprovedRoles }, "creator:edit", userId), false);

  const approvedRoles = resolveSwAccountRoles("USER", true);
  assert.deepEqual(approvedRoles, ["user", "creator"]);
  assert.equal(hasPermission({ userId, roles: approvedRoles }, "learn"), true);
  assert.equal(hasPermission({ userId, roles: approvedRoles }, "course:create"), true);
  assert.equal(hasPermission({ userId, roles: approvedRoles }, "course:edit", userId), true);
  assert.equal(hasPermission({ userId, roles: approvedRoles }, "creator:edit", userId), true);

  const revokedRoles = resolveSwAccountRoles("USER", false, ["user", "creator"]);
  assert.deepEqual(revokedRoles, ["user"]);

  const adminRoles = resolveSwAccountRoles("ADMIN", false);
  assert.deepEqual(adminRoles, ["user", "creator", "admin"]);
  assert.equal(hasPermission({ userId, roles: adminRoles }, "course:create"), true);

  const superAdminRoles = resolveSwAccountRoles("SUPERADMIN", false);
  assert.deepEqual(superAdminRoles, ["user", "creator", "admin"]);
  assert.equal(hasPermission({ userId, roles: superAdminRoles }, "course:create"), true);
});

test("richTextDocumentSchema accepts blog editor nodes, links, alignments, and images", () => {
  const mediaId = "33333333-3333-4333-8333-333333333333";
  const otherMediaId = "44444444-4444-4444-8444-444444444444";
  const validDoc = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [{ type: "text", text: "Titel" }] },
      { type: "heading", attrs: { level: 2, textAlign: null }, content: [{ type: "text", text: "Untertitel" }] },
      {
        type: "paragraph",
        attrs: { textAlign: "justify" },
        content: [
          {
            type: "text",
            text: "BuchArena",
            marks: [{ type: "link", attrs: { href: "https://bucharena.org", target: "_blank", rel: "noopener noreferrer", class: null, title: null } }],
          },
        ],
      },
      { type: "horizontalRule" },
      {
        type: "image",
        attrs: {
          src: `/api/schreibwerkstatt/media/${mediaId}`,
          alt: "Beispielbild",
          title: null,
          width: "400",
          height: null,
          align: "left",
          mediaId,
        },
      },
      {
        type: "image",
        attrs: {
          src: "https://example.com/bild.jpg",
          alt: "",
          title: null,
          width: "100%",
          height: null,
          align: "center",
          mediaId: null,
        },
      },
      {
        type: "blockquote",
        content: [
          {
            type: "image",
            attrs: {
              src: `/api/schreibwerkstatt/media/${otherMediaId}`,
              alt: null,
              title: null,
              width: null,
              height: null,
              align: null,
              mediaId: otherMediaId,
            },
          },
          {
            type: "image",
            attrs: {
              src: `/api/schreibwerkstatt/media/${mediaId}`,
              alt: null,
              title: null,
              width: null,
              height: null,
              align: null,
              mediaId,
            },
          },
        ],
      },
    ],
  };

  assert.equal(richTextDocumentSchema.safeParse(validDoc).success, true);
  assert.deepEqual(extractRichTextMediaIds(validDoc), [mediaId, otherMediaId]);

  // Unsafe javascript: link rejected
  assert.equal(
    richTextDocumentSchema.safeParse({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "X", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }],
    }).success,
    false,
  );

  // Base64 data: image rejected
  assert.equal(
    richTextDocumentSchema.safeParse({
      type: "doc",
      content: [{ type: "image", attrs: { src: "data:image/png;base64,abc", alt: "" } }],
    }).success,
    false,
  );

  // Mismatched mediaId and src rejected
  assert.equal(
    richTextDocumentSchema.safeParse({
      type: "doc",
      content: [{ type: "image", attrs: { src: `/api/schreibwerkstatt/media/${mediaId}`, mediaId: otherMediaId } }],
    }).success,
    false,
  );

  // Invalid width and alignment rejected
  assert.equal(
    richTextDocumentSchema.safeParse({
      type: "doc",
      content: [{ type: "image", attrs: { src: "https://example.com/a.png", width: "99999" } }],
    }).success,
    false,
  );
  assert.equal(
    richTextDocumentSchema.safeParse({
      type: "doc",
      content: [{ type: "image", attrs: { src: "https://example.com/a.png", align: "justify" } }],
    }).success,
    false,
  );

  // Image-only richText block is considered ready
  const imageOnlyDoc = richTextDocumentSchema.parse({
    type: "doc",
    content: [{ type: "image", attrs: { src: `/api/schreibwerkstatt/media/${mediaId}`, mediaId, alt: "" } }],
  });
  assert.equal(
    isLessonInputReady({
      id: "55555555-5555-4555-8555-555555555555",
      type: "richText",
      title: "",
      document: imageOnlyDoc,
    }),
    true,
  );
});

test("multi-question freeText validates, hides solutions, duplicates IDs, and accepts record answers", () => {
  const qId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const sub1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const sub2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const multi = draftQuestionSchema.parse({
    id: qId,
    type: "freeText",
    prompt: "",
    explanation: "Vergleiche beide Antworten.",
    sampleAnswer: "",
    criteria: "",
    subQuestions: [
      { id: sub1, prompt: "Was ist ein Glaubenssatz?", sampleAnswer: "MUSTER_1", criteria: "Kernbegriff" },
      { id: sub2, prompt: "Nenne ein Beispiel.", sampleAnswer: "MUSTER_2", criteria: "" },
    ],
  });

  // Optional overarching prompt & optional per-sub-question criteria
  assert.deepEqual(questionReadinessIssues(multi), []);

  // Duplicate IDs rejected
  assert.equal(
    draftQuestionSchema.safeParse({
      ...multi,
      subQuestions: [
        { id: sub1, prompt: "A", sampleAnswer: "1", criteria: "" },
        { id: sub1, prompt: "B", sampleAnswer: "2", criteria: "" },
      ],
    }).success,
    false,
  );

  // Duplicate produces fresh IDs
  const copy = duplicateDraftQuestion(multi);
  assert.equal(copy.type, "freeText");
  assert.notEqual(copy.id, multi.id);
  if (copy.type === "freeText") {
    assert.equal(copy.subQuestions?.length, 2);
    assert.notEqual(copy.subQuestions![0].id, sub1);
    assert.notEqual(copy.subQuestions![1].id, sub2);
  }

  // Solutions hidden before submission
  const state = learningQuizState([multi], 1, undefined);
  const dtoBefore = learningQuizDto([multi], state, false, false);
  assert.ok(dtoBefore);
  assert.equal(dtoBefore.feedback, null);
  assert.equal(JSON.stringify(dtoBefore).includes("MUSTER_1"), false);
  assert.equal(JSON.stringify(dtoBefore).includes("MUSTER_2"), false);

  // Rejects plain string or missing sub-question answer
  assert.throws(() =>
    applyQuizAction([multi], state, { action: "answer", questionId: qId, answer: "nur eins" }),
  );
  assert.throws(() =>
    applyQuizAction([multi], state, { action: "answer", questionId: qId, answer: { [sub1]: "ok" } }),
  );

  // Accepts complete record and reveals solutions for self-comparison
  const answered = applyQuizAction([multi], state, {
    action: "answer",
    questionId: qId,
    answer: { [sub1]: "Meine erste Antwort", [sub2]: "Meine zweite Antwort" },
  });
  const dtoCompare = learningQuizDto([multi], answered, false, false);
  assert.ok(dtoCompare?.feedback?.subQuestions);
  assert.equal(dtoCompare.feedback.subQuestions.length, 2);
  assert.equal(dtoCompare.feedback.subQuestions[0].sampleAnswer, "MUSTER_1");
  assert.equal(dtoCompare.feedback.subQuestions[1].sampleAnswer, "MUSTER_2");

  const self = { action: "selfAssess", questionId: qId, correct: true } as const;
  assert.equal(quizActionSchema.safeParse({ ...self, version: 1, publicationVersion: 1 }).success, false);
  assert.throws(() => applyQuizAction([multi], answered, self));
  assert.equal(applyQuizAction([multi], answered, self, true).state.result, "correct");
  assert.equal(learningQuizDto([multi], answered, false, true)?.feedback, null);
  const assessment = { feedback: "Hinweis", strengths: [], improvements: [] };
  const pending = applyAiAssessment(answered, qId, { ...assessment, verdict: "uncertain" });
  assert.equal(pending.answers[qId].grade, "ungraded");
  assert.deepEqual(pending.state.passed, []);
  const graded = applyAiAssessment(pending, qId, { ...assessment, verdict: "correct" });
  assert.equal(graded.mastery[qId].aiVerified, true);
  assert.throws(() => applyAiAssessment(graded, qId, { ...assessment, verdict: "correct" }));
  assert.equal(graded.state.result, "correct");
  assert.deepEqual(graded.state.passed, [qId]);

  // Single-question freeText remains backwards compatible
  const single = draftQuestionSchema.parse({
    id: qId,
    type: "freeText",
    prompt: "Einzelfrage",
    explanation: "",
    sampleAnswer: "Muster",
    criteria: "Kriterium",
  });
  assert.deepEqual(questionReadinessIssues(single), []);
});

test("multi-item cloze isolates word banks, grades accurately, and preserves single-item compatibility", () => {
  const qId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const i1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const i2 = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  const multi = draftQuestionSchema.parse({
    id: qId,
    type: "cloze",
    prompt: "",
    explanation: "",
    text: "",
    items: [
      { id: i1, prompt: "Astronomie", text: "Die [[Sonne]] ist ein [[Stern]].", distractors: ["Mond"] },
      { id: i2, prompt: "Biologie", text: "Pflanzen betreiben [[Fotosynthese]]." },
    ],
  });

  assert.deepEqual(questionReadinessIssues(multi), []);

  // Duplicate IDs rejected
  assert.equal(
    draftQuestionSchema.safeParse({
      ...multi,
      items: [
        { id: i1, prompt: "A", text: "[[x]]" },
        { id: i1, prompt: "B", text: "[[y]]" },
      ],
    }).success,
    false,
  );

  // Duplicate creates fresh IDs
  const copy = duplicateDraftQuestion(multi);
  assert.notEqual(copy.id, multi.id);
  if (copy.type === "cloze") {
    assert.notEqual(copy.items![0].id, i1);
    assert.notEqual(copy.items![1].id, i2);
  }

  // Word bank isolation: cannot put item 2's word into item 1
  assert.equal(multi.type, "cloze");
  if (multi.type !== "cloze") throw new Error("expected cloze");
  assert.equal(isClozeAttemptValid(multi, ["Fotosynthese", "Stern", "Sonne"]), false);
  assert.equal(isClozeAttemptValid(multi, ["Sonne", "Stern", "Fotosynthese"]), true);
  assert.equal(gradeAnswer(multi, ["Sonne", "Stern", "Fotosynthese"]), "correct");
  assert.equal(gradeAnswer(multi, ["Mond", "Stern", "Fotosynthese"]), "incorrect");

  const parts = questionFeedbackParts(multi, ["Mond", "Stern", "Fotosynthese"]);
  assert.ok(parts);
  assert.equal(parts.totalCount, 3);
  assert.equal(parts.correctCount, 2);
  assert.deepEqual(parts.states, { "0": "incorrect", "1": "correct", "2": "correct" });

  // DTO keeps separate shuffled word banks per item
  const state = learningQuizState([multi], 1, undefined);
  const dto = learningQuizDto([multi], state, false, false);
  assert.ok(dto);
  const q = dto.items[0];
  assert.equal(q.type, "cloze");
  if (q.type === "cloze") {
    assert.equal(q.items?.length, 2);
    assert.deepEqual([...q.items![0].words].sort(), ["Mond", "Sonne", "Stern"]);
    assert.deepEqual(q.items![1].words, ["Fotosynthese"]);
  }
});

test("parseGlossaryText and mergeGlossaryEntries handle formats, duplicates, invalid lines, and cap", () => {
  const input = [
    "Begriff: Erklärung",
    "- Glaubenssatz: Tief verankerte Überzeugung: wichtig im Coaching.",
    "1. Mentaltraining; Gezieltes Üben mentaler Stärke.",
    "Fokus\tBewusste Ausrichtung der Aufmerksamkeit",
    "Resilienz – Innere Widerstandskraft",
    "Glaubenssatz: Aktualisierte Definition.",
    "Zeile ohne Trennzeichen",
    `${"A".repeat(121)}: Zu lang`,
  ].join("\n");

  const parsed = parseGlossaryText(input);
  assert.equal(parsed.duplicateCountInInput, 1);
  assert.equal(parsed.entries.length, 4);
  assert.equal(parsed.entries[0].term, "Glaubenssatz");
  assert.equal(parsed.entries[0].definition, "Aktualisierte Definition.");
  assert.equal(parsed.entries[1].term, "Mentaltraining");
  assert.equal(parsed.entries[2].term, "Fokus");
  assert.equal(parsed.entries[3].term, "Resilienz");
  assert.equal(parsed.invalidLines.length, 2);
  assert.equal(parsed.invalidLines[0].reason, "missing_separator");
  assert.equal(parsed.invalidLines[1].reason, "term_too_long");

  const existing = [
    { id: "11111111-1111-4111-8111-111111111111", term: "Glaubenssatz", definition: "Alt" },
  ];
  let seq = 0;
  const skip = mergeGlossaryEntries(existing, parsed.entries, {
    overwriteExisting: false,
    createId: () => `id-${++seq}`,
  });
  assert.equal(skip.added, 3);
  assert.equal(skip.updated, 0);
  assert.equal(skip.skippedExisting, 1);
  assert.equal(skip.next[0].definition, "Alt");

  const overwrite = mergeGlossaryEntries(existing, parsed.entries, {
    overwriteExisting: true,
    createId: () => `id-${++seq}`,
  });
  assert.equal(overwrite.added, 3);
  assert.equal(overwrite.updated, 1);
  assert.equal(overwrite.next[0].definition, "Aktualisierte Definition.");

  const capped = mergeGlossaryEntries(existing, parsed.entries, {
    overwriteExisting: false,
    maxEntries: 2,
    createId: () => `id-${++seq}`,
  });
  assert.equal(capped.overflow, 2);
  assert.equal(capped.next.length, 2);
});

test("resolveUploadMime, hasMediaSignature, isInlineSafeDownload, and lessonInputSchema support multi-format downloads", () => {
  // MIME resolution across OS/browser quirks
  assert.equal(resolveUploadMime("workbook.pdf", "application/pdf"), "application/pdf");
  assert.equal(
    resolveUploadMime("vorlage.docx", "application/octet-stream"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    resolveUploadMime("vorlage.docx", "application/zip"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    resolveUploadMime("tabelle.xlsx", ""),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  assert.equal(resolveUploadMime("daten.csv", "application/vnd.ms-excel"), "text/csv");
  assert.equal(resolveUploadMime("notizen.md", "text/plain"), "text/markdown");
  assert.equal(resolveUploadMime("buch.epub", "application/octet-stream"), "application/epub+zip");
  assert.equal(resolveUploadMime("bonus.zip", "application/x-zip-compressed"), "application/zip");
  assert.equal(resolveUploadMime("meditation.m4a", "audio/x-m4a"), "audio/mp4");
  assert.equal(resolveUploadMime("sound.wav", "audio/x-wav"), "audio/wav");

  // Unsafe formats rejected even with spoofed MIME
  assert.equal(resolveUploadMime("seite.html", "text/plain"), null);
  assert.equal(resolveUploadMime("grafik.svg", "image/png"), null);
  assert.equal(resolveUploadMime("makro.docm", "application/zip"), null);
  assert.equal(resolveUploadMime("app.exe", "application/octet-stream"), null);
  assert.equal(resolveUploadMime("script.js", "text/plain"), null);

  // Magic byte / content signature checks
  const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
  assert.equal(hasMediaSignature(zipHeader, "application/zip"), true);
  assert.equal(
    hasMediaSignature(zipHeader, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    true,
  );
  assert.equal(hasMediaSignature(zipHeader, "application/epub+zip"), true);
  assert.equal(hasMediaSignature(new Uint8Array([0x25, 0x50, 0x44, 0x46]), "application/zip"), false);

  const oleHeader = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.equal(hasMediaSignature(oleHeader, "application/msword"), true);
  assert.equal(hasMediaSignature(oleHeader, "application/vnd.ms-excel"), true);

  assert.equal(hasMediaSignature(new TextEncoder().encode("{\\rtf1"), "application/rtf"), true);
  assert.equal(hasMediaSignature(new TextEncoder().encode("RIFFxxxxWAVE"), "audio/wav"), true);
  assert.equal(hasMediaSignature(new TextEncoder().encode("xxxxftypM4A "), "audio/mp4"), true);

  // Tiny plain text / csv / md (< 12 bytes) accepted; NUL bytes rejected
  assert.equal(hasMediaSignature(new TextEncoder().encode("a;b\n"), "text/csv"), true);
  assert.equal(hasMediaSignature(new TextEncoder().encode("# Hi"), "text/markdown"), true);
  assert.equal(hasMediaSignature(new Uint8Array([0x41, 0x00, 0x42]), "text/plain"), false);

  // Inline safety: only PDF and native audio
  assert.equal(isInlineSafeDownload("application/pdf"), true);
  assert.equal(isInlineSafeDownload("audio/mpeg"), true);
  assert.equal(isInlineSafeDownload("audio/wav"), true);
  assert.equal(isInlineSafeDownload("audio/mp4"), true);
  assert.equal(isInlineSafeDownload("application/zip"), false);
  assert.equal(isInlineSafeDownload("text/plain"), false);
  assert.equal(isInlineSafeDownload("application/epub+zip"), false);
  assert.equal(
    isInlineSafeDownload("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    false,
  );

  // Backwards compatibility for legacy & new download blocks
  const blockId = "66666666-6666-4666-8666-666666666666";
  const mediaId = "77777777-7777-4777-8777-777777777777";
  assert.equal(
    lessonInputSchema.safeParse({ id: blockId, type: "pdf", title: "Skript", url: "", mediaId, description: "" }).success,
    true,
  );
  assert.equal(
    lessonInputSchema.safeParse({
      id: blockId,
      type: "pdf",
      title: "Workbook",
      url: "",
      mediaId,
      description: "Zum Ausfüllen",
      fileName: "workbook.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }).success,
    true,
  );
});

test("EXAMPLE_COURSE_DRAFT is valid, publication-ready, and covers all block and question formats", () => {
  const parsed = localDraftSchema.safeParse(EXAMPLE_COURSE_DRAFT);
  assert.equal(parsed.success, true);
  assert.deepEqual(publicationIssues(EXAMPLE_COURSE_DRAFT), []);

  const blockTypes = new Set(EXAMPLE_COURSE_DRAFT.lessons.flatMap((lesson) => lesson.blocks.map((block) => block.type)));
  for (const required of ["richText", "image", "video", "pdf"] as const) {
    assert.ok(blockTypes.has(required), `Missing lesson block format: ${required}`);
  }

  const foundQuestionTypes = new Set(EXAMPLE_COURSE_DRAFT.lessons.flatMap((lesson) => lesson.questions.map((q) => q.type)));
  for (const required of questionTypes) {
    assert.ok(foundQuestionTypes.has(required), `Missing question format: ${required}`);
  }

  // Both cloze modes (bank + text) and both numeric modes (exact + range) are represented.
  const clozeModes = new Set(
    EXAMPLE_COURSE_DRAFT.lessons
      .flatMap((lesson) => lesson.questions)
      .filter((q): q is Extract<typeof q, { type: "cloze" }> => q.type === "cloze")
      .map((q) => q.inputMode ?? "bank"),
  );
  assert.ok(clozeModes.has("bank"));
  assert.ok(clozeModes.has("text"));

  const numericModes = new Set(
    EXAMPLE_COURSE_DRAFT.lessons
      .flatMap((lesson) => lesson.questions)
      .filter((q): q is Extract<typeof q, { type: "numeric" }> => q.type === "numeric")
      .map((q) => q.mode ?? "exact"),
  );
  assert.ok(numericModes.has("exact"));
  assert.ok(numericModes.has("range"));

  // Built-in example asset allowlist rejects traversal/external/other paths.
  assert.equal(isBuiltinExampleAssetUrl("/schreibwerkstatt/beispiel/dramaturgie-spannungskurve.png"), true);
  assert.equal(isBuiltinExampleAssetUrl(EXAMPLE_VIDEO_URL), true);
  assert.equal(isBuiltinExampleAssetUrl("/schreibwerkstatt/beispiel/../secret.png"), false);
  assert.equal(isBuiltinExampleAssetUrl("/schreibwerkstatt/beispiel/script.js"), false);
  assert.equal(isBuiltinExampleAssetUrl("/api/other/file.png"), false);

  // Both direct MP4 file video and YouTube video are represented and recognized.
  const videoBlocks = EXAMPLE_COURSE_DRAFT.lessons.flatMap((lesson) =>
    lesson.blocks.filter((block): block is Extract<typeof block, { type: "video" }> => block.type === "video"),
  );
  assert.ok(
    videoBlocks.some((block) => block.url === EXAMPLE_VIDEO_URL && videoSource(block.url)?.provider === "file"),
    "Missing direct MP4 example video block",
  );
  assert.ok(
    videoBlocks.some((block) => videoSource(block.url)?.provider === "youtube"),
    "Missing YouTube example video block",
  );
  assert.deepEqual(videoSource(EXAMPLE_VIDEO_URL), { provider: "file", url: EXAMPLE_VIDEO_URL });
  assert.equal(videoSource("/schreibwerkstatt/beispiel/dramaturgie-spannungskurve.png"), null);

  const mp4Bytes = readFileSync(join(process.cwd(), "public", EXAMPLE_VIDEO_URL.replace(/^\/+/, "")));
  assert.equal(hasVideoSignature(mp4Bytes, "video/mp4"), true);
});

test("isFullscreenCourseStudyPath matches only distraction-free study, example, and preview routes", () => {
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/lernen/mein-kurs/123"), true);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/lernen/mein-kurs"), true);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/lernen"), true);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/beispielkurs"), true);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/kurse/mein-kurs/vorschau/abc"), true);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt"), false);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/kurse/mein-kurs"), false);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/konto/lernen"), false);
  assert.equal(isFullscreenCourseStudyPath("/schreibwerkstatt/werkstatt/bearbeiten"), false);
  assert.equal(isFullscreenCourseStudyPath(null), false);
});

test("voucher domain validates codes, pricing, Stripe minimum, eligibility, and enrollment schema", () => {
  assert.equal(normalizeVoucherCode("  leser-2026 "), "LESER-2026");
  assert.equal(voucherCodeSchema.safeParse("  leser-2026 ").success, true);
  assert.equal(voucherCodeSchema.safeParse("ab").success, false);
  assert.equal(voucherCodeSchema.safeParse("bad code!").success, false);

  const generated = generateRandomVoucherCode(() => Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
  assert.match(generated, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{2}$/);

  // Free gift voucher
  assert.deepEqual(calculateVoucherPricing({ kind: "free", percentOff: null, amountOffCents: null }, 2900), {
    ok: true,
    originalCents: 2900,
    discountCents: 2900,
    finalCents: 0,
    isFree: true,
  });

  // Percent discounts (partial & 100%)
  assert.deepEqual(calculateVoucherPricing({ kind: "percent", percentOff: 20, amountOffCents: null }, 2900), {
    ok: true,
    originalCents: 2900,
    discountCents: 580,
    finalCents: 2320,
    isFree: false,
  });
  assert.deepEqual(calculateVoucherPricing({ kind: "percent", percentOff: 100, amountOffCents: null }, 2900), {
    ok: true,
    originalCents: 2900,
    discountCents: 2900,
    finalCents: 0,
    isFree: true,
  });

  // Fixed amount discounts (partial, capped free, and below Stripe minimum 0.50 EUR)
  assert.deepEqual(calculateVoucherPricing({ kind: "amount", percentOff: null, amountOffCents: 500 }, 2900), {
    ok: true,
    originalCents: 2900,
    discountCents: 500,
    finalCents: 2400,
    isFree: false,
  });
  assert.deepEqual(calculateVoucherPricing({ kind: "amount", percentOff: null, amountOffCents: 5000 }, 2900), {
    ok: true,
    originalCents: 2900,
    discountCents: 2900,
    finalCents: 0,
    isFree: true,
  });
  assert.deepEqual(calculateVoucherPricing({ kind: "amount", percentOff: null, amountOffCents: 2860 }, 2900), {
    ok: false,
    reason: "below_stripe_minimum",
    finalCents: 40,
  });
  assert.deepEqual(calculateVoucherPricing({ kind: "free", percentOff: null, amountOffCents: null }, 0), {
    ok: false,
    reason: "free_course",
  });

  // Eligibility checks including Europe/Vienna end-of-day expiry
  const courseA = "11111111-1111-4111-8111-111111111111";
  const courseB = "22222222-2222-4222-8222-222222222222";
  const expiry = viennaEndOfDay("2026-12-31");
  const base = { active: true, courseIds: [courseA], expiresAt: expiry, maxRedemptions: 2, redeemedCount: 1 };
  assert.equal(checkVoucherEligibility(base, courseA, new Date("2026-12-31T22:00:00Z")).ok, true);
  assert.equal(checkVoucherEligibility(base, courseA, new Date("2026-12-31T23:00:00Z")).ok, false);
  assert.equal(checkVoucherEligibility(base, courseB, new Date("2026-12-20T12:00:00Z")).ok, false);
  assert.equal(checkVoucherEligibility({ ...base, active: false }, courseA, new Date("2026-12-20T12:00:00Z")).ok, false);
  assert.equal(checkVoucherEligibility({ ...base, redeemedCount: 2 }, courseA, new Date("2026-12-20T12:00:00Z")).ok, false);

  // Enrollment schema enforces voucherId strictly for source === "voucher"
  const now = new Date();
  const baseEnrollment = {
    _id: "33333333-3333-4333-8333-333333333333",
    userId: "44444444-4444-4444-8444-444444444444",
    courseId: courseA,
    completedLessonIds: [],
    createdAt: now,
    updatedAt: now,
  };
  assert.equal(
    enrollmentSchema.safeParse({ ...baseEnrollment, source: "voucher", voucherId: "55555555-5555-4555-8555-555555555555" }).success,
    true,
  );
  assert.equal(enrollmentSchema.safeParse({ ...baseEnrollment, source: "voucher" }).success, false);
  assert.equal(
    enrollmentSchema.safeParse({ ...baseEnrollment, source: "free", voucherId: "55555555-5555-4555-8555-555555555555" }).success,
    false,
  );
});

test("pickLatestAffiliateCandidate uses Last-Touch, skips expired and self-referrals", () => {
  const buyer = "11111111-1111-4111-8111-111111111111";
  const affA = "22222222-2222-4222-8222-222222222222";
  const affB = "33333333-3333-4333-8333-333333333333";
  const now = new Date("2026-12-10T12:00:00Z");

  assert.equal(pickLatestAffiliateCandidate([], buyer, now), null);
  assert.equal(pickLatestAffiliateCandidate([null, undefined], buyer, now), null);

  // Last-Touch picks candidate with latest createdAt
  const picked = pickLatestAffiliateCandidate(
    [
      { affiliateId: affA, createdAt: new Date("2026-12-01T12:00:00Z"), expiresAt: new Date("2026-12-31T12:00:00Z") },
      { affiliateId: affB, createdAt: new Date("2026-12-05T12:00:00Z"), expiresAt: new Date("2027-01-04T12:00:00Z") },
    ],
    buyer,
    now,
  );
  assert.equal(picked?.affiliateId, affB);

  // Ignores expired newer link and falls back to still-valid older link
  const fallback = pickLatestAffiliateCandidate(
    [
      { affiliateId: affA, createdAt: new Date("2026-12-01T12:00:00Z"), expiresAt: new Date("2026-12-31T12:00:00Z") },
      { affiliateId: affB, createdAt: new Date("2026-12-05T12:00:00Z"), expiresAt: new Date("2026-12-10T12:00:00Z") },
    ],
    buyer,
    now,
  );
  assert.equal(fallback?.affiliateId, affA);

  // Ignores self-referrals
  const noSelf = pickLatestAffiliateCandidate(
    [
      { affiliateId: affA, createdAt: new Date("2026-12-01T12:00:00Z"), expiresAt: new Date("2026-12-31T12:00:00Z") },
      { affiliateId: buyer, createdAt: new Date("2026-12-09T12:00:00Z"), expiresAt: new Date("2027-01-08T12:00:00Z") },
    ],
    buyer,
    now,
  );
  assert.equal(noSelf?.affiliateId, affA);
  assert.equal(
    pickLatestAffiliateCandidate(
      [{ affiliateId: buyer, createdAt: new Date("2026-12-09T12:00:00Z"), expiresAt: new Date("2027-01-08T12:00:00Z") }],
      buyer,
      now,
    ),
    null,
  );
});

test("authorSaleSchema accepts optional affiliateId snapshot", () => {
  const baseSale = {
    _id: "11111111-1111-4111-8111-111111111111",
    creatorId: "22222222-2222-4222-8222-222222222222",
    courseId: "33333333-3333-4333-8333-333333333333",
    userId: "44444444-4444-4444-8444-444444444444",
    reference: "cs_test_123",
    purchasedAt: new Date("2026-12-10T12:00:00Z"),
    currency: "EUR" as const,
    courseTitle: "Schreibkurs",
    amountCents: 2900,
    paymentStatus: "paid" as const,
    payoutStatus: "pending" as const,
  };
  assert.equal(authorSaleSchema.safeParse(baseSale).success, true);
  assert.equal(
    authorSaleSchema.safeParse({ ...baseSale, affiliateId: "55555555-5555-4555-8555-555555555555" }).success,
    true,
  );
  assert.equal(authorSaleSchema.safeParse({ ...baseSale, affiliateId: null }).success, true);
  assert.equal(authorSaleSchema.safeParse({ ...baseSale, affiliateId: "invalid" }).success, false);
});

test("isValidSwStorageKey allows storage keys for all 24 supported upload extensions", async () => {
  const { isValidSwStorageKey } = await import("./domain/media-storage");
  const { uploadTypes } = await import("./domain/media-upload");
  const id = "11111111-1111-4111-8111-111111111111";
  const fileId = "22222222-2222-4222-8222-222222222222";
  assert.equal(isValidSwStorageKey(""), true);
  for (const entry of Object.values(uploadTypes)) {
    const key = `${entry.directory}/${id}/${fileId}.${entry.extension}`;
    assert.equal(isValidSwStorageKey(key), true, `Expected ${key} to be accepted`);
  }
  assert.equal(isValidSwStorageKey(`documents/${id}/${fileId}.exe`), false);
  assert.equal(isValidSwStorageKey(`documents/../${id}/${fileId}.pdf`), false);
});

test("hasTrailingInputs and shouldAutoCompleteAfterQuiz handle lesson completion transitions", () => {
  const b1 = "11111111-1111-4111-8111-111111111111";
  const b2 = "22222222-2222-4222-8222-222222222222";
  const q1 = "33333333-3333-4333-8333-333333333333";

  // Pure input lesson (no questions)
  assert.equal(hasTrailingInputs([{ kind: "input", id: b1 }, { kind: "input", id: b2 }]), false);
  // Inputs then questions
  assert.equal(hasTrailingInputs([{ kind: "input", id: b1 }, { kind: "question", id: q1 }]), false);
  // Interleaved ending with question
  assert.equal(
    hasTrailingInputs([
      { kind: "input", id: b1 },
      { kind: "question", id: q1 },
      { kind: "input", id: b2 },
      { kind: "question", id: "44444444-4444-4444-8444-444444444444" },
    ]),
    false,
  );
  // Trailing input after last question
  assert.equal(
    hasTrailingInputs([
      { kind: "input", id: b1 },
      { kind: "question", id: q1 },
      { kind: "input", id: b2 },
    ]),
    true,
  );

  const block = (id: string) => ({ id, type: "richText" as const, title: "", document: { type: "doc" as const, content: [{ type: "paragraph" }] } });
  const question = (id: string) => ({ ...duplicateDraftQuestion(EXAMPLE_COURSE_DRAFT.lessons[1].questions[0]), id });

  const lessonNoTrailing = {
    blocks: [block(b1)],
    questions: [question(q1)],
    sequence: [{ kind: "input" as const, id: b1 }, { kind: "question" as const, id: q1 }],
  };
  const lessonWithTrailing = {
    blocks: [block(b1), block(b2)],
    questions: [question(q1)],
    sequence: [
      { kind: "input" as const, id: b1 },
      { kind: "question" as const, id: q1 },
      { kind: "input" as const, id: b2 },
    ],
  };

  assert.equal(shouldAutoCompleteAfterQuiz("feedback", "complete", lessonNoTrailing), true);
  assert.equal(shouldAutoCompleteAfterQuiz("answer", "complete", lessonNoTrailing), true);
  assert.equal(shouldAutoCompleteAfterQuiz("complete", "complete", lessonNoTrailing), false);
  assert.equal(shouldAutoCompleteAfterQuiz("answer", "feedback", lessonNoTrailing), false);
  assert.equal(shouldAutoCompleteAfterQuiz("answer", "deferred", lessonNoTrailing), false);
  assert.equal(shouldAutoCompleteAfterQuiz("feedback", "complete", lessonWithTrailing), false);
});
