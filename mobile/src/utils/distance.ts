import { getActiveLocale } from '../i18n';

/** "850 m", "2,4 km", "35 km" (decimal comma in Portuguese). */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  const text = km < 10 ? km.toFixed(1) : String(Math.round(km));
  return `${getActiveLocale() === 'pt' ? text.replace('.', ',') : text} km`;
}
