import type { BuchvideoProjectDoc } from "@/lib/buchvideo-db";
import { getUsersCollection } from "@/lib/mongodb";
import { getServerAccount, type ServerAccount } from "@/lib/server-auth";

export function isBuchvideoAdmin(account: ServerAccount) {
  return account.role === "ADMIN" || account.role === "SUPERADMIN";
}

export function canManageBuchvideo(account: ServerAccount, project: BuchvideoProjectDoc) {
  return project.ownerUsername === account.username || isBuchvideoAdmin(account);
}

export async function getBuchvideoSpeaker() {
  const account = await getServerAccount();
  if (!account) return null;
  const users = await getUsersCollection();
  const user = await users.findOne({ username: account.username }, {
    projection: { "speakerProfile.name.value": 1, "speakerProfile.deaktiviert": 1, "profile.name.value": 1, displayName: 1 },
  });
  if (user?.speakerProfile?.deaktiviert === true && !isBuchvideoAdmin(account)) return null;
  const speakerName = user?.speakerProfile?.name?.value?.trim();
  if (!speakerName && !isBuchvideoAdmin(account)) return null;
  return { ...account, speakerName: (speakerName || user?.displayName || user?.profile?.name?.value?.trim() || account.username).slice(0, 120) };
}
