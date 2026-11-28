/** Format a timestamp as a human-readable relative time string. */
export function formatRelativeTime(
  dateString: string,
  t?: (key: string, values?: Record<string, string | number>) => string
): string {
  const now = Date.now();
  const then = new Date(dateString).getTime();
  const seconds = Math.floor((now - then) / 1000);

  if (seconds < 60) return t ? t('Time.justNow') : 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t ? t('Time.minutesAgo', { count: minutes }) : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t ? t('Time.hoursAgo', { count: hours }) : `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return t ? t('Time.daysAgo', { count: days }) : `${days}d`;
  return new Date(dateString).toLocaleDateString();
}
