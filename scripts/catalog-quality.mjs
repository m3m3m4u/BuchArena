export function catalogKey(text = "") {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/ß/g, "ss").replace(/[^\p{L}\p{N}]/gu, "");
}

export function isCatalogPlaceholder(text) {
  return typeof text !== "string" || !text.trim()
    || /^\s*(?:(?:(?:importierter|automatischer)\s+)?katalogeintrag\b|schlagwörter\s*:|keine (?:beschreibung|inhaltsangabe)\b|(?:beschreibung|inhaltsangabe) folgt\b)/im.test(text);
}

export function matchingAuthors(users, name) {
  const key = catalogKey(name);
  return users.filter(user => !user.mergedInto && [
    user.displayName, user.profile?.name?.value, user.name,
    // Older catalog records sometimes have neither modern display field.
    user.isUnclaimed && !user.name && !user.displayName && !user.profile?.name?.value && user.username?.replace(/^autor-/, ""),
  ].some(value => typeof value === "string" && catalogKey(value) === key));
}

export function selectAuthor(users, name, username) {
  const matches = matchingAuthors(users, name);
  const candidates = username ? matches.filter(user => user.username === username) : matches;
  if (!candidates.length && !username) return null;
  if (candidates.length !== 1 || (!username && !candidates[0].isUnclaimed)) {
    throw Error(`Autorenzuordnung prüfen: ${name} (${matches.map(u => u.username).join(", ")}). authorUsernames explizit angeben.`);
  }
  const user = candidates[0];
  if (user.status === "deactivated" || user.profile?.deaktiviert) throw Error(`Autorenprofil deaktiviert: ${name}`);
  return user;
}
