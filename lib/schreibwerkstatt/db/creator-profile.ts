import type { Db } from "mongodb";
import { creatorProfileInputSchema, type CreatorProfile } from "../domain/creator-profile";
import { creatorSchema, type Creator, type Media } from "../domain/schemas";
import { hasPermission, type Actor } from "../domain/access";
import { DraftError } from "./drafts";

function dto(creator: Creator): CreatorProfile {
  return { name: creator.name, bio: creator.bio, socialLinks: creator.socialLinks, slug: creator.slug, updatedAt: creator.updatedAt.toISOString(), ...(creator.logoMediaId ? { logoMediaId: creator.logoMediaId } : {}) };
}
function authorize(actor: Actor) { if (!hasPermission(actor, "creator:edit", actor.userId)) throw new DraftError(403); }
export async function readCreatorProfile(db: Db, actor: Actor): Promise<CreatorProfile> {
  authorize(actor);
  const creator = await db.collection<Creator>("sw_creators").findOne({ userId: actor.userId });
  if (!creator) throw new DraftError(404);
  return dto(creatorSchema.parse(creator));
}
export async function updateCreatorProfile(db: Db, actor: Actor, input: unknown, expectedUpdatedAt: string): Promise<CreatorProfile> {
  authorize(actor);
  const changes = creatorProfileInputSchema.parse(input);
  const owner = await db.collection<Creator>("sw_creators").findOne({ userId: actor.userId });
  if (!owner) throw new DraftError(404);
  if (changes.logoMediaId && !await db.collection<Media>("sw_media").findOne({ _id: changes.logoMediaId, creatorId: owner._id, kind: "image" })) throw new DraftError(403);
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1));
  const creator = await db.collection<Creator>("sw_creators").findOneAndUpdate({ userId: actor.userId, updatedAt: new Date(expectedUpdatedAt) }, { $set: { ...changes, updatedAt }, ...(!changes.logoMediaId ? { $unset: { logoMediaId: "" as const } } : {}) }, { returnDocument: "after" });
  if (!creator) {
    const exists = await db.collection<Creator>("sw_creators").findOne({ userId: actor.userId }, { projection: { _id: 1 } });
    throw new DraftError(exists ? 409 : 404);
  }
  return dto(creatorSchema.parse(creator));
}
