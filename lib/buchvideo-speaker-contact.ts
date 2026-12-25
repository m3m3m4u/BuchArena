import { getUsersCollection } from "@/lib/mongodb";
import type { BuchvideoProjectDTO, BuchvideoSpeakerContact } from "@/lib/buchvideo-types";

function publicValue(field?: { value?: string; visibility?: string }) {
  return field?.visibility === "public" ? field.value?.trim() || undefined : undefined;
}

export async function loadBuchvideoSpeakerContacts(usernames: readonly (string | undefined)[]) {
  const unique = [...new Set(usernames.filter((username): username is string => Boolean(username?.trim())))];
  const contacts = new Map<string, BuchvideoSpeakerContact>();
  if (!unique.length) return contacts;

  const users = await getUsersCollection();
  const docs = await users.find(
    { username: { $in: unique } },
    { projection: {
      username: 1,
      "speakerProfile.socialInstagram": 1,
      "speakerProfile.webseite": 1,
      "speakerProfile.socialWebsite": 1,
    } },
  ).toArray();

  for (const user of docs) {
    const speaker = user.speakerProfile;
    const contact: BuchvideoSpeakerContact = {
      instagram: publicValue(speaker?.socialInstagram),
      website: publicValue(speaker?.webseite) || publicValue(speaker?.socialWebsite),
    };
    if (contact.instagram || contact.website) contacts.set(user.username, contact);
  }
  return contacts;
}

export async function addBuchvideoSpeakerContact(project: BuchvideoProjectDTO) {
  if (!project.speakerUsername) return project;
  const contacts = await loadBuchvideoSpeakerContacts([project.speakerUsername]);
  const speakerContact = contacts.get(project.speakerUsername);
  return speakerContact ? { ...project, speakerContact } : project;
}
