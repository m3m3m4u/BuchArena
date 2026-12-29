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
      "speakerProfile.name": 1,
      "speakerProfile.motto": 1,
      "speakerProfile.socialInstagram": 1,
      "speakerProfile.webseite": 1,
      "speakerProfile.socialWebsite": 1,
      "speakerProfile.videoDescription": 1,
    } },
  ).toArray();

  for (const user of docs) {
    const speaker = user.speakerProfile;
    const videoDescription = speaker?.videoDescription;
    const contact: BuchvideoSpeakerContact = videoDescription
      ? {
          instagram: videoDescription.instagram.trim() || undefined,
          website: videoDescription.website.trim() || undefined,
          speakerName: videoDescription.speakerName.trim() || undefined,
          motto: videoDescription.motto.trim() || undefined,
        }
      : {
          instagram: publicValue(speaker?.socialInstagram),
          website: publicValue(speaker?.webseite) || publicValue(speaker?.socialWebsite),
          speakerName: publicValue(speaker?.name),
          motto: publicValue(speaker?.motto),
        };
    if (contact.instagram || contact.website || contact.speakerName || contact.motto) contacts.set(user.username, contact);
  }
  return contacts;
}

export async function addBuchvideoSpeakerContact(project: BuchvideoProjectDTO) {
  if (!project.speakerUsername) return project;
  const contacts = await loadBuchvideoSpeakerContacts([project.speakerUsername]);
  const speakerContact = contacts.get(project.speakerUsername);
  return speakerContact ? { ...project, speakerContact } : project;
}
