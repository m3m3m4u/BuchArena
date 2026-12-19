function rank(seed: string, value: string): number {
  let hash = 2166136261;
  for (const char of `${seed}:${value}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** Seeded shuffling within subjects, then one course per subject in each round. */
export function mixedCatalogOrder<T extends { category?: string }>(courses: readonly T[], seed: string, identity: (course: T) => string): T[] {
  const subjects = new Map<string, T[]>();
  for (const course of courses) {
    const category = course.category ?? "";
    const group = subjects.get(category) ?? [];
    group.push(course); subjects.set(category, group);
  }
  const compare = (a: string, b: string) => rank(seed, a) - rank(seed, b) || (a < b ? -1 : a > b ? 1 : 0);
  let groups = [...subjects].sort(([a], [b]) => compare(`subject:${a}`, `subject:${b}`)).map(([, items]) => items.sort((a, b) => compare(`course:${identity(a)}`, `course:${identity(b)}`)));
  const ordered: T[] = [];
  for (let index = 0; groups.length; index++) {
    for (const group of groups) ordered.push(group[index]);
    groups = groups.filter(group => group.length > index + 1);
  }
  return ordered;
}
