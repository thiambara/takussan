'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { FormatDateOptions } from '@/lib/format';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { SejourConfirme } from '@/types/lease';

const JOUR: FormatDateOptions = { day: 'numeric', month: 'short', year: 'numeric' };

/**
 * TCK-3606 (P300.03, ADR-0041) — avant l'activation : les séjours déjà confirmés sur les dates du bail. L'écran prévient,
 * il ne bloque ni n'annule rien ; l'API prévient de nouveau l'agence à l'activation.
 */
export function SejoursSousLeBail({ sejours }: { readonly sejours: readonly SejourConfirme[] }) {
  const t = useTranslations('lease.sejoursSousLeBail');
  const f = useFormatteurs();
  if (sejours.length === 0) return null;
  return (
    <div role="status" data-testid="sejours-sous-le-bail" className="space-y-1 rounded-xl border border-border bg-card p-3 text-sm text-foreground">
      <p>{t('titre', { count: sejours.length })}</p>
      <ul className="space-y-1">
        {sejours.map((s) => (
          <li key={s.id}>
            <Link href={`/app/bookings/${s.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
              {t('ligne', { reference: s.reference_number ?? `#${s.id}`, debut: f.date(s.start_date, JOUR), fin: f.date(s.end_date, JOUR) })}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('aide')}</p>
    </div>
  );
}
