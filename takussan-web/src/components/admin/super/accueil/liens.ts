'use client';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { routeDeConsole, type Autorisation } from '@/lib/navigation/inventaire-console';

/**
 * TCK-3038 (ADR-0142 § 6) — **rien ne mène à un refus** : un lien de l'accueil n'existe que si sa page est dans
 * l'inventaire de la console (TCK-3035) ET que l'opérateur porte son geste. Sinon `null`, et l'appelant ne rend pas
 * de lien (ou se replie, comme « Ce mois » sur Rapports).
 */
export function lienPermis(href: string, peut: Autorisation): string | null {
  const page = routeDeConsole(href.split('?')[0] ?? href);
  return page && peut(page.geste) ? href : null;
}

export function useLienPermis(href: string): string | null {
  return lienPermis(href, useAutorisation());
}
