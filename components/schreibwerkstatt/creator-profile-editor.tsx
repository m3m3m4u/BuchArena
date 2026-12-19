"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { creatorProfileSchema, creatorProfileInputSchema, socialKeys, type CreatorProfile } from "@/lib/schreibwerkstatt/domain/creator-profile";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { MediaPickerDialog } from "./media-library";
import { MediaImage } from "./media-image";
import { AutoTextarea } from "./auto-textarea";
import { Icon } from "./icon";
import { useConfirm } from "./confirmation-overlay";

async function readProfile(): Promise<CreatorProfile> {
  const response = await fetch("/api/schreibwerkstatt/account/creator/profile", { cache: "no-store" });
  if (!response.ok) throw new Error("PROFILE_UNAVAILABLE");
  return creatorProfileSchema.parse((await response.json()).profile);
}
export function CreatorProfileEditor({ labels, hasPublicCourses, mediaLabels }: { labels: Dictionary["account"]["profile"]; hasPublicCourses: boolean; mediaLabels: Dictionary["media"] }) {
  const confirm = useConfirm();
  const [profile, setProfile] = useState<CreatorProfile | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void readProfile().then((profile) => { if (active) setProfile(profile); }).catch(() => { if (active) setError(labels.unavailable); });
    return () => { active = false; };
  }, [labels.unavailable]);
  async function reload() {
    if (pending || (profile && !await confirm(labels.confirmReload, { title: "Profil neu laden?", confirmLabel: "Neu laden" }))) return;
    setPending(true); setError(""); setMessage("");
    try { setProfile(await readProfile()); } catch { setError(labels.unavailable); }
    finally { setPending(false); }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || pending) return;
    const value = creatorProfileInputSchema.safeParse({ name: profile.name, bio: profile.bio, ...(profile.logoMediaId ? { logoMediaId: profile.logoMediaId } : {}), socialLinks: Object.fromEntries(Object.entries(profile.socialLinks).map(([key, value]) => [key, value?.trim()]).filter(([, value]) => value)) });
    if (!value.success) { setError(labels.invalid); return; }
    setPending(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/schreibwerkstatt/account/creator/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile: value.data, updatedAt: profile.updatedAt }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || labels.unavailable);
      setProfile(creatorProfileSchema.parse(result.profile)); setMessage(labels.saved);
    } catch (error) { setError(error instanceof Error ? error.message : labels.unavailable); }
    finally { setPending(false); }
  }
  return <section className="creator-profile-editor"><h2>{labels.title}</h2>
    <p className="muted">{labels.note}</p>
    {!profile ? !error && <p role="status">{labels.loading}</p> : <form onSubmit={(event) => void save(event)}>
      <fieldset disabled={pending}>
        <div className="profile-basics"><div className="profile-text-fields">
        <label className="field-label">{labels.name}<input value={profile.name} required maxLength={120} onChange={(event) => { setMessage(""); setProfile({ ...profile, name: event.target.value }); }} /></label>
        <label className="field-label">{labels.bio}<AutoTextarea value={profile.bio} maxLength={4000} onChange={(event) => { setMessage(""); setProfile({ ...profile, bio: event.target.value }); }} /></label>
        </div><section className="profile-logo"><h3>{mediaLabels.logo}</h3><div className="profile-logo-controls">
          {profile.logoMediaId ? <MediaImage src={`/api/schreibwerkstatt/media/${profile.logoMediaId}`} width={64} height={64} sizes="64px" alt={profile.name} /> : <span className="profile-logo-placeholder" aria-hidden="true"><Icon name="user" /></span>}
          <div><MediaPickerDialog labels={mediaLabels} kind="image" onSelect={(item) => { setMessage(""); setProfile({ ...profile, logoMediaId: item.id }); }} />{profile.logoMediaId && <button className="text-button" type="button" onClick={() => { setMessage(""); setProfile({ ...profile, logoMediaId: undefined }); }}>{mediaLabels.remove}</button>}</div>
        </div></section></div>
        <section className="profile-links"><h3>{labels.linksTitle}</h3><p className="muted">{labels.linksHint}</p><div className="profile-links-grid">{socialKeys.map((key) => <label className="field-label" key={key}>{labels.links[key]}<input type="url" inputMode="url" maxLength={2048} value={profile.socialLinks[key] ?? ""} onChange={(event) => { setMessage(""); setProfile({ ...profile, socialLinks: { ...profile.socialLinks, [key]: event.target.value } }); }} /></label>)}</div></section>
        <div className="profile-form-actions">
        <button type="submit" className="button button-primary">{labels.save}</button>
        {hasPublicCourses && <Link className="underlined-link" prefetch={false} href={`/schreibwerkstatt/creator/${profile.slug}`}>{labels.open}</Link>}
        <button type="button" className="text-button" onClick={() => void reload()}>{labels.reload}</button>
        </div>
      </fieldset>
    </form>}
    {message && <p role="status">{message}</p>}{error && <p role="alert" className="form-error">{error}</p>}
    {!profile && <button type="button" className="text-button" disabled={pending} onClick={() => void reload()}>{labels.reload}</button>}
  </section>;
}
