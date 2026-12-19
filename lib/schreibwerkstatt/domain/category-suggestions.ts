/** Existing spellings win; typed new subjects are still allowed. */
export function categorySuggestions(values: readonly string[], locale = "de") {
  const unique = new Map<string, string>();
  for (const value of values) {
    const name = value.trim().replace(/\s+/g, " ");
    if (!name || name.length > 100) continue;
    const key = name.toLocaleLowerCase(locale);
    if (!unique.has(key)) unique.set(key, name);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, locale));
}
export function canonicalCategory(value: string, suggestions: readonly string[], locale = "de") {
  const name = value.trim().replace(/\s+/g, " ");
  return suggestions.find(candidate => candidate.toLocaleLowerCase(locale) === name.toLocaleLowerCase(locale)) ?? name;
}
