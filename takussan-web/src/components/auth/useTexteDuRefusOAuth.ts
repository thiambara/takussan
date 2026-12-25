import { useTranslations } from 'next-intl';

import type { RefusOAuth } from '@/lib/refus-oauth';

/**
 * P296.02 (TCK-3508) — la cause d'un refus au retour de Google ou de Facebook, dans les textes que l'entrée par numéro
 * et l'écran de maintenance donnent déjà à la même cause ; un texte propre pour ce que seul un fournisseur peut dire. Lu par la connexion et par la feuille de `/publish`.
 */
export function useTexteDuRefusOAuth(): (refus: RefusOAuth) => string {
  const tEntree = useTranslations('auth.phoneLogin');
  const tMaintenance = useTranslations('errors.maintenance');
  const tRefus = useTranslations('auth.oauthRefus');
  return (refus) => {
    switch (refus) {
      case 'oauth_maintenance':
        return tMaintenance('defaultMessage');
      case 'oauth_blocked':
        return tEntree('blocked');
      case 'oauth_throttled':
        return tEntree('tooMany');
      case 'oauth_expired':
        return tRefus('expire');
      case 'oauth_unavailable':
        return tRefus('indisponible');
      case 'oauth_email_taken':
        return tRefus('adressePrise');
    }
  };
}
