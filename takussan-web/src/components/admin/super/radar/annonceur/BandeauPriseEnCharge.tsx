'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { Button } from '@/components/ui/button';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import type { RadarClaim } from '@/types/radar';

interface BandeauPriseEnChargeProps {
  readonly claim: RadarClaim | null;
  /** Un geste est en vol, ou l'annonceur a dit STOP : rien ne se prend. */
  readonly prendreFerme: boolean;
  /** Un geste est en vol : rien ne se rend. Rendre reste possible sous STOP — restituer une prise est sans danger. */
  readonly rendreFerme: boolean;
  readonly enPrise: boolean;
  readonly enRestitution: boolean;
  /** TCK-2389 — le texte « à personne » propre à l'écran qui l'affiche (la fiche prépare un message, la publication dépose des photos et publie). */
  readonly texteLibre?: string;
  readonly onPrendre: () => void;
  readonly onRendre: () => void;
  /** TCK-3062 — la fiche le pose dans sa tête, à droite du nom : sans cadre de carte. */
  readonly className?: string;
  /**
   * TCK-3062 (maquette `console-f12-fiche-annonceur`) — la forme de la fiche, quand la prise est à soi :
   * `tete` (bureau) « Vous le traitez jusqu'à 14:32 · Rendre » en pastille à droite du nom ; `ligne` (téléphone)
   * la même phrase en ligne discrète sous l'état, suivie de `suffixe` (« Annonceur 1 sur 2 »). Absente : le bandeau.
   */
  readonly forme?: 'tete' | 'ligne';
  readonly suffixe?: ReactNode;
}

/**
 * TCK-2388 — qui tient l'annonceur, et jusqu'à quelle heure (`claim.until`, formaté — jamais une durée écrite
 * dans un dictionnaire : elle est celle de l'API). À personne : « Prendre en charge ». À moi : « Rendre ». À un
 * autre : le bandeau le dit et n'offre rien.
 *
 * Pas de région `role="status"` : la prise se renouvelle d'elle-même, et chaque renouvellement changerait
 * « jusqu'à HH:MM » — un lecteur d'écran l'annoncerait toutes les quelques minutes à qui écrit. Les refus
 * (prise perdue, prise d'un autre) s'annoncent par l'alerte de la fiche.
 */
export function BandeauPriseEnCharge({ claim, prendreFerme, rendreFerme, enPrise, enRestitution, texteLibre, onPrendre, onRendre, className, forme, suffixe }: BandeauPriseEnChargeProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.claim');
  const fmt = useFormatteurs();
  // TCK-3037 (ADR-0142 § 2) — prendre et rendre (`advertisers/{advertiser}/claim`) : `platform.radar.operate`.
  const permis = usePeutAgir('platform.radar.operate');
  // Lu une fois : « aujourd'hui » ne dépend pas de la seconde.
  const [aujourdhui] = useState(() => new Date());

  // TCK-3062 — à soi, dans la fiche : « jusqu'à 14:32 » (l'heure seule le jour même — une prise dure quelques minutes).
  if (forme && claim?.mine) {
    const jour = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const memeJour = jour(new Date(claim.until)) === jour(aujourdhui);
    const separateur = <span aria-hidden="true" className="text-muted-foreground">·</span>;
    return (
      <section
        aria-label={t('heading')}
        // La forme l'emporte sur la classe de l'appelant (celle du bandeau : sans cadre ni marge).
        className={cn(
          'flex flex-wrap items-center gap-x-2 text-ui',
          className,
          forme === 'tete' ? 'rounded-md bg-accent/10 px-3 py-1.5 text-foreground' : 'text-muted-foreground',
        )}
        data-testid="radar-annonceur-prise"
        data-etat="moi"
      >
        <p className="min-w-0">{t('mineShort', { until: memeJour ? fmt.heure(claim.until) : fmt.dateTime(claim.until) })}</p>
        {permis ? (
          <>
            {separateur}
            <button
              type="button"
              className="rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
              disabled={rendreFerme || enRestitution}
              onClick={onRendre}
            >
              {enRestitution ? t('releasing') : t('release')}
            </button>
          </>
        ) : null}
        {suffixe ? (
          <>
            {separateur}
            {suffixe}
          </>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-label={t('heading')}
      className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm', className)}
      data-testid="radar-annonceur-prise"
      data-etat={claim === null ? 'libre' : claim.mine ? 'moi' : 'autre'}
    >
      <p className="min-w-0 text-foreground">
        {claim === null
          ? (texteLibre ?? t('none'))
          : claim.mine
            ? t('mine', { until: fmt.dateTime(claim.until) })
            : t('other', { name: claim.by.name, until: fmt.dateTime(claim.until) })}
      </p>
      {forme === 'ligne' && suffixe ? <span className="text-ui text-muted-foreground">{suffixe}</span> : null}
      {!permis ? null : claim === null ? (
        <Button type="button" size="sm" disabled={prendreFerme || enPrise} onClick={onPrendre}>
          {enPrise ? t('taking') : t('take')}
        </Button>
      ) : claim.mine ? (
        <Button type="button" size="sm" variant="outline" disabled={rendreFerme || enRestitution} onClick={onRendre}>
          {enRestitution ? t('releasing') : t('release')}
        </Button>
      ) : null}
    </section>
  );
}
