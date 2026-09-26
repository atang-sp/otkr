export const SENSITIVE_TAGS = ["blood", "hardcore", "gore", "violence"];

export function hasSensitiveTags(tags: string[] | null): boolean {
  if (!tags) return false;
  const lowerTags = tags.map(t => t.toLowerCase());
  return SENSITIVE_TAGS.some((t) => lowerTags.includes(t));
}
