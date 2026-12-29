import type { Metadata } from "next";
import type { UserDocument } from "@/lib/mongodb";
import { getActiveProfile, getPublicProfileUser, publicProfilePath, type ProfileRole } from "@/lib/public-profile";

const ROLE_CONFIG: Record<
  ProfileRole,
  {
    roleLabel: string;
    jobTitle: string;
    schemaType: "Person" | "Organization";
  }
> = {
  autor: {
    roleLabel: "Autor/in",
    jobTitle: "Autor / Autorin",
    schemaType: "Person",
  },
  sprecher: {
    roleLabel: "Hörbuch-Sprecher/in",
    jobTitle: "Hörbuch-Sprecher / Sprecherin",
    schemaType: "Person",
  },
  blogger: {
    roleLabel: "Buchblogger/in",
    jobTitle: "Buchblogger / Rezensent",
    schemaType: "Person",
  },
  lektoren: {
    roleLabel: "Lektor/in",
    jobTitle: "Lektor / Korrektor",
    schemaType: "Person",
  },
  testleser: {
    roleLabel: "Testleser/in",
    jobTitle: "Testleser / Beta-Leser",
    schemaType: "Person",
  },
  verlage: {
    roleLabel: "Verlag",
    jobTitle: "Buchverlag",
    schemaType: "Organization",
  },
};

function getField(field: unknown): string {
  if (!field || typeof field !== "object") return "";
  return "visibility" in field && field.visibility === "public" && "value" in field && typeof field.value === "string"
    ? field.value.trim() : "";
}

function toSocialUrl(platform: string, raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}/i.test(v)) return `https://${v}`;
  const handle = v.replace(/^@/, "");

  switch (platform) {
    case "Instagram":
      return `https://www.instagram.com/${encodeURIComponent(handle)}`;
    case "Facebook":
      return `https://www.facebook.com/${encodeURIComponent(handle)}`;
    case "TikTok":
      return `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
    case "YouTube":
      return `https://www.youtube.com/@${encodeURIComponent(handle)}`;
    case "LinkedIn":
      return `https://www.linkedin.com/in/${encodeURIComponent(handle)}`;
    case "Pinterest":
      return `https://www.pinterest.com/${encodeURIComponent(handle)}`;
    case "Reddit":
      return `https://www.reddit.com/user/${encodeURIComponent(handle)}`;
    default:
      return "";
  }
}

interface ExtractedProfile {
  name: string;
  bio: string;
  imageUrl: string;
  city: string;
  country: string;
  socialUrls: string[];
}

function extractProfileData(user: UserDocument, role: ProfileRole): ExtractedProfile | null {
  const rawProfile: Record<string, unknown> | null = getActiveProfile(user, role);
  if (!rawProfile) return null;

  const name =
    getField(rawProfile.name) ||
    user.displayName ||
    user.profileSlug ||
    user.username;

  const bio =
    getField(rawProfile.ueberMich) ||
    getField(rawProfile.beschreibung) ||
    (typeof rawProfile.beschreibung === "string" ? rawProfile.beschreibung : "") ||
    (typeof rawProfile.zuMir === "string" ? rawProfile.zuMir : "") ||
    getField(rawProfile.motto) ||
    (typeof rawProfile.motto === "string" ? rawProfile.motto : "");

  const imageUrl = user.isUnclaimed ? "" : getField(rawProfile.profileImage);

  const city = getField(rawProfile.city) || getField(rawProfile.ort);
  const country = getField(rawProfile.country);

  const socialUrls: string[] = [];
  const socialKeys: Array<[string, unknown]> = [
    ["Instagram", rawProfile.socialInstagram],
    ["Facebook", rawProfile.socialFacebook],
    ["TikTok", rawProfile.socialTiktok],
    ["YouTube", rawProfile.socialYoutube],
    ["LinkedIn", rawProfile.socialLinkedin],
    ["Pinterest", rawProfile.socialPinterest],
    ["Reddit", rawProfile.socialReddit],
  ];

  for (const [platform, field] of socialKeys) {
    const val = getField(field);
    if (val) {
      const url = toSocialUrl(platform, val);
      if (url) socialUrls.push(url);
    }
  }

  const websiteVal = getField(rawProfile.socialWebsite) || getField(rawProfile.webseite);
  if (websiteVal && /^https?:\/\//i.test(websiteVal)) {
    socialUrls.push(websiteVal);
  }

  return {
    name,
    bio,
    imageUrl,
    city,
    country,
    socialUrls,
  };
}

export async function buildProfileMetadata(
  identifier: string,
  role: ProfileRole,
): Promise<Metadata> {
  const config = ROLE_CONFIG[role];
  try {
    const user = await getPublicProfileUser(identifier);
    if (!user) {
      return { title: `${config.roleLabel} nicht gefunden` };
    }

    const data = extractProfileData(user, role);
    if (!data) {
      return { title: `${config.roleLabel} nicht gefunden` };
    }

    const title = `${data.name} – ${config.roleLabel}`;
    const cleanBio = data.bio.replace(/\s+/g, " ").trim();
    const description = cleanBio
      ? cleanBio.length > 160
        ? cleanBio.slice(0, 157) + "…"
        : cleanBio
      : `Profil von ${data.name} (${config.roleLabel}) auf BuchArena entdecken. Bücher, Infos und Kontakt.`;

    const canonicalUrl = `https://bucharena.org${publicProfilePath(role, user)}`;

    return {
      title,
      description,
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        title: `${data.name} | ${config.roleLabel} auf BuchArena`,
        description,
        url: canonicalUrl,
        type: "profile",
        images: data.imageUrl
          ? [{ url: data.imageUrl, alt: `Profilbild von ${data.name}` }]
          : [{ url: "/logo.png", width: 512, height: 512, alt: "BuchArena Logo" }],
      },
      twitter: {
        card: "summary",
        title,
        description,
        images: data.imageUrl ? [data.imageUrl] : ["/logo.png"],
      },
    };
  } catch {
    return { title: config.roleLabel };
  }
}

export async function buildProfileJsonLd(
  identifier: string,
  role: ProfileRole,
): Promise<Record<string, unknown> | null> {
  const config = ROLE_CONFIG[role];
  try {
    const user = await getPublicProfileUser(identifier);
    if (!user) return null;

    const data = extractProfileData(user, role);
    if (!data) return null;

    const url = `https://bucharena.org${publicProfilePath(role, user)}`;

    if (config.schemaType === "Organization") {
      return {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: data.name,
        description: data.bio || undefined,
        image: data.imageUrl || undefined,
        url,
        ...(data.socialUrls.length > 0 ? { sameAs: data.socialUrls } : {}),
        ...(data.city
          ? {
              address: {
                "@type": "PostalAddress",
                addressLocality: data.city,
                addressCountry: data.country || "DE",
              },
            }
          : {}),
      };
    }

    return {
      "@context": "https://schema.org",
      "@type": "Person",
      name: data.name,
      jobTitle: config.jobTitle,
      description: data.bio || undefined,
      image: data.imageUrl || undefined,
      url,
      ...(data.socialUrls.length > 0 ? { sameAs: data.socialUrls } : {}),
      ...(data.city
        ? {
            homeLocation: {
              "@type": "Place",
              name: data.city,
              address: {
                "@type": "PostalAddress",
                addressLocality: data.city,
                addressCountry: data.country || "DE",
              },
            },
          }
        : {}),
    };
  } catch {
    return null;
  }
}
