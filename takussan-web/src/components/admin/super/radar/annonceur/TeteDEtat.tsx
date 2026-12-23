'use client';

import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ChevronRight } from 'lucide-react';

import type { StatusTone } from '@/components/console/StatusBadge';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchRadarAdvertiserQueueIds, radarKeys } from '@/lib/queries/radar';
import { cn } from '@/lib/utils';
import type { RadarAdvertiserDetail, RadarAdvertiserStateKey } from '@/types/radar';

import { CHEMIN_DES_FILES, hrefDeLaFiche, hrefDesFiles, PAR_PAGE_DES_FILES, type VueDesFiles } from './files';
import { placeDansLaFile } from './position';

const T = 'superAdmin.pages.radar.advertiser.fiche';

/**
 * TCK-3062 (audit 12, chantier B, décision 7a ; maquette `console-f12-fiche-annonceur` a) — la ligne du haut de la
 * fiche : « ← <file> », qui ramène à la file d'où l'on vient avec sa recherche et sa page, et « Annonceur n sur N › »,
 * qui mène au suivant de la même file sans repasser par la liste.
 *
 * La file est celle de l'adresse (`?queue=`, posée par la liste, TCK-3061), sinon celle où l'API range l'annonceur
 * (`state.queue`). Sans file, ni lecture ni position : « ← Annonceurs ».
 */
/**
 * TCK-3062 — la place de l'annonceur dans sa file : la file (adresse, sinon état), « Annonceur n sur N » et le lien du
 * suivant. Une seule lecture, partagée par la ligne du haut (bureau) et la ligne de prise (téléphone) : même clé.
 */
export function usePlaceDansLaFile(id: number, vue: VueDesFiles | undefined, fileDeLEtat: RadarAdvertiserDetail['state']['queue']) {
  const t = useTranslations(T);
  const depuisLAdresse = vue?.file ?? null;
  const file = depuisLAdresse ?? fileDeLEtat;
  const recherche = depuisLAdresse ? (vue?.recherche ?? '') : '';
  const page = depuisLAdresse ? (vue?.page ?? 1) : 1;

  const place = useQuery({
    queryKey: radarKeys.advertiserPosition(id, file ?? '', recherche, page),
    queryFn: () => placeDansLaFile(id, page, (p) => fetchRadarAdvertiserQueueIds({ queue: file!, search: recherche, page: p, perPage: PAR_PAGE_DES_FILES })),
    enabled: file !== null,
    staleTime: 10_000,
  });

  const lieu = place.data;
  const suivant = file !== null && lieu?.suivant ? hrefDeLaFiche(lieu.suivant.id, file, { recherche, page: lieu.suivant.page }) : null;
  const libelle = lieu === undefined ? null : lieu.position !== null ? t('position', { n: lieu.position, total: lieu.total }) : suivant ? t('next') : null;
  return { file, recherche, page, libelle, suivant };
}

/** TCK-3062 — « Annonceur n sur N », lien vers le suivant quand il y en a un. `forme="ligne"` : sans chevron (téléphone). */
export function PositionDansLaFile({ place, forme, className }: {
  readonly place: ReturnType<typeof usePlaceDansLaFile>;
  readonly forme?: 'ligne';
  readonly className?: string;
}) {
  const t = useTranslations(T);
  const { libelle, suivant } = place;
  if (libelle === null) return null;
  return suivant ? (
    <Link href={suivant} className={cn(LIEN, className)} aria-label={`${libelle} — ${t('nextAria')}`} data-testid="radar-annonceur-suivant">
      {libelle}
      {forme === 'ligne' ? null : <ChevronRight className="size-4" aria-hidden="true" />}
    </Link>
  ) : (
    <span className={className} data-testid="radar-annonceur-position">{libelle}</span>
  );
}

const LIEN = 'inline-flex items-center gap-1.5 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';

export function LigneDuHaut({ id, vue, fileDeLEtat, titre, positionAilleurs = false }: {
  readonly id: number;
  /** ADR-0142 (amendement du 2026-12-03) — au téléphone, la barre de la coque porte « ← » et ce nom (maquette `console-f12-fiche-annonceur`). */
  readonly titre?: string;
  readonly vue: VueDesFiles | undefined;
  readonly fileDeLEtat: RadarAdvertiserDetail['state']['queue'];
  /** TCK-3062 — au téléphone, « Annonceur n sur N » suit la prise en charge, sous l'état : la ligne n'a plus rien à montrer. */
  readonly positionAilleurs?: boolean;
}) {
  const t = useTranslations(T);
  const tFiles = useTranslations('superAdmin.pages.radar.advertisers.tabs');
  const place = usePlaceDansLaFile(id, vue, fileDeLEtat);
  const { file, recherche, page } = place;

  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground', positionAilleurs && titre && 'max-md:hidden')} data-testid="radar-annonceur-ligne-du-haut">
      {titre ? <DeclarerEnTete forme="detail" titre={titre} repli={file ? hrefDesFiles({ file, recherche, page }) : CHEMIN_DES_FILES} /> : null}
      <Link
        href={file ? hrefDesFiles({ file, recherche, page }) : CHEMIN_DES_FILES}
        className={cn(LIEN, titre && 'max-md:hidden')}
        data-repris-par-la-coque={titre ? '' : undefined}
        aria-label={file ? t('backAria', { file: tFiles(file) }) : undefined}
        data-testid="radar-annonceur-retour"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {file ? tFiles(file) : t('all')}
      </Link>
      {positionAilleurs ? null : <PositionDansLaFile place={place} className="ml-auto font-medium text-encre-douce" />}
    </div>
  );
}

/** Le ton de chaque état : il colore le point de la phrase d'état (la table des tons, pas une couleur choisie ici). */
export const TON_DE_L_ETAT: Record<RadarAdvertiserStateKey, StatusTone> = {
  do_not_contact: 'neutral',
  reply_to_read: 'attention',
  consented: 'success',
  follow_up_due: 'attention',
  awaiting: 'info',
  left_to_operator: 'attention',
  to_contact: 'primary',
  idle: 'neutral',
};

const POINT_DU_TON: Record<StatusTone, string> = {
  neutral: 'bg-foreground/35',
  success: 'bg-success',
  attention: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-accent',
  primary: 'bg-primary',
};

export function PointDEtat({ etat }: { readonly etat: RadarAdvertiserStateKey }) {
  const ton = TON_DE_L_ETAT[etat];
  return <span className={cn('size-2.5 flex-none rounded-full', POINT_DU_TON[ton])} data-tone={ton} aria-hidden="true" />;
}

/** La phrase d'état : où en est l'annonceur, depuis quand — les dates sont celles de l'API, jamais calculées ici. */
export function usePhraseDEtat() {
  const t = useTranslations(`${T}.etat`);
  const fmt = useFormatteurs();
  return (annonceur: RadarAdvertiserDetail): string | null => {
    const { state } = annonceur;
    const date = fmt.date(state.since);
    switch (state.key) {
      case 'do_not_contact':
        return null;
      case 'reply_to_read':
      case 'awaiting':
        return t(state.key, { date });
      case 'follow_up_due':
        return t('follow_up_due', { date, contacted: annonceur.listings.filter((a) => a.stage === 'contacted').length });
      case 'consented':
        return state.claim_expires_at
          ? t('consented', { date, until: fmt.date(state.claim_expires_at) })
          : t('consentedNoLink', { date });
      case 'to_contact':
        return t('to_contact', {
          reviewed: annonceur.listings.filter((a) => a.stage === 'reviewed').length,
          sent: annonceur.outreaches.some((m) => m.sent_at !== null) ? 'yes' : 'no',
        });
      default:
        return t(state.key);
    }
  };
}
