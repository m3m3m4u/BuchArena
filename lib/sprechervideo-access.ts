import type { SprechervideoProjectDoc } from "@/lib/sprechervideo-db";
import { getUsersCollection } from "@/lib/mongodb";
import { getServerAccount, type ServerAccount } from "@/lib/server-auth";

export function isSprechervideoAdmin(account: ServerAccount): boolean {
  return account.role === "ADMIN" || account.role === "SUPERADMIN";
}

export function canManageSprechervideo(
  account: ServerAccount,
  project: Pick<SprechervideoProjectDoc, "ownerUsername">,
): boolean {
  return (
    project.ownerUsername === account.username || isSprechervideoAdmin(account)
  );
}

export async function getSprechervideoSpeaker() {
  const account = await getServerAccount();
  if (!account) return null;
  const users = await getUsersCollection();
  const user = await users.findOne(
    { username: account.username },
    {
      projection: {
        "speakerProfile.name.value": 1,
        "speakerProfile.deaktiviert": 1,
        "profile.name.value": 1,
        displayName: 1,
      },
    },
  );
  if (user?.speakerProfile?.deaktiviert === true && !isSprechervideoAdmin(account)) {
    return null;
  }
  const speakerName = user?.speakerProfile?.name?.value?.trim();
  if (!speakerName && !isSprechervideoAdmin(account)) return null;
  return {
    ...account,
    speakerName: (
      speakerName ||
      user?.displayName ||
      user?.profile?.name?.value?.trim() ||
      account.username
    ).slice(0, 120),
  };
}
