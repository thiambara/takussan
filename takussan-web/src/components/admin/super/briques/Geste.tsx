'use client';

import type { ReactNode } from 'react';

import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { autorisationDepuis, type Autorisation, type GesteDeConsole } from '@/lib/navigation/inventaire-console';

/**
 * TCK-3037 (ADR-0142 § 2) — **le geste avant le lien**, côté composant.
 *
 * Un bouton, un lien de fiche, une action que l'opérateur ne peut pas suivre n'est PAS rendu — ni désactivé, ni
 * grisé : absent. La règle vaut EN PLUS du refus de l'API, jamais à sa place : l'API reste le juge, ce filtre évite
 * seulement à l'opérateur un refus au clic.
 *
 * Le geste est un {@link GesteDeConsole} : un geste `platform.*` (porté ou non, lu sur `GET /api/admin/me/abilities`),
 * ou la sentinelle `'super_admin'` d'une route qui n'en déclare aucun — jugée par `level === 'super_admin'`, comme
 * `can()` sans argument. Le geste d'une action est celui de SA route d'API (`routes/api/admin*.php`), pas celui de la
 * page qui la porte.
 *
 * `usePlatformAbilities` reste la source ; hors de la console (aucun fournisseur), tout est refusé.
 *
 * ```tsx
 * <Geste geste="platform.radar.publish"><Button onClick={publier}>Publier</Button></Geste>
 * const peutBloquer = usePeutAgir('platform.users.block');
 * const peut = useAutorisation(); // dans une boucle : transitions.filter((t) => peut(GESTE[t]))
 * ```
 */
export function useAutorisation(): Autorisation {
  const { can } = usePlatformAbilities();
  return autorisationDepuis(can);
}

/** L'opérateur courant peut-il suivre `geste` ? */
export function usePeutAgir(geste: GesteDeConsole): boolean {
  return useAutorisation()(geste);
}

interface GesteProps {
  /** Le geste qu'exige la route d'API de l'action enveloppée. */
  readonly geste: GesteDeConsole;
  readonly children: ReactNode;
}

/** Rend ses enfants si l'opérateur porte `geste`, rien sinon. */
export function Geste({ geste, children }: GesteProps) {
  return usePeutAgir(geste) ? <>{children}</> : null;
}
