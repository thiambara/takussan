import { useTranslations } from 'next-intl';

import type { RefusOAuth } from '@/lib/refus-oauth';

/**
 * P296.02 (TCK-3508) — la cause d'un refus au retour de Google ou de Facebook, dans les textes que l'entrée par numéro
 * et l'écran de maintenance donnent déjà à la même cause. Lu par la connexion et par la feuille de `/publish`.
 */
export function useTexteDuRefusOAuth(): (refus: RefusOAuth) => string {
  const tEntree = useTranslations('auth.phoneLogin');
  const tMaintenance = useTranslations('errors.maintenance');
  return (refus) => {
    if (refus === 'oauth_maintenance') return tMaintenance('defaultMessage');
    return refus === 'oauth_blocked' ? tEntree('blocked') : tEntree('tooMany');
  };
}
