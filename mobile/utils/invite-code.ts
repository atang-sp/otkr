export const MAX_INVITE_CODE_LENGTH = 12;

export function normalizeInviteCode(value: unknown): string {
  if (typeof value !== 'string') return '';
  let text = value.trim();
  const fromLink = text.match(/[?&]invite=([^&#\s]+)/i);
  if (fromLink) {
    try {
      text = decodeURIComponent(fromLink[1]);
    } catch {
      text = fromLink[1];
    }
  }
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_INVITE_CODE_LENGTH);
}

export function parseInviteParam(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value;
  return normalizeInviteCode(first);
}
