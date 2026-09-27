export const SENSITIVE_TAGS = ["blood", "hardcore", "gore", "violence", "nsfw"];

export function getSensitiveTag(tags: string[] | null, mutedTags?: string[]): string | null {
  if (!tags) return null;
  const lowerTags = tags.map(t => t.toLowerCase());
  const allSensitive = [...SENSITIVE_TAGS, ...(mutedTags || [])];
  return allSensitive.find((t) => lowerTags.includes(t.toLowerCase())) || null;
}
