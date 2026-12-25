'use client';

import { useCallback } from 'react';
import { useLocale } from 'next-intl';

import { useAuth } from '@/context/AuthContext';
import type { Locale } from '@/i18n/config';
import { hrefLocalise } from '@/i18n/navigation';
import { chargerLaPage } from '@/lib/charger-la-page';

/**
 * « Se déconnecter » — le SEUL geste des menus du compte.
 *
 * - Par le contexte (TCK-509) : le cookie ET le jeton du client tombent ensemble, et l'on ne part qu'APRÈS la révocation.
 * - Vers l'accueil localisé (TCK-633, AC3), jamais vers `/auth/login` : c'est la session EXPIRÉE qui y va.
 * - Par un chargement complet (TCK-3690, P319.03) : une navigation de Next gardait en mémoire les pages rendues sous le
 *   compte, et « Précédent » les réaffichait, nom, e-mail et numéro compris, sans repasser par le proxy.
 */
export function useSeDeconnecter(): () => Promise<void> {
  const { logout } = useAuth();
  const locale = useLocale() as Locale;
  return useCallback(async () => {
    await logout();
    chargerLaPage(hrefLocalise('/', locale));
  }, [logout, locale]);
}
