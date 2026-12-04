'use client';

import { useQuery } from '@tanstack/react-query';

import { useAutorisation } from '@/components/admin/super/briques';
import { FAMILLES_DE_CONSOLE, type OngletDeConsole } from '@/lib/navigation/inventaire-console';
import { queueCountQueryOptions } from '@/lib/queries/super-admin-queues';

/** L'onglet de l'inventaire servi à `href`, `null` s'il n'y en a pas. */
function ongletDeLInventaire(href: string): OngletDeConsole | null {
  for (const famille of FAMILLES_DE_CONSOLE) {
    for (const entree of famille.entrees) {
      const onglet = entree.onglets?.find((o) => o.href === href);
      if (onglet) return onglet;
    }
  }
  return null;
}

/**
 * TCK-3059 — **le compte d'un onglet**, d'après la clé de compteur que l'inventaire lui déclare (`compteur`), et lu
 * SEULEMENT si le niveau porte le geste de l'onglet : sans le geste, aucune requête ne part (le `support` ne lit jamais
 * le compte des conversations signalées). `undefined` tant qu'il n'est pas lu, ou quand l'onglet est fermé.
 */
export function useCompteDeLOnglet(href: string): number | undefined {
  const peut = useAutorisation();
  const onglet = ongletDeLInventaire(href);
  const compteur = onglet?.compteur ?? null;
  const ouvert = onglet !== null && compteur !== null && peut(onglet.geste);
  const lecture = useQuery({
    ...queueCountQueryOptions(compteur ?? 'conversation-reports-open'),
    enabled: ouvert,
  });
  return ouvert ? lecture.data : undefined;
}
