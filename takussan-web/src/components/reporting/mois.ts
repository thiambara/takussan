'use client';

import { useLocale } from 'next-intl';

import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';

const CLE_DE_MOIS = /^(\d{4})-(\d{2})$/;

/**
 * TCK-3047 — **le mois en clair** : `2026-11` → « nov. 2026 » (court) ou « Novembre 2026 » (long), dans la locale
 * active. Jamais la clé brute à l'écran. Une étiquette qui n'est pas un mois (`2026-11-03`, `2026-W45`) passe telle
 * quelle : les rapports de cette page sont mensuels.
 */
export function libelleDeMois(cle: string, locale: string, forme: 'court' | 'long' = 'court'): string {
  const m = CLE_DE_MOIS.exec(cle);
  if (!m) return cle;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  const texte = new Intl.DateTimeFormat(locale, { month: forme === 'court' ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  return forme === 'long' ? texte.charAt(0).toLocaleUpperCase(locale) + texte.slice(1) : texte;
}

/** Le formateur de mois de la locale active. */
export function useLibelleDeMois(): (cle: string, forme?: 'court' | 'long') => string {
  const brute = useLocale();
  const locale = isLocale(brute) ? brute : DEFAULT_LOCALE;
  return (cle, forme = 'court') => libelleDeMois(cle, locale, forme);
}

/** Le mois `YYYY-MM` décalé de `n` mois (négatif : en arrière). */
export function moisDecale(cle: string, n: number): string {
  const m = CLE_DE_MOIS.exec(cle);
  if (!m) return cle;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + n, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Le mois courant à l'heure de Dakar (UTC+0, sans heure d'été) — celui que l'API prend par défaut. */
export function moisCourant(maintenant: Date = new Date()): string {
  return `${maintenant.getUTCFullYear()}-${String(maintenant.getUTCMonth() + 1).padStart(2, '0')}`;
}
