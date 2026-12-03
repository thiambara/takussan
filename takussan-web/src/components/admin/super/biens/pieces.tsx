'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { StatusBadge, type StatusTone } from '@/components/console';
import { PROPERTY_STATUS_TONE } from '@/components/property-dashboard/PropertyStatusBadge';
import type { ConfianceDuBien } from '@/lib/queries/catalogue-des-biens';
import { lireTable } from '@/lib/table-de-statut';

/**
 * TCK-3053 — les pastilles du catalogue des biens : le statut (la table canonique `PROPERTY_STATUS_TONE`) et la
 * CONFIANCE (sa propre table de tons, ci-dessous). Toute couleur passe par `StatusBadge`.
 */

export type SignalDeConfiance = 'hold' | 'reported' | 'duplicate' | 'pending_review';

/** La couleur d'un signal de confiance, en un seul endroit. */
export const TON_DE_CONFIANCE: Readonly<Record<SignalDeConfiance, StatusTone>> = {
  hold: 'danger',
  reported: 'danger',
  duplicate: 'attention',
  pending_review: 'primary',
};

/** Les signaux d'un bien, du plus grave au moins grave : le verrou d'abord. */
export function signauxDeConfiance(trust: ConfianceDuBien): SignalDeConfiance[] {
  const signaux: SignalDeConfiance[] = [];
  if (trust.platform_hold_at) signaux.push('hold');
  if (trust.open_reports > 0) signaux.push('reported');
  if (trust.open_duplicates > 0) signaux.push('duplicate');
  if (trust.pending_review) signaux.push('pending_review');
  return signaux;
}

export function PastillesDeConfiance({ trust, max }: { readonly trust: ConfianceDuBien; readonly max?: number }) {
  const t = useTranslations('superAdmin.biens.confiance');
  const signaux = signauxDeConfiance(trust);
  if (signaux.length === 0) return <span className="text-muted-foreground">—</span>;
  const montres = max === undefined ? signaux : signaux.slice(0, max);
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid="confiance">
      {montres.map((s) => (
        <StatusBadge
          key={s}
          tone={TON_DE_CONFIANCE[s]}
          icon={s === 'hold' ? <Lock className="size-3 stroke-2" aria-hidden="true" /> : undefined}
          label={s === 'reported' ? t('reported', { count: trust.open_reports }) : t(s)}
        />
      ))}
      {montres.length < signaux.length ? <span className="text-[0.75rem] text-muted-foreground">+{signaux.length - montres.length}</span> : null}
    </span>
  );
}

export function PastilleDeStatut({ statut }: { readonly statut: string | null }) {
  const t = useTranslations('property.status');
  if (!statut) return <span className="text-muted-foreground">—</span>;
  return <StatusBadge tone={lireTable(PROPERTY_STATUS_TONE, statut) ?? 'neutral'} label={t.has(statut) ? t(statut) : statut} />;
}
