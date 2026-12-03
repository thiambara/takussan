'use client';

import { useTranslations } from 'next-intl';

import type { AnnouncementSegment } from '@/types/super-admin';

import { CRITERES, ROLES } from './formulaire';

/**
 * TCK-3055 — le public d'une annonce en mots, depuis son SEGMENT (le même qui part à l'API) : la table le résume
 * (« Locataires · 2 agences · 50 % »), la confirmation le répète en entier (« Locataires (bail actif) · toutes les
 * agences · 100 % »). Une part de `0` se dit « 0 % » : ce n'est pas « tout le monde ».
 */

const CONNUS: ReadonlySet<string> = new Set<string>([...CRITERES, ...ROLES]);

function libelles(segment: AnnouncementSegment, t: ReturnType<typeof useTranslations>, precis: boolean): string[] {
  const criteres = (segment.audiences ?? []).map((a) => (precis ? t(`publicsPrecis.${a}`) : t(`publics.${a}`)));
  // Un slug enregistré que l'écran ne connaît pas reste visible, tel quel.
  const roles = (segment.roles ?? []).map((r) => (CONNUS.has(r) ? t(`publics.${r}`) : r));
  return [...criteres, ...roles];
}

/** « Locataires, Propriétaires · 2 agences · 50 % » — la colonne « Public » de la table. */
export function useResumeDuPublic() {
  const t = useTranslations('superAdmin.announcements');
  return (segment: AnnouncementSegment | null | undefined): string => {
    const s = segment ?? {};
    const parts = [libelles(s, t, false).join(', ') || t('publics.tous')];
    if (s.agency_ids?.length) parts.push(t('agences', { count: s.agency_ids.length }));
    if (s.rollout_percentage !== undefined && s.rollout_percentage !== null && s.rollout_percentage !== 100) {
      parts.push(t('part', { part: s.rollout_percentage }));
    }
    return parts.join(' · ');
  };
}

/** « Locataires (bail actif) · toutes les agences · 100 % » — la phrase de la confirmation. */
export function usePhraseDuPublic() {
  const t = useTranslations('superAdmin.announcements');
  return (segment: AnnouncementSegment): string => {
    const qui = libelles(segment, t, true).join(', ') || t('confirmation.publicTous');
    const n = segment.agency_ids?.length ?? 0;
    const ou = n > 0 ? t('agences', { count: n }) : t('toutesLesAgences');
    const part = t('part', { part: segment.rollout_percentage ?? 100 });
    return [qui, ou, part].join(' · ');
  };
}
