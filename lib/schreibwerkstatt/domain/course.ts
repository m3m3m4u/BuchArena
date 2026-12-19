import { randomUUID } from "node:crypto";
import { courseInputSchema, courseSchema, idSchema, userSchema } from "./schemas";

export function createCourseDraft(input: unknown, creatorId: string) {
  const data = courseInputSchema.parse(input);
  const now = new Date();
  // Identity, translation group and publication status cannot be supplied by a form.
  return courseSchema.parse({ ...data, _id: randomUUID(), creatorId: idSchema.parse(creatorId), courseGroupId: randomUUID(), status: "draft", createdAt: now, updatedAt: now });
}

export function createLearner(input: { email: string; name: string }) {
  const now = new Date();
  // Public registration must never accept roles, even if the caller supplies extra keys.
  return userSchema.parse({ _id: randomUUID(), email: input.email, name: input.name, roles: ["user"], locale: "de", createdAt: now, updatedAt: now });
}
