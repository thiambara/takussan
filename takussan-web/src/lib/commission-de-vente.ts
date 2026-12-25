import { decimalesDeDevise } from '@/lib/format/saisie-montant';

/**
 * TCK-3626 (P304.04, ADR-0049 § 2) — la commission d'une vente au taux de l'agence, arrondie à la devise comme l'API
 * (`LeaseService::roundCommission`). `null` : il manque un prix ou un taux, rien ne se préremplit.
 */
export function commissionDeVente(prix: unknown, taux: number | null | undefined, devise: string | null | undefined): number | null {
  if (typeof prix !== 'number' || prix <= 0 || taux === null || taux === undefined) return null;
  const pas = 10 ** decimalesDeDevise(devise);
  return Math.round((prix * taux * pas) / 100) / pas;
}
