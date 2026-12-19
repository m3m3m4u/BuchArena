import { z } from "zod";
import { listQuerySchema } from "./list-query";
import { supportedLocales } from "../i18n/config";

export const draftStatusSchema = z.enum(["all", "working", "published", "archived"]);
export type DraftStatus = z.infer<typeof draftStatusSchema>;
export const draftListQuerySchema = listQuerySchema.extend({
  status: draftStatusSchema.default("all"),
  language: z.enum(supportedLocales).optional(),
});
