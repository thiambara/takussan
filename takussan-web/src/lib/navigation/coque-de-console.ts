import { replierPourRecherche } from '@/components/ui/combobox';
import type { PlatformLevel } from '@/lib/platform-abilities';
import {
  consolePour,
  routeDeConsole,
  type Autorisation,
  type EntreeDeConsole,
  type FamilleDeConsole,
  type IdDeFamille,
} from '@/lib/navigation/inventaire-console';

/**
 * TCK-3036 (ADR-0142 §§ 1, 3, 8) — ce que la COQUE de la console lit de l'inventaire : la famille d'une route, les
 * onglets du téléphone par niveau, les pages de « Aller à ». Pur, sans React : la coque, ses tests et les gardes
 * le lisent sans monter un composant.
 *
 * Rien ici ne tient de liste de pages : tout est résolu dans l'inventaire (`inventaire-console.ts`) et filtré par
 * l'autorisation de l'opérateur. Un onglet du téléphone dont l'entrée n'est pas ouverte au niveau n'est pas rendu —
 * la table ci-dessous ne fait que l'ORDONNER.
 */

/** La case « Recherche » du téléphone (`support`) : elle ouvre « Aller à », ce n'est pas une page. */
export const ONGLET_RECHERCHE = 'recherche' as const;

/**
 * Décision 9 de l'audit 08 (ADR-0142 § 8) : les onglets du téléphone, par niveau, avant « Menu ». Des `id` d'entrées
 * de l'inventaire, plus la case « Recherche ».
 */
export const ONGLETS_DU_TELEPHONE: Record<PlatformLevel, readonly string[]> = {
  super_admin: ['accueil', 'moderation', 'kyc', 'sante'],
  // TCK-3061 (décision 5a de l'audit 12) — l'onglet « Radar » du support est l'entrée « Annonceurs », sur « Réponses à lire ».
  support: ['accueil', ONGLET_RECHERCHE, 'moderation', 'annonceurs'],
  viewer: ['accueil', 'agences', 'sante'],
};

/**
 * Le libellé d'un onglet quand il n'est pas celui de son entrée (clé sous `nav.superAdmin`) : « Annonces » du Radar
 * se dit « Radar » dans la barre du bas, qui ne montre pas la famille.
 */
export const LIBELLES_D_ONGLET: Readonly<Record<string, string>> = { 'radar-annonces': 'familles.radar', annonceurs: 'familles.radar' }; // TCK-3061 — annonceurs

/** L'onglet qui porte le nom de sa famille en porte aussi le symbole (maquette : le radar, pas le journal). */
export const FAMILLES_D_ONGLET: Readonly<Record<string, IdDeFamille>> = { 'radar-annonces': 'radar', annonceurs: 'radar' }; // TCK-3061 — annonceurs

// TCK-3061 — l'adresse d'un onglet quand elle n'est pas celle de son entrée : « Radar » ouvre « Réponses à lire » (5a).
export const DESTINATIONS_D_ONGLET: Readonly<Record<string, string>> = { annonceurs: '/super-admin/radar/advertisers?queue=replied' };

// TCK-3061 — les entrées dont les pages allument un onglet, quand ce n'est pas la seule sienne : « Radar » reste allumé sur
// les annonces du Radar et leurs fiches (maquettes f12 : `onglet="radar"` sur Annonces, Annonceurs et leurs fiches).
export const ENTREES_D_ONGLET: Readonly<Record<string, readonly string[]>> = { annonceurs: ['annonceurs', 'radar-annonces'] };

/** L'onglet de l'entrée `id` est-il celui de la page courante (`entreeActive`) ? */
export function ongletAllume(id: string, entreeActive: string | null): boolean {
  return entreeActive !== null && (ENTREES_D_ONGLET[id] ?? [id]).includes(entreeActive);
}

export type OngletDuTelephone =
  | { readonly type: 'entree'; readonly entree: EntreeDeConsole }
  | { readonly type: 'recherche' };

/**
 * Les onglets d'un opérateur : ceux de son niveau, réduits aux entrées qu'il peut ouvrir ; « Recherche » seulement
 * s'il porte la recherche globale. Sans niveau connu : l'accueil seul, s'il l'ouvre.
 */
export function ongletsDuTelephone(niveau: PlatformLevel | null, peut: Autorisation): readonly OngletDuTelephone[] {
  const entrees = new Map(consolePour(peut).flatMap((f) => f.entrees.map((e) => [e.id, e] as const)));
  const ids = niveau ? ONGLETS_DU_TELEPHONE[niveau] : ['accueil'];
  return ids.flatMap((id): OngletDuTelephone[] => {
    if (id === ONGLET_RECHERCHE) return peut('platform.search.global') ? [{ type: 'recherche' }] : [];
    const entree = entrees.get(id);
    return entree ? [{ type: 'entree', entree }] : [];
  });
}

/** La famille qui porte la route courante, `null` hors inventaire. */
export function familleDeLaRoute(chemin: string | null): IdDeFamille | null {
  return routeDeConsole(chemin)?.famille.id ?? null;
}

/** L'entrée qui porte la route courante, `null` hors inventaire. */
export function entreeDeLaRoute(chemin: string | null): EntreeDeConsole | null {
  return routeDeConsole(chemin)?.entree ?? null;
}

/** Une page de « Aller à » : une entrée, ou un onglet d'entrée, que l'opérateur peut ouvrir. */
export interface PageDeLaPalette {
  readonly cle: string;
  readonly href: string;
  /** Clé sous `nav.superAdmin.items`. */
  readonly cleLibelle: string;
  readonly icone: EntreeDeConsole['icone'];
  readonly famille: FamilleDeConsole;
}

/**
 * Toutes les pages qu'un opérateur peut ouvrir, à plat : chaque entrée, et chaque onglet qui n'a pas le `href` de
 * son entrée (le premier onglet EST l'entrée). Dans l'ordre du rail.
 */
export function pagesDeLaPalette(peut: Autorisation): readonly PageDeLaPalette[] {
  return consolePour(peut).flatMap((famille) =>
    famille.entrees.flatMap((entree) => [
      { cle: `page:${entree.href}`, href: entree.href, cleLibelle: entree.cleLibelle, icone: entree.icone, famille },
      ...(entree.onglets ?? [])
        .filter((onglet) => onglet.href !== entree.href)
        .map((onglet) => ({ cle: `page:${onglet.href}`, href: onglet.href, cleLibelle: onglet.cleLibelle, icone: onglet.icone, famille })),
    ]),
  );
}

/**
 * Le filtre de la palette : chaque mot de la requête (accents, casse et séparateurs repliés) se retrouve dans le
 * libellé OU dans le nom de la famille. Requête vide : tout passe.
 */
export function correspond(requete: string, ...textes: readonly string[]): boolean {
  const mots = replierPourRecherche(requete).split(' ').filter((m) => m !== '');
  if (mots.length === 0) return true;
  const botte = textes.map(replierPourRecherche).join(' ');
  return mots.every((mot) => botte.includes(mot));
}
