import type { Formatteurs } from '@/lib/format/useFormatteurs';
import type { Plan } from '@/types/super-admin';

/** TCK-3046 — ce que lisent la table des plans et leur panneau : la clé du cache et les formes lisibles. */

export const CLE_DES_PLANS = ['super-admin', 'plans'] as const;

export const QUOTAS = ['max_active_listings', 'max_agents', 'max_branches'] as const;

/** « 3 % » : la commission est un pourcentage entier ou décimal, jamais un ratio. */
export function commissionLue(pct: number | null | undefined, fmt: Formatteurs): string {
  return fmt.pourcentage(pct === null || pct === undefined ? null : pct / 100, { maximumFractionDigits: 2 });
}

/** « 25 000 F », ou « Gratuit » pour un plan sans prix. */
export function prixLu(prix: number, fmt: Formatteurs, gratuit: string): string {
  return Number(prix) === 0 ? gratuit : fmt.montantCourt(Number(prix), 'XOF');
}

/** « 100 · 15 · 3 » ; une borne absente se lit « ∞ » (l'API lit un plan sans borne comme illimité). */
export function quotasLus(limits: Plan['limits'] | null | undefined, fmt: Formatteurs, sansLimite: string): string {
  return QUOTAS.map((cle) => {
    const v = limits?.[cle];
    return typeof v === 'number' ? fmt.nombre(v) : sansLimite;
  }).join(' · ');
}
