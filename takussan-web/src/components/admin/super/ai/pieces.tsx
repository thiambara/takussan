'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { equivalentXofIa, formaterMontantIa } from '@/lib/format/montant-ia';
import { cn } from '@/lib/utils';
import type { AiProvider } from '@/types/super-admin';

/**
 * TCK-3078 — les petites pièces de la page « Intelligence artificielle ».
 */

/** Le téléphone de la console : sous `md`. La page y est en lecture, sans aucun geste. */
export const REQUETE_TELEPHONE_IA = '(width < 48rem)';

export function useTelephoneIa(): boolean {
  return useMatchesMedia(REQUETE_TELEPHONE_IA);
}

/**
 * Un montant du socle IA, **F CFA d'abord** (comme le coût du jour du Radar, TCK-3065) : l'équivalent exact de la chaîne
 * en dollars (ADR-0086, jamais `Number`), le dollar seulement en infobulle. Sans taux lisible, le dollar seul.
 */
export function libelleMontantIa(usd: string | null | undefined, taux: string | null | undefined): string {
  return equivalentXofIa(usd, taux) ?? formaterMontantIa(usd);
}

export function MontantIa({
  usd,
  taux,
  className,
}: {
  readonly usd: string | null | undefined;
  readonly taux: string | null | undefined;
  readonly className?: string;
}) {
  return (
    <span className={cn('whitespace-nowrap tabular-nums', className)} title={formaterMontantIa(usd)} data-montant-ia="">
      {libelleMontantIa(usd, taux)}
    </span>
  );
}

/**
 * Le libellé français d'un usage (`superAdmin.ia.usage.<préfixe>.<suite>.libelle`) ; un usage sans traduction rend sa
 * clé — jamais une case vide.
 */
export function useLibelleDUsage(): (cle: string) => string {
  const t = useTranslations('superAdmin.ia.usage');
  return (cle) => (t.has(`${cle}.libelle`) ? t(`${cle}.libelle`) : cle);
}

/** La phrase d'effet de la coupure d'un usage ; `null` sans traduction (le récapitulatif dit alors l'effet générique). */
export function useEffetDeCoupure(): (cle: string) => ReactNode | null {
  const t = useTranslations('superAdmin.ia.usage');
  // `<b>` : la part de l'effet que la maquette met en gras (« elles restent en attente »).
  return (cle) =>
    t.has(`${cle}.effetCoupure`) ? t.rich(`${cle}.effetCoupure`, { b: (c) => <strong className="font-semibold">{c}</strong> }) : null;
}

/** P274.06 — sous un rôle ou un usage dont un modèle n'a pas de tarif : il répond, mais le plafond ne voit pas son coût. */
export function MarqueSansTarif({ modeles }: { readonly modeles: readonly { readonly model: string }[] | undefined }) {
  const t = useTranslations('superAdmin.ia');
  if (!modeles || modeles.length === 0) return null;
  return <span className="mt-1 block text-detail whitespace-normal text-warning" title={modeles.map((m) => m.model).join(', ')}>{t('sansTarif')}</span>;
}

/** Pourquoi un fournisseur n'est pas prêt : les mêmes mots dans Fournisseurs et dans Rôles (P274.10). */
export function useEtatDuFournisseur(): (fournisseur: AiProvider | undefined) => string {
  const t = useTranslations('superAdmin.pages.ai.providers');
  const tIa = useTranslations('superAdmin.ia.roles');
  return (f) => {
    if (f?.selectable) return t('statusReady');
    switch (f?.reason) {
      case 'key_missing': return t('statusKeyMissing');
      case 'host_not_allowed': return t('statusHostNotAllowed');
      case 'training_opt_out_undeclared': return t('statusTrainingOptOutUndeclared');
      default: return tIa('etatNonPret'); // plus déclaré, ou une raison que cet écran ne connaît pas
    }
  };
}

/** La clé technique, en petit et en gris, sous le libellé. */
export function NomTechnique({ children }: { readonly children: string }) {
  return <code className="block truncate font-mono text-detail leading-tight text-muted-foreground">{children}</code>;
}
