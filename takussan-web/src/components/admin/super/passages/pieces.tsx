'use client';

import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import type { EtatKycDuPassage } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

/**
 * TCK-3086 — les pièces communes de la file et de la demande des passages en agence : la pastille de l'état KYC et
 * la liste des conditions (✓ / ✗) de la colonne de décision.
 */

const JOUR = 86_400_000;

/** Jours entiers écoulés depuis `iso` jusqu'à `maintenant` (jamais négatifs) ; `null` sans date. */
export function joursDepuis(iso: string | null | undefined, maintenant: number): number | null {
  if (!iso) return null;
  const instant = new Date(iso).getTime();
  if (Number.isNaN(instant)) return null;
  return Math.max(0, Math.floor((maintenant - instant) / JOUR));
}

/** Jours CALENDAIRES (UTC) entre le jour de `iso` et celui de `maintenant` — la règle de `waiting_days` (TCK-3080). */
export function joursCalendairesDepuis(iso: string | null | undefined, maintenant: number): number | null {
  if (!iso) return null;
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;
  const jour = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Math.max(0, Math.round((jour(new Date(maintenant)) - jour(instant)) / JOUR));
}

/** Le KYC permet-il d'approuver ? Seul un dossier vérifié (échéance proche comprise) le permet (TCK-1003). */
export function kycDecidable(etat: EtatKycDuPassage): boolean {
  return etat === 'verified' || etat === 'expiring';
}

/** Le KYC manque-t-il du fait de la demandeuse (rien de soumis, ou un dossier rejeté) ? Alors on la relance. */
export function kycARelancer(etat: EtatKycDuPassage): boolean {
  return etat === 'missing' || etat === 'pending' || etat === 'rejected';
}

const TON: Readonly<Record<EtatKycDuPassage, StatusTone>> = {
  verified: 'success',
  expiring: 'success',
  submitted: 'attention',
  missing: 'neutral',
  pending: 'neutral',
  rejected: 'danger',
};

const POINT: Readonly<Record<StatusTone, string>> = {
  neutral: 'bg-current',
  success: 'bg-success',
  attention: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  primary: 'bg-primary',
};

/** La pastille d'un état KYC, avec son texte déjà écrit (« Vérifié », « Soumis il y a 2 j », « KYC à compléter »…). */
export function PastilleKyc({ etat, texte, className }: { readonly etat: EtatKycDuPassage; readonly texte: string; readonly className?: string }) {
  const ton = TON[etat] ?? 'neutral';
  return (
    <StatusBadge
      tone={ton}
      label={texte}
      className={className}
      data-testid={`kyc-du-passage-${etat}`}
      icon={<span className={cn('inline-block size-1.5 flex-none rounded-full', POINT[ton])} aria-hidden="true" />}
    />
  );
}

/** Les conditions d'une décision : ✓ remplie, ✗ manquante (le symbole est nommé pour les lecteurs d'écran). */
export function Conditions({ items, className }: { readonly items: readonly { readonly texte: ReactNode; readonly ok: boolean; readonly cle: string }[]; readonly className?: string }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande.decision');
  return (
    <ul className={cn('space-y-1.5 text-ui max-md:text-[0.9375rem]', className)} aria-label={t('conditionsAria')} data-testid="conditions-de-decision">
      {items.map((c) => (
        <li key={c.cle} className="flex items-start gap-2" data-condition={c.cle} data-ok={c.ok ? 'oui' : 'non'}>
          {c.ok ? (
            <span className="mt-0.5 inline-flex size-[1.125rem] flex-none items-center justify-center rounded-full bg-success/15 text-success">
              <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
              <span className="sr-only">{t('rempli')}</span>
            </span>
          ) : (
            <span className="mt-0.5 inline-flex size-[1.125rem] flex-none items-center justify-center rounded-full bg-foreground/[0.08] text-muted-foreground">
              <X className="size-3" strokeWidth={2.5} aria-hidden="true" />
              <span className="sr-only">{t('manquant')}</span>
            </span>
          )}
          <span className={cn('min-w-0 flex-1 leading-snug', !c.ok && 'text-encre-douce')}>{c.texte}</span>
        </li>
      ))}
    </ul>
  );
}

/** Les refus de « Relancer pour le KYC » (TCK-3080), dits par le front. */
export const ERREURS_DE_RELANCE = {
  'agency_upgrade.remind_too_soon': 'remindTooSoon',
  'agency_upgrade.kyc_already_verified': 'kycAlreadyVerified',
  'agency_upgrade.not_pending': 'notPending',
} as const;
