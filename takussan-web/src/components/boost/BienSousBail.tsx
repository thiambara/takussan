'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { useFormatteurs } from '@/lib/format/useFormatteurs';

import type { BailEnVigueurDuBien } from './types';

/**
 * TCK-3608 (P300.04, ADR-0061 § 8) — avant l'achat : le bien choisi est sous bail et son annonce est en ligne. L'écran
 * prévient et propose de passer le bien « Loué » ; l'achat reste possible, l'annonce pouvant servir à relouer.
 */
export function BienSousBail({ bail, onPasser }: { readonly bail: BailEnVigueurDuBien | null; readonly onPasser: () => void }) {
  const t = useTranslations('bienLoue');
  const f = useFormatteurs();
  if (bail === null) return null;
  return (
    <div role="status" data-testid="bien-sous-bail" className="space-y-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm">
      <p className="font-medium text-foreground">
        {bail.ends_on ? t('miseEnAvant.jusquAu', { date: f.date(bail.ends_on) }) : t('miseEnAvant.sansFin')}
      </p>
      <p className="text-muted-foreground">{t('miseEnAvant.aide')}</p>
      {bail.can_mark_rented ? (
        <Button type="button" variant="outline" size="sm" onClick={onPasser}>
          {t('passer')}
        </Button>
      ) : null}
    </div>
  );
}
