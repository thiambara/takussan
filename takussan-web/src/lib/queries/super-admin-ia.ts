import { queryOptions } from '@tanstack/react-query';

import {
  fetchAdminAiDashboard,
  fetchAdminAiModels,
  fetchAdminAiProviders,
  fetchAdminAiRoles,
  fetchAdminAiUsages,
} from '@/lib/queries/super-admin';

/**
 * TCK-3078 — les lectures de la page « Intelligence artificielle » (Rôles · Usages · Fournisseurs et modèles · Coûts),
 * et leurs options de requête.
 *
 * Une seule FABRIQUE de clés : le bandeau du jour, le point de l'onglet Rôles et les onglets lisent la même chose sous
 * la même clé, donc une seule requête quand ils sont montés ensemble. Les clés sont celles d'avant (TCK-2385) : les
 * invalidations croisées des panneaux (une chaîne changée périme les usages) restent justes.
 *
 * `active` : chaque lecture n'est lancée qu'avec le geste `platform.ai.view` — sans lui, rien ne part (le bandeau et le
 * point des onglets sont montés par la page, que la garde ferme déjà ; ceci double la garde, AC6).
 */
export const clesDeLIa = {
  racine: () => ['super-admin', 'ai'] as const,
  roles: () => ['super-admin', 'ai', 'roles'] as const,
  usages: () => ['super-admin', 'ai', 'usages'] as const,
  fournisseurs: () => ['super-admin', 'ai', 'providers'] as const,
  modeles: () => ['super-admin', 'ai', 'models'] as const,
  tableau: (du: string, au: string) => ['super-admin', 'ai', 'dashboard', du, au] as const,
};

/** Un jour au format `AAAA-MM-JJ`, décalé de `decalage` jours depuis aujourd'hui (`from`/`to` du tableau de bord). */
export function jourDeLIa(decalage: number, maintenant: Date = new Date()): string {
  const date = new Date(maintenant);
  date.setDate(date.getDate() + decalage);
  return date.toISOString().slice(0, 10);
}

/** La période par défaut de l'onglet Coûts : les sept derniers jours. Le bandeau la lit aussi (même clé, `today`). */
export function periodeParDefautDeLIa(maintenant: Date = new Date()): { readonly du: string; readonly au: string } {
  return { du: jourDeLIa(-6, maintenant), au: jourDeLIa(0, maintenant) };
}

export const optionsDeLIa = {
  roles: (active = true) => queryOptions({ queryKey: clesDeLIa.roles(), queryFn: fetchAdminAiRoles, enabled: active }),
  usages: (active = true) => queryOptions({ queryKey: clesDeLIa.usages(), queryFn: fetchAdminAiUsages, enabled: active }),
  fournisseurs: (active = true) =>
    queryOptions({ queryKey: clesDeLIa.fournisseurs(), queryFn: fetchAdminAiProviders, enabled: active }),
  modeles: (active = true) => queryOptions({ queryKey: clesDeLIa.modeles(), queryFn: fetchAdminAiModels, enabled: active }),
  tableau: (du: string, au: string, active = true) =>
    queryOptions({ queryKey: clesDeLIa.tableau(du, au), queryFn: () => fetchAdminAiDashboard(du, au), enabled: active }),
};
