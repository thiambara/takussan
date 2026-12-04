import type { PlatformAbilities, PlatformAbility, PlatformLevel } from '@/lib/platform-abilities';

import {
  GESTE_SUPER_ADMIN,
  autorisationDepuis,
  type Autorisation,
  type GesteDeConsole,
  type PageInventoriee,
} from './inventaire-console';

/**
 * TCK-3037 (ADR-0142 § 2) — les jugements PURS du geste, partagés par le navigateur (`usePeutAgir`, `<Geste>`, la
 * garde de la coque) et par le serveur (`garderPageDeConsole`) : une seule règle, deux faces.
 *
 * Rien ici ne recopie la matrice niveau → gestes (ADR-0047 § 2) : les gestes de l'opérateur ET le niveau le plus bas
 * de chaque geste sont lus sur l'API (`GET /api/admin/me/abilities`, `abilities` et `minimum_levels`).
 */

/**
 * Le jugement d'un geste pour un opérateur, tel que `usePlatformAbilities().can` le rend : un geste `platform.*` se
 * juge par sa présence, la sentinelle `'super_admin'` par `level === 'super_admin'` — jamais comme un geste porté.
 * `null` (aucun opérateur lu) refuse tout.
 */
export function autorisationDesHabilitations(habilitations: PlatformAbilities | null): Autorisation {
  const gestes = new Set<string>(habilitations?.abilities ?? []);
  const level = habilitations?.level ?? null;
  return autorisationDepuis((geste?: PlatformAbility) => (geste === undefined ? level === 'super_admin' : gestes.has(geste)));
}

/**
 * Le niveau le plus bas qui ouvre `geste` : la sentinelle exige le `super_admin` ; un geste `platform.*` le niveau
 * que l'API déclare (`minimum_levels`). Inconnu (doublure de test, API d'avant TCK-3037) : `super_admin`, le seul
 * niveau dont on soit sûr qu'il le porte.
 */
export function niveauRequis(
  geste: GesteDeConsole,
  niveauxMinimaux: PlatformAbilities['minimum_levels'] | undefined,
): PlatformLevel {
  if (geste === GESTE_SUPER_ADMIN) return 'super_admin';
  return niveauxMinimaux?.[geste] ?? 'super_admin';
}

/**
 * La clé du nom d'une page de l'inventaire, sous `nav.superAdmin.items` : celui de son ENTRÉE (« Intelligence
 * artificielle », « Paramètres », « Santé »), jamais celui de l'onglet. C'est le surtitre de l'état « Réservé » ; lot
 * fidélité 5 : toutes les maquettes le nomment ainsi (`ecransReserves('Intelligence artificielle', …)` sur
 * `/super-admin/ai/usages`), là où l'onglet donnait « Usages ».
 */
export function cleDuNomDeLaPage(page: PageInventoriee): string {
  return page.entree.cleLibelle;
}

/**
 * Lot fidélité 5 — la famille dont le refus se dessine en CARTE sous la tête de la page (`FamilleReservee`) : le
 * Radar, quand c'est son geste de famille (`platform.radar.operate`) qui manque — maquette `console-f12-annonces`
 * a-8. Une sous-page au geste plus haut (« Publier pour lui ») garde sa propre forme ; toute autre famille rend
 * `PageReservee`.
 */
export function familleEnCarte(page: PageInventoriee): 'radar' | null {
  return page.famille.id === 'radar' && page.geste === 'platform.radar.operate' ? 'radar' : null;
}
