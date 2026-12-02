/** Format a date string using the active UI locale when supported. */
export function formatDate(dateString: string, locale?: string): string {
  const date = new Date(dateString);
  if (!locale) return date.toLocaleDateString();
  try {
    return date.toLocaleDateString(locale);
  } catch {
    return date.toLocaleDateString();
  }
}

/** Format a short HH:MM timestamp using the active UI locale when supported. */
export function formatTime(dateString: string, locale?: string): string {
  const date = new Date(dateString);
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  if (!locale) return date.toLocaleTimeString([], options);
  try {
    return date.toLocaleTimeString(locale, options);
  } catch {
    return date.toLocaleTimeString([], options);
  }
}

/** Format a timestamp as a human-readable relative time string. */
export function formatRelativeTime(
  dateString: string,
  t?: (key: string, values?: Record<string, string | number>) => string,
  locale?: string,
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
  return formatDate(dateString, locale);
}
