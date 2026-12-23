import { comparerMontantsIa } from '@/lib/format/montant-ia';
import type { AiModelRole, AiProvider, AiRoleRow, AiUsageRow } from '@/types/super-admin';

/**
 * TCK-3078 — **ce qui ne peut pas marcher** : un usage ACTIF dont aucun maillon ne passe par un fournisseur « Prêt ».
 *
 * La jointure se fait côté front, sur les trois lectures que la page fait déjà (aucun endpoint neuf) :
 *
 *  · la chaîne lue est celle de l'USAGE (`AiUsageRow.chain`), que l'API calcule par `ModelResolver::chainFor` — la
 *    chaîne de son rôle, ou le seul modèle forcé quand un forçage est posé. C'est ce qui tourne vraiment ; la chaîne du
 *    rôle seule mentirait sur un usage forcé ;
 *  · un fournisseur est « Prêt » s'il est `selectable` (clé posée, hôte accepté, refus de l'entraînement déclaré) ; un
 *    fournisseur absent de la liste (plus déclaré) ne l'est pas ;
 *  · une chaîne VIDE n'est pas une incohérence de fournisseur (« Aucun modèle » se lit dans Rôles) : `every` sur `[]`
 *    serait vrai, on l'écarte.
 */
export interface Incoherence {
  readonly usage: AiUsageRow;
  readonly role: AiModelRole;
  /** Le fournisseur du premier maillon, celui qu'on nomme (« Représentation sémantique → Voyage AI »). */
  readonly fournisseur: string;
  /** P274.10 — sa clé manque ; faux : elle est posée, et c'est autre chose qui l'empêche (hôte, déclaration). */
  readonly cleAbsente: boolean;
}

function estPret(cle: string, fournisseurs: readonly AiProvider[]): boolean {
  return fournisseurs.some((f) => f.key === cle && f.selectable);
}

/** Une chaîne dont TOUS les maillons passent par un fournisseur qui n'est pas « Prêt » (vide : non). */
export function chaineSansFournisseurPret(chaine: readonly { readonly provider: string }[], fournisseurs: readonly AiProvider[]): boolean {
  return chaine.length > 0 && chaine.every((maillon) => !estPret(maillon.provider, fournisseurs));
}

/** Les usages actifs qui échoueront à chaque appel, dans l'ordre de la lecture. */
export function usagesEnIncoherence(usages: readonly AiUsageRow[], fournisseurs: readonly AiProvider[]): Incoherence[] {
  return usages
    .filter((u) => u.enabled && chaineSansFournisseurPret(u.chain, fournisseurs))
    .map((u) => {
      const cle = u.chain[0].provider;
      const premier = fournisseurs.find((f) => f.key === cle);
      return { usage: u, role: u.role, fournisseur: premier?.legal_name ?? cle, cleAbsente: premier?.reason === 'key_missing' };
    });
}

/**
 * P274.07 — la panne PARTIELLE : le texte de l'usage passe, mais ses captures jouent le rôle `vision`, dont aucun
 * fournisseur n'est prêt (ou qui n'a aucun modèle). Un usage qui échoue déjà pour tout n'est pas ici.
 */
export function usagesSansVision(usages: readonly AiUsageRow[], fournisseurs: readonly AiProvider[]): AiUsageRow[] {
  return usages.filter((u) => {
    if (!u.enabled || u.chain.length === 0 || chaineSansFournisseurPret(u.chain, fournisseurs)) return false;
    const vision = u.played_roles?.find((r) => r.role === 'vision' && r.role !== u.role);
    return vision !== undefined && !vision.chain.some((maillon) => estPret(maillon.provider, fournisseurs));
  });
}

/**
 * Les rôles à montrer en `warning` dans Rôles : leur propre chaîne n'a aucun fournisseur « Prêt », et au moins un usage
 * actif passe par eux sans forçage (un rôle que personne n'appelle n'échoue nulle part).
 */
export function rolesEnIncoherence(
  roles: readonly AiRoleRow[],
  usages: readonly AiUsageRow[],
  fournisseurs: readonly AiProvider[],
): Set<AiModelRole> {
  const sortie = new Set<AiModelRole>();
  for (const r of roles) {
    if (!chaineSansFournisseurPret(r.chain, fournisseurs)) continue;
    if (usages.some((u) => u.enabled && u.forced === null && (u.role === r.role || u.played_roles?.some((joue) => joue.role === r.role)))) sortie.add(r.role);
  }
  return sortie;
}

/**
 * P274.10 — l'état d'un usage, dans cet ordre : une coupure l'emporte sur tout, un usage sans modèle ou sans fournisseur
 * n'appelle personne, et le plafond du jour ne se dit que d'un usage qui marcherait. Comparaison exacte (ADR-0086).
 */
export type EtatDUsage = 'coupe' | 'aucunModele' | 'echoue' | 'plafond' | 'actif';

export function etatDeLUsage(u: AiUsageRow, fournisseurs: readonly AiProvider[]): EtatDUsage {
  if (!u.enabled) return 'coupe';
  if (u.chain.length === 0) return 'aucunModele';
  if (chaineSansFournisseurPret(u.chain, fournisseurs)) return 'echoue';
  if (u.daily_budget_usd !== null && comparerMontantsIa(u.spent_today_usd, u.daily_budget_usd) >= 0) return 'plafond';
  return 'actif';
}

/** Les domaines des usages, dans l'ordre de l'onglet Usages : par le préfixe de la clé (`radar.extraction` → `radar`). */
export const DOMAINES_DES_USAGES = ['radar', 'fil', 'search', 'places', 'socle'] as const;
export type DomaineDUsage = (typeof DOMAINES_DES_USAGES)[number] | 'autres';

export function domaineDe(cle: string): DomaineDUsage {
  const prefixe = cle.split('.')[0];
  return (DOMAINES_DES_USAGES as readonly string[]).includes(prefixe) ? (prefixe as DomaineDUsage) : 'autres';
}

/** Les usages groupés par domaine, dans l'ordre fixe des domaines ; un domaine vide n'apparaît pas. */
export function usagesParDomaine(usages: readonly AiUsageRow[]): { readonly domaine: DomaineDUsage; readonly usages: AiUsageRow[] }[] {
  const ordre: DomaineDUsage[] = [...DOMAINES_DES_USAGES, 'autres'];
  return ordre
    .map((domaine) => ({ domaine, usages: usages.filter((u) => domaineDe(u.key) === domaine) }))
    .filter((g) => g.usages.length > 0);
}
