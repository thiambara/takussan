'use client';

import { useTranslations } from 'next-intl';

import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { MatchingProperty } from '@/types/agent-crm';

/** TCK-3544 (P300.10, validé sur délégation) — un bien sous bail reste proposé ; l'agent lit jusqu'à quand il est occupé. */
export function OccupationDuBienPropose({ bien }: { readonly bien: Pick<MatchingProperty, 'occupied' | 'occupied_until'> }) {
  const t = useTranslations('agentCrm.matches');
  const f = useFormatteurs();
  if (!bien.occupied) return null;
  return (
    <p className="text-xs tabular-nums text-foreground">
      {bien.occupied_until ? t('occupiedUntil', { jour: f.date(bien.occupied_until) }) : t('occupied')}
    </p>
  );
}
