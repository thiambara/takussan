'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Archive, ArrowUpRight, Lock, X } from 'lucide-react';

import { Geste, LectureIndisponible } from '@/components/admin/super/briques';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { cleDeLaFiche, fetchFicheDuBien, type FicheDuBien as Fiche, type LigneDHistorique } from '@/lib/queries/catalogue-des-biens';
import { cn } from '@/lib/utils';

import { PastillesDeConfiance } from './pieces';

interface FicheDuBienProps {
  readonly id: number;
  readonly onFermer: () => void;
  readonly onRetirer: (fiche: Fiche) => void;
  readonly onArchiver: (fiche: Fiche) => void;
}

/**
 * TCK-3053 — **la fiche latérale** d'un bien du catalogue (420 px dès 1280, panneau superposé en dessous, plein écran
 * au téléphone) : photos, prix, agence, publication, confiance, historique ; « Voir sur le site ↗ » (s'il est en
 * ligne) ; « Ouvrir le dossier de modération ↗ » (s'il a une source ouverte) ; « Retirer du site… », l'unique geste de
 * retrait. Un bien verrouillé dit quand, par qui et pourquoi, et n'offre pas « Retirer du site… » : le verrou se lève
 * par la file de modération (ADR-0043 § 4). Aucun lien vers `/app` (décision 3a).
 */
export function FicheDuBien({ id, onFermer, onRetirer, onArchiver }: FicheDuBienProps) {
  const t = useTranslations('superAdmin.biens.fiche');
  const tTypes = useTranslations('property.types');
  const tPeriodes = useTranslations('property.rentPeriodsShort');
  const tMotifs = useTranslations('common.moderationReasons');
  const fmt = useFormatteurs();
  const lecture = useQuery<{ data: Fiche }, ApiError>({ queryKey: cleDeLaFiche(id), queryFn: () => fetchFicheDuBien(id), staleTime: 15_000 });
  const fiche = lecture.data?.data;

  const entete = (
    <div className="flex h-12 flex-none items-center gap-2 border-b border-border pl-5 pr-2">
      <p className="min-w-0 flex-1 truncate text-ui font-semibold">{t('titre')}</p>
      <Button size="icon-sm" variant="ghost" onClick={onFermer} aria-label={t('fermer')} className="max-md:size-11">
        <X className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );

  if (lecture.isPending) {
    return (
      <div className="flex h-full flex-col" data-testid="fiche-chargement">
        {entete}
        <div className="space-y-3 p-5">
          <Skeleton className="h-[9.375rem] rounded-lg" aria-hidden="true" />
          <Skeleton className="h-5 w-2/3" aria-hidden="true" />
          <Skeleton className="h-4 w-1/3" aria-hidden="true" />
        </div>
      </div>
    );
  }
  if (!fiche) {
    return (
      <div className="flex h-full flex-col">
        {entete}
        <LectureIndisponible className="m-5" onRetry={() => void lecture.refetch()} />
      </div>
    );
  }

  const verrou = fiche.hold;
  const motifDuVerrou = verrou?.reason_code && tMotifs.has(verrou.reason_code) ? tMotifs(verrou.reason_code) : (verrou?.reason ?? '');
  const lieu = [fiche.location.neighborhood, fiche.location.city].filter(Boolean).join(', ');
  const photos = fiche.photos;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="fiche-du-bien">
      {entete}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {photos.length > 0 ? (
          <div className={cn('grid h-[9.375rem] gap-1.5 overflow-hidden rounded-lg', photos.length > 1 && 'grid-cols-[2fr_1fr] grid-rows-2')}>
            {photos.slice(0, 3).map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- conversion publique déjà dimensionnée par l'API (`preview`).
              <img key={src} src={src} alt="" className={cn('size-full rounded-md bg-muted object-cover', i === 0 && photos.length > 1 && 'row-span-2')} />
            ))}
          </div>
        ) : (
          <div className="flex h-24 items-center justify-center rounded-lg bg-muted text-[0.75rem] text-muted-foreground">{t('sansPhoto')}</div>
        )}
        <div>
          <p className="text-[0.75rem] text-muted-foreground">
            {[fiche.reference_number, fiche.type ? (tTypes.has(fiche.type) ? tTypes(fiche.type) : fiche.type) : null, fiche.agency?.name].filter(Boolean).join(' · ')}
          </p>
          <h2 className="mt-0.5 font-display text-lg font-semibold leading-snug tracking-[-0.01em]">{fiche.title}</h2>
          <p className="mt-1 font-display text-base font-semibold tabular-nums">
            {fmt.montant(fiche.price, fiche.currency)}
            {fiche.contract_type === 'rent' && fiche.rent_period ? <span className="text-ui font-medium text-muted-foreground"> /{tPeriodes(fiche.rent_period)}</span> : null}
          </p>
          <p className="text-[0.8125rem] text-muted-foreground">
            {[
              lieu || null,
              verrou?.at
                ? t('retireeDepuis', { date: fmt.jourMois(verrou.at) })
                : fiche.public_slug && fiche.published_at
                  ? t('publieeDepuis', { date: fmt.jourMois(fiche.published_at) })
                  : t('horsLigne'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {verrou ? (
          <div className="rounded-lg border border-destructive/20 bg-destructive/[0.06] px-3 py-2.5 text-[0.8125rem]" data-testid="fiche-verrou">
            <p className="flex items-center gap-2 font-semibold text-destructive">
              <Lock className="size-4 stroke-2" aria-hidden="true" />
              {t('verrouTitre')}
            </p>
            <p className="mt-1 text-encre-douce">
              {verrou.by
                ? t('verrou', { date: verrou.at ? fmt.jourMois(verrou.at) : '—', nom: verrou.by.name, motif: motifDuVerrou })
                : t('verrouSansAuteur', { date: verrou.at ? fmt.jourMois(verrou.at) : '—', motif: motifDuVerrou })}{' '}
              {fiche.agency ? t('verrouAgence', { agence: fiche.agency.name }) : null}
            </p>
          </div>
        ) : (
          <div>
            <h3 className="mb-1.5 text-[0.75rem] font-semibold uppercase tracking-[0.04em] text-muted-foreground">{t('confiance')}</h3>
            <div className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
              <PastillesDeConfiance trust={fiche.trust} />
              {fiche.moderation_key ? (
                <a
                  href={`/super-admin/moderation?${new URLSearchParams({
                    ...(fiche.agency ? { 'filter[agency_id]': String(fiche.agency.id) } : {}),
                    dossier: fiche.moderation_key,
                  }).toString()}`}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                >
                  {t('ouvrirLeDossier')}
                  <ArrowUpRight className="size-3.5 stroke-2" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>
        )}

        <div>
          <h3 className="mb-1.5 text-[0.75rem] font-semibold uppercase tracking-[0.04em] text-muted-foreground">{t('historique')}</h3>
          {fiche.history.length === 0 ? (
            <p className="text-[0.8125rem] text-muted-foreground">{t('historiqueVide')}</p>
          ) : (
            <ol className="space-y-1.5 text-[0.8125rem]" data-testid="fiche-historique">
              {fiche.history.map((e, i) => (
                <li key={`${e.event}-${e.at}-${i}`} className="flex gap-3">
                  <span className="w-[3.25rem] flex-none tabular-nums text-muted-foreground">{fmt.jourMois(e.at)}</span>
                  <PhraseDHistorique ligne={e} />
                </li>
              ))}
            </ol>
          )}
        </div>

        {fiche.public_slug ? (
          <a
            href={`/properties/${fiche.public_slug}`}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-11 items-center gap-1 text-[0.8125rem] font-medium text-primary hover:underline md:min-h-0"
          >
            {t('voirSurLeSite')}
            <ArrowUpRight className="size-3.5 stroke-2" aria-hidden="true" />
          </a>
        ) : null}
      </div>

      <Geste geste={GESTE_SUPER_ADMIN}>
        <div className="flex-none space-y-2 border-t border-border px-5 py-3">
          {verrou ? (
            <p className="text-[0.75rem] leading-snug text-muted-foreground">{t('verrouFile')}</p>
          ) : (
            <div className="flex gap-2">
              <Button variant="destructive" className="flex-1 max-md:h-12" onClick={() => onRetirer(fiche)}>
                <Lock className="size-4 stroke-2" aria-hidden="true" />
                {t('retirer')}
              </Button>
              {fiche.status !== 'archived' ? (
                <Button variant="outline" className="flex-1 max-md:h-12" onClick={() => onArchiver(fiche)}>
                  <Archive className="size-4 stroke-2" aria-hidden="true" />
                  {t('archiver')}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </Geste>
    </div>
  );
}

function PhraseDHistorique({ ligne }: { readonly ligne: LigneDHistorique }) {
  const t = useTranslations('superAdmin.biens.historique');
  const tMotifs = useTranslations('common.moderationReasons');
  const evenement = t.has(`evenements.${ligne.event}`) ? t(`evenements.${ligne.event}`) : ligne.event;
  const qui = ligne.causer ? t('par', { evenement, nom: ligne.causer.name }) : ligne.event === 'report_received' ? t('anonyme', { evenement }) : evenement;
  const code = ligne.reason_code ?? null;
  // TCK-3053 — un signalement reçu et une décision lisent la même table de motifs que la modération (`common.moderationReasons`) :
  // `propertyReport` n'est pas servi à la console.
  const motif = code !== null && tMotifs.has(code) ? tMotifs(code) : null;
  return <span>{motif ? t('avecMotif', { texte: qui, motif }) : qui}</span>;
}
