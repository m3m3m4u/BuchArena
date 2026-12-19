import type { Db } from "mongodb";
import { userSchema, creatorSchema, type User, type Creator } from "../domain/schemas";
import { SW_COLLECTIONS } from "./collection-names";

export async function ensureUser(db: Db, identity: { id: string; name: string; email: string }): Promise<User> {
  const now = new Date();
  const user = userSchema.parse({
    _id: identity.id,
    name: identity.name,
    email: identity.email,
    roles: ["user"],
    locale: "de",
    createdAt: now,
    updatedAt: now,
  });
  const users = db.collection<User>(SW_COLLECTIONS.users);
  await users.updateOne({ _id: user._id }, { $setOnInsert: user }, { upsert: true });
  return userSchema.parse(await users.findOne({ _id: user._id }));
}

/** Grants creator role and creates a creator profile; only for admin approval, never self-service. */
export async function activateCreator(db: Db, user: User) {
  const now = new Date();
  const creator = creatorSchema.parse({
    _id: user._id,
    userId: user._id,
    slug: `creator-${user._id}`,
    name: user.name,
    bio: "",
    socialLinks: {},
    affiliateCode: user._id,
    createdAt: now,
    updatedAt: now,
  });
  const creators = db.collection<Creator>(SW_COLLECTIONS.creators);
  await creators.updateOne({ userId: user._id }, { $setOnInsert: creator }, { upsert: true });
  await db.collection<User>(SW_COLLECTIONS.users).updateOne(
    { _id: user._id },
    { $addToSet: { roles: "creator" }, $set: { updatedAt: now } },
  );
}
