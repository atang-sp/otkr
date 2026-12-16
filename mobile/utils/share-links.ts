export const SHARE_BASE_URL = 'https://otkr.app';

export function postShareUrl(postId: string): string {
  return `${SHARE_BASE_URL}/post/${encodeURIComponent(postId)}`;
}

export function profileShareUrl(username: string): string {
  return `${SHARE_BASE_URL}/profile/${encodeURIComponent(username)}`;
}

export function inviteShareUrl(code: string): string {
  return `${SHARE_BASE_URL}/register?invite=${encodeURIComponent(code.trim().toUpperCase())}`;
}
