import { z } from "zod";
import { storedLearningQuizSchema } from "./learning-quiz";
import { coverCropSchema } from "./course-cover";
import { isClozeTextReady, questionMediaSchema } from "./quiz";
import { numericFields, numericRangeFields, correctionFields, categoryFields, imageLabelFields, shortAnswerFields, trueFalseFields, imageHotspotFields, hotspotAreaSchema, extendedQuestionIssues, isExtendedQuestion } from "./question-formats";

export const idSchema = z.uuid();
export const roleSchema = z.enum(["admin", "creator", "user"]);
export const publicationStatusSchema = z.enum(["draft", "published", "archived"]);
export const languageSchema = z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/).default("de");
export const centsSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const orderSchema = z.number().int().nonnegative();
const titleSchema = z.string().trim().min(1).max(200);
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160);
const timestamps = { createdAt: z.date(), updatedAt: z.date() };
const urlSchema = z.url({ protocol: /^https?$/ });

export const userSchema = z.object({
  _id: idSchema,
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(120),
  roles: z.array(roleSchema).min(1).refine((roles) => new Set(roles).size === roles.length, "duplicate_roles"),
  locale: languageSchema,
  disabledAt: z.date().optional(),
  deletedAt: z.date().optional(),
  managedByUserId: idSchema.optional(),
  learningGroupId: idSchema.optional(),
  learningGroupIds: z.array(idSchema).max(100).refine(ids => new Set(ids).size === ids.length, "duplicate_groups").optional(),
  studentRealName: z.string().trim().min(1).max(120).optional(),
  studentContactEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
  studentCodeHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  adminVersion: z.number().int().nonnegative().optional(),
  ...timestamps,
});

export const creatorSchema = z.object({
  _id: idSchema,
  userId: idSchema,
  slug: slugSchema,
  name: titleSchema,
  bio: z.string().max(4000),
  logoMediaId: idSchema.optional(),
  socialLinks: z.object({
    website: urlSchema.optional(), youtube: urlSchema.optional(), instagram: urlSchema.optional(),
    linkedin: urlSchema.optional(), x: urlSchema.optional(), tiktok: urlSchema.optional(),
  }),
  affiliateCode: z.string().regex(/^[a-zA-Z0-9_-]{6,80}$/),
  ...timestamps,
});

export const courseInputSchema = z.object({
  title: titleSchema,
  slug: slugSchema,
  summary: z.string().trim().max(500).default(""),
  description: z.string().max(30000).default(""),
  category: z.string().trim().max(100).default(""),
  language: languageSchema,
});

export const courseSchema = courseInputSchema.extend({
  _id: idSchema,
  creatorId: idSchema,
  courseGroupId: idSchema,
  status: publicationStatusSchema,
  disabledAt: z.date().optional(),
  adminVersion: z.number().int().nonnegative().optional(),
  coverMediaId: idSchema.optional(),
  coverCrop: coverCropSchema.optional(),
  teaserMediaId: idSchema.optional(),
  ...timestamps,
});

export const mediaSchema = z.object({
  _id: idSchema,
  creatorId: idSchema,
  kind: z.enum(["image", "video", "download"]),
  storageKey: z.string().min(1).max(1024),
  originalName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().nonnegative(),
  language: languageSchema,
  reviewStatus: z.enum(["pending", "approved"]),
  archived: z.boolean().default(false),
  ...timestamps,
});

const blockBase = { id: idSchema };
export const lessonBlockSchema = z.discriminatedUnion("type", [
  z.object({ ...blockBase, type: z.literal("richText"), document: z.object({ type: z.literal("doc"), content: z.array(z.json()) }) }),
  z.object({ ...blockBase, type: z.literal("image"), mediaId: idSchema, alt: z.string().min(1).max(500), caption: z.string().max(1000).default("") }),
  z.object({ ...blockBase, type: z.literal("video"), mediaId: idSchema, title: titleSchema, transcript: z.string().max(100000).optional() }),
  z.object({ ...blockBase, type: z.literal("downloads"), mediaIds: z.array(idSchema).min(1) }),
  z.object({ ...blockBase, type: z.literal("quiz"), questionIds: z.array(idSchema).min(1) }),
]);

export const lessonSchema = z.object({
  _id: idSchema,
  courseId: idSchema,
  title: titleSchema,
  order: orderSchema,
  isPreview: z.boolean().default(false),
  blocks: z.array(lessonBlockSchema).refine((blocks) => new Set(blocks.map((block) => block.id)).size === blocks.length, "duplicate_block_ids"),
  ...timestamps,
});

export const glossaryTermSchema = z.object({
  _id: idSchema, courseId: idSchema, term: titleSchema, definition: z.string().trim().min(1).max(4000), ...timestamps,
});

const questionBase = {
  _id: idSchema, courseId: idSchema, lessonId: idSchema, prompt: z.string().trim().min(1).max(8000),
  hint: z.string().max(2000).optional(),
  sourceBlockId: idSchema, sourceVideoSeconds: z.number().nonnegative().optional(), ...timestamps,
};
const optionSchema = z.object({ id: idSchema, text: z.string().trim().min(1).max(4000) });
const choiceOptionSchema = z.object({
  id: idSchema, text: z.string().max(4000), media: questionMediaSchema.optional(),
}).refine((option) => Boolean(option.text.trim() || option.media), "empty_option");
const matchPairSchema = z.object({
  id: idSchema, left: z.string().max(4000), right: z.string().max(4000),
  leftMedia: questionMediaSchema.optional(), rightMedia: questionMediaSchema.optional(),
}).refine((pair) => Boolean(pair.left.trim() || pair.leftMedia) && Boolean(pair.right.trim() || pair.rightMedia), "empty_pair");
export const questionSchema = z.discriminatedUnion("type", [
  z.object({ ...questionBase, type: z.literal("singleChoice"), options: z.array(choiceOptionSchema).min(2).max(9), correctOptionId: idSchema, shuffleOptions: z.boolean().optional() }),
  z.object({ ...questionBase, type: z.literal("multipleChoice"), options: z.array(choiceOptionSchema).min(2).max(9), correctOptionIds: z.array(idSchema).min(1), shuffleOptions: z.boolean().optional() }),
  z.object({ ...questionBase, type: z.literal("match"), pairs: z.array(matchPairSchema).min(2) }),
  z.object({ ...questionBase, type: z.literal("sort"), orderedItems: z.array(optionSchema).min(2) }),
  z.object({
    ...questionBase, type: z.literal("cloze"), text: z.string().max(12000).refine(isClozeTextReady),
    inputMode: z.enum(["bank", "text"]).optional(),
    distractors: z.array(z.string().trim().min(1).max(1000)).max(10).optional(),
    caseSensitive: z.boolean().optional(),
  }),
  z.object({ ...questionBase, type: z.literal("freeText"), modelAnswer: z.string().trim().min(1), criteria: z.array(z.string().trim().min(1)).min(1) }),
  z.object({ ...questionBase, type: z.literal("numeric"), ...numericFields, ...numericRangeFields }),
  z.object({ ...questionBase, type: z.literal("errorCorrection"), ...correctionFields }),
  z.object({ ...questionBase, type: z.literal("categorize"), ...categoryFields }),
  z.object({ ...questionBase, type: z.literal("imageLabel"), ...imageLabelFields, media: questionMediaSchema }),
  z.object({ ...questionBase, type: z.literal("shortAnswer"), ...shortAnswerFields }),
  z.object({ ...questionBase, type: z.literal("trueFalse"), ...trueFalseFields }),
  z.object({ ...questionBase, prompt: z.string().trim().max(8000), type: z.literal("imageHotspot"), ...imageHotspotFields, areas: z.array(hotspotAreaSchema).min(1).max(9), media: questionMediaSchema }),
]).superRefine((question, context) => {
  const options = question.type === "singleChoice" || question.type === "multipleChoice" ? question.options : question.type === "sort" ? question.orderedItems : question.type === "match" ? question.pairs : [];
  if (new Set(options.map((option) => option.id)).size !== options.length) context.addIssue({ code: "custom", message: "duplicate_option_ids" });
  if (question.type === "singleChoice" && !question.options.some((option) => option.id === question.correctOptionId)) context.addIssue({ code: "custom", message: "unknown_correct_option" });
  if (question.type === "multipleChoice" && (new Set(question.correctOptionIds).size !== question.correctOptionIds.length || question.correctOptionIds.some((id) => !question.options.some((option) => option.id === id)))) context.addIssue({ code: "custom", message: "invalid_correct_options" });
  if (isExtendedQuestion(question) && extendedQuestionIssues(question).length) context.addIssue({ code: "custom", message: "invalid_question_format" });
});

const productBase = {
  _id: idSchema, creatorId: idSchema, title: titleSchema, slug: slugSchema,
  priceCents: centsSchema, currency: z.literal("EUR"), status: publicationStatusSchema, ...timestamps,
};
export const productSchema = z.discriminatedUnion("type", [
  z.object({ ...productBase, type: z.literal("course"), courseIds: z.array(idSchema).length(1) }),
  z.object({ ...productBase, type: z.literal("bundle"), courseIds: z.array(idSchema).min(2) }),
]).refine((product) => new Set(product.courseIds).size === product.courseIds.length, "duplicate_courses");

export const enrollmentSchema = z.object({
  _id: idSchema, userId: idSchema, courseId: idSchema,
  sourceProductId: idSchema.optional(),
  source: z.enum(["free", "purchase", "assignment", "voucher"]).default("purchase"),
  assignedByUserId: idSchema.optional(),
  voucherId: idSchema.optional(),
  completedLessonIds: z.array(idSchema),
  lastLessonId: idSchema.optional(),
  completedAt: z.date().optional(),
  ...timestamps,
}).refine((enrollment) => enrollment.source === "purchase" ? Boolean(enrollment.sourceProductId) : enrollment.sourceProductId === undefined, "invalid_enrollment_source")
  .refine((enrollment) => enrollment.source === "assignment" ? Boolean(enrollment.assignedByUserId) : enrollment.assignedByUserId === undefined, "invalid_assignment_source")
  .refine((enrollment) => enrollment.source === "voucher" ? Boolean(enrollment.voucherId) : enrollment.voucherId === undefined, "invalid_voucher_source");

export const lessonProgressSchema = z.object({
  _id: idSchema, userId: idSchema, courseId: idSchema, lessonId: idSchema,
  videoPositions: z.record(z.string(), z.number().nonnegative()),
  completed: z.boolean().default(false),
  completedContentHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  quiz: storedLearningQuizSchema.optional(),
  quizStates: z.record(z.string(), z.object({
    activeQuestionIds: z.array(idSchema), repeatQuestionIds: z.array(idSchema), passedQuestionIds: z.array(idSchema),
  })),
  version: z.number().int().nonnegative(),
  ...timestamps,
});

export const platformSettingsSchema = z.object({
  _id: z.literal("platform"),
  defaultCommissionBps: z.number().int().min(0).max(10000),
  creatorReferralCommissionBps: z.number().int().min(0).max(10000),
  currency: z.literal("EUR"),
  ...timestamps,
}).refine((settings) => settings.creatorReferralCommissionBps <= settings.defaultCommissionBps, "referral_commission_exceeds_default");

export type Role = z.infer<typeof roleSchema>;
export type User = z.infer<typeof userSchema>;
export type Creator = z.infer<typeof creatorSchema>;
export type Course = z.infer<typeof courseSchema>;
export type Lesson = z.infer<typeof lessonSchema>;
export type Media = z.infer<typeof mediaSchema>;
export type GlossaryTerm = z.infer<typeof glossaryTermSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Product = z.infer<typeof productSchema>;
export type Enrollment = z.infer<typeof enrollmentSchema>;
export type LessonProgress = z.infer<typeof lessonProgressSchema>;
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;
