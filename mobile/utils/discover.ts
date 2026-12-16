import { formatDistanceLabel } from '@otkr/api';

type TranslateFn = (key: string, values?: Record<string, string | number>) => string;

/** Localize the privacy-safe distance band shared by card and grid views. */
export function localizeDistanceLabel(t: TranslateFn, distanceKm: number | null): string | null {
  const label = formatDistanceLabel(distanceKm);
  if (!label) return null;
  if (label === 'sameCity') return t('Discover.sameCity');
  if (label === '< 1 km') return t('Discover.distanceLt1');
  if (label === '1-5 km') return t('Discover.distance1to5');
  return t('Discover.distance5to20');
}
