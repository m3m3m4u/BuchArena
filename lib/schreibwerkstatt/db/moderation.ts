import type { Db, Document } from "mongodb";

export const activeCourseFilter = { disabledAt: { $exists: false }, deletedAt: { $exists: false } };
export async function creatorIsActive(db: Db, creatorId: string) {
  const creator = await db.collection<{ _id: string; userId: string }>("sw_creators").findOne({ _id: creatorId }, { projection: { userId: 1 } });
  if (!creator) return false;
  return !await db.collection<{ _id: string; disabledAt?: Date }>("sw_users").findOne({ _id: creator.userId, disabledAt: { $exists: true } }, { projection: { _id: 1 } });
}
/** Database-level filtering keeps pagination and totals consistent with moderation. */
export function activeCreatorStages(creatorField = "publication.creatorId"): Document[] {
  return [
    { $lookup: { from: "sw_creators", localField: creatorField, foreignField: "_id", as: "_moderationCreator" } },
    { $lookup: { from: "sw_users", localField: "_moderationCreator.userId", foreignField: "_id", as: "_moderationOwner" } },
    { $match: { "_moderationOwner.disabledAt": { $exists: false } } },
    { $unset: ["_moderationCreator", "_moderationOwner"] },
  ];
}
