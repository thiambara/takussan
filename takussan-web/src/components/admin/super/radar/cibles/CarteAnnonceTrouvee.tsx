'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ImageOff } from 'lucide-react';

import { StatusBadge } from '@/components/console';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { RADAR_SOURCE_SITES, type RadarTargetListingRow } from '@/types/radar';
import { STAGE_TONE } from '../RadarWorkList';

const estUrlWeb = (valeur: string | null | undefined): valeur is string => !!valeur && /^https?:\/\//i.test(valeur);

const PERIODES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
const estPeriode = (valeur: unknown): valeur is (typeof PERIODES)[number] => PERIODES.includes(valeur as (typeof PERIODES)[number]);

const estSiteConnu = (valeur: string): valeur is (typeof RADAR_SOURCE_SITES)[number] =>
  (RADAR_SOURCE_SITES as readonly string[]).includes(valeur);

/**
 * TCK-2469 — une annonce trouvée par une cible, en carte compacte : photo, prix, quartier, site, étape. La carte entière
 * mène à la fiche annonce existante (`/super-admin/radar/{id}`). La photo est celle de la source, servie par son site :
 * aucune n'est copiée chez nous avant l'accord de l'annonceur (ADR-0077).
 */
export function CarteAnnonceTrouvee({ annonce }: { readonly annonce: RadarTargetListingRow }) {
  const t = useTranslations('superAdmin.pages.radar');
  const fmt = useFormatteurs();
  const photo = (annonce.photo_urls ?? []).find(estUrlWeb);
  const titre = annonce.extracted?.title?.value;
  const prix = annonce.extracted?.price?.value;
  const periode = annonce.extracted?.rent_period?.value ?? annonce.extracted?.price?.period;
  const quartier = annonce.extracted?.neighborhood?.value ?? annonce.extracted?.city?.value;

  // Clôture de fidélité du 2026-12-04 (TCK-3067, maquette `console-f12-collecte` a-3) : la carte se lit de haut en
  // bas — la photo en tête sur toute la largeur, l'étape, le titre, puis une ligne « quartier · prix · site ».
  return (
    <li>
      <Link
        href={`/super-admin/radar/${annonce.id}`}
        className="group flex h-full flex-col overflow-hidden rounded-xl bg-card ring-1 ring-border transition-shadow duration-150 hover:ring-primary/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid={`radar-cible-annonce-${annonce.id}`}
      >
        <div className="relative aspect-video w-full shrink-0 overflow-hidden bg-muted">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- photo d'un site tiers, hors des hôtes de `next/image` ; rien à optimiser chez nous.
            <img
              src={photo}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="size-full object-cover"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-muted-foreground">
              <ImageOff className="size-5" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1 p-3">
          <StatusBadge tone={STAGE_TONE[annonce.stage]} label={t(`stages.${annonce.stage}`)} className="whitespace-nowrap" />
          <p className="w-full truncate text-ui font-semibold text-foreground group-hover:underline group-hover:underline-offset-4">
            {titre || t('untitled')}
          </p>
          <p className="flex w-full min-w-0 flex-wrap items-center gap-x-1 text-detail text-muted-foreground">
            {quartier ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <span className="truncate">{quartier}</span>
                <span aria-hidden="true">·</span>
              </span>
            ) : null}
            <span className="tabular-nums">
              {prix == null ? t('targets.listings.noPrice') : (
                <>
                  {fmt.montant(prix, 'XOF')}
                  {estPeriode(periode) ? ` ${t(`periods.${periode}`)}` : null}
                </>
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span>{estSiteConnu(annonce.source_site) ? t(`sites.${annonce.source_site}`) : annonce.source_site}</span>
          </p>
        </div>
      </Link>
    </li>
  );
}
