import { profilActifNavigateur } from '@/lib/profil-actif-navigateur';

/**
 * TCK-3724 (P316.01, ADR-0004, amendement du 2026-12-25) — l'espace que tient l'onglet, tel qu'il
 * voyage vers une action serveur (`agent:5`). `null` : l'onglet n'en tient aucun, et il le DIT.
 *
 * Une action serveur ne voit que le cookie `active_profile_id`, commun à tous les onglets : un client
 * créé sous l'agence A se rangeait dans l'agence B, choisie entre-temps dans un autre onglet. Toute
 * action qui écrit dans un espace prend donc celui-ci en DERNIER argument, obligatoire
 * (`app/actions/__tests__/espace-de-l-onglet.test.ts` les recense).
 */
export type EspaceDeLOnglet = string | null;

/**
 * À lire AU GESTE, jamais au rendu. Un geste en plusieurs écritures le lit UNE fois : la première
 * action peut re-rendre la mise en page, qui relit le cookie et change l'espace de l'onglet en route.
 */
export function espaceDeLOnglet(): EspaceDeLOnglet {
  return profilActifNavigateur() ?? null;
}
