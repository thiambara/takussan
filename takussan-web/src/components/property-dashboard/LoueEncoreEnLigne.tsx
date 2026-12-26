'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Megaphone } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PropertyListItem } from '@/types/property';

import { PasserLeBienDialog, type StatutPris } from './PasserLeBienDialog';

/**
 * TCK-3536 (P300.01, validé sur délégation) — un bien sous bail en vigueur et toujours en ligne se signale, avec le geste
 * qui le passe « Loué ». L'API en juge (`occupancy.to_mark_rented`, servi au seul personnel) ; le geste suit
 * `abilities.change_status` : sans ce droit, le signalement reste, sans bouton.
 */
export function SignalementLoueEncoreEnLigne({
  property,
  forme,
}: {
  readonly property: Pick<PropertyListItem, 'id' | 'title' | 'occupancy' | 'abilities'>;
  /** `ligne` : sous le titre, dans une liste ; `rangee` : la seconde ligne du tableau (TCK-3851) ; `carte` : l'encart de la fiche. */
  readonly forme: 'ligne' | 'rangee' | 'carte';
}) {
  const t = useTranslations('bienLoue');
  const [ouvert, setOuvert] = useState(false);
  if (property.occupancy?.to_mark_rented !== true) return null;
  const peut = property.abilities?.change_status === true;
  const dialogue = peut ? <PasserLeBienDialog propertyId={property.id} title={property.title} open={ouvert} onOpenChange={setOuvert} /> : null;

  if (forme === 'carte') {
    return (
      <EncartLoueEncoreEnLigne onPasser={peut ? () => setOuvert(true) : undefined}>{dialogue}</EncartLoueEncoreEnLigne>
    );
  }
  return (
    <span
      className={cn('relative z-10 flex flex-wrap items-center gap-x-2', forme === 'rangee' ? 'w-fit text-detail' : 'mt-1 text-xs')}
      data-testid="loue-encore-en-ligne"
    >
      <span className="text-warning">{t('signalement')}</span>
      {peut ? (
        <button
          type="button"
          onClick={() => setOuvert(true)}
          aria-label={t('passerPour', { title: property.title })}
          className="relative rounded-sm font-medium text-primary outline-none before:absolute before:inset-x-0 before:top-1/2 before:h-controle before:-translate-y-1/2 hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {t('passer')}
        </button>
      ) : null}
      {dialogue}
    </span>
  );
}

/** L'encart commun à la fiche du bien et à celle du bail ; `sold` : la vente signée d'un bien pas encore « Vendu » (TCK-3610). */
export function EncartLoueEncoreEnLigne({
  statut = 'rented',
  onPasser,
  children,
}: {
  readonly statut?: StatutPris;
  readonly onPasser?: () => void;
  readonly children?: ReactNode;
}) {
  const t = useTranslations('bienLoue');
  const signalement = statut === 'sold' ? t('venteSignee.signalement') : t('signalement');
  return (
    <section
      aria-label={signalement}
      className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
      data-testid="loue-encore-en-ligne"
    >
      <div className="flex items-start gap-3">
        <Megaphone className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-foreground">{signalement}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{statut === 'sold' ? t('venteSignee.explication') : t('explication')}</p>
        </div>
      </div>
      {onPasser ? (
        <Button type="button" size="sm" className="shrink-0" onClick={onPasser}>
          {t(`${statut}.passer`)}
        </Button>
      ) : null}
      {children}
    </section>
  );
}
