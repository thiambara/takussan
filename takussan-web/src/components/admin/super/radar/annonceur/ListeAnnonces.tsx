'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { StatusBadge } from '@/components/console';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { RADAR_OUTREACH_MAX_LISTINGS, type RadarAdvertiserListing, type RadarOutreach } from '@/types/radar';
import { MOTIF_LAISSEE_REPLI, MOTIFS_RADAR } from '../codes-radar';
import { raisonNonCochable } from './annonces';

interface ListeAnnoncesProps {
  readonly annonces: readonly RadarAdvertiserListing[];
  readonly messages: readonly RadarOutreach[];
  readonly selection: ReadonlySet<number>;
  readonly onBascule: (id: number) => void;
  /** Pas de prise en charge, STOP, ou geste en vol : on regarde, on ne coche pas. */
  readonly desactive: boolean;
}

/**
 * TCK-2388 — les annonces de l'annonceur, à cocher pour le prochain message. Une annonce qui ne se coche pas dit
 * pourquoi (déjà couverte, pas relue, close, en attente d'une réponse) ; le plafond d'un message est celui de l'API.
 */
export function ListeAnnonces({ annonces, messages, selection, onBascule, desactive }: ListeAnnoncesProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.listings');
  const tRadar = useTranslations('superAdmin.pages.radar');
  const fmt = useFormatteurs();
  const pleine = selection.size >= RADAR_OUTREACH_MAX_LISTINGS;

  return (
    <section aria-label={t('heading')} className="max-md:space-y-1" data-testid="radar-annonceur-annonces">
      {/* TCK-3062 — au bureau (maquette `ListeAnnonces`), une barre de titre de 44 px et des lignes séparées d'un filet ; au
          téléphone (`ReponseTelephone`, « Annonce couverte ») : libellé de 12 px, lignes sans cadre. */}
      <h2 className="flex min-h-11 items-center border-b border-border px-4 text-onglet font-semibold text-foreground lg:min-h-[2.75rem] max-md:block max-md:min-h-0 max-md:border-0 max-md:px-0 max-md:text-detail max-md:text-muted-foreground">{t('headingCount', { count: annonces.length })}</h2>
      {annonces.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground max-md:p-0">{t('none')}</p>
      ) : (
        <ul className="divide-y divide-border px-4 py-1.5 max-md:space-y-2 max-md:divide-y-0 max-md:p-0" aria-label={t('tableCaption')}>
          {annonces.map((annonce) => {
            const raison = raisonNonCochable(annonce, messages);
            const coche = selection.has(annonce.id);
            const bloque = desactive || raison !== null || (pleine && !coche);
            return (
              <li
                key={annonce.id}
                className="flex flex-wrap items-start gap-3 py-2.5 max-md:py-1"
              >
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-primary disabled:cursor-not-allowed"
                  checked={coche}
                  disabled={bloque}
                  aria-label={t('select', { id: annonce.id })}
                  onChange={() => onBascule(annonce.id)}
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-ui font-medium text-foreground max-md:text-corps">{annonce.title || t('untitled')}</p>
                  <p className="text-detail text-muted-foreground max-md:text-ui">
                    {[
                      annonce.price === null ? null : fmt.montant(annonce.price, 'XOF'),
                      annonce.neighborhood,
                    ].filter(Boolean).join(' · ')}
                  </p>
                  {raison !== null ? <p className="text-detail text-muted-foreground">{t(`why.${raison}`)}</p> : null}
                  {/* TCK-2413 — réclamée, laissée par la publication automatique : la raison, pour la reprendre, et quand elle
                      s'efface si personne ne la publie (ADR-0077 §9). Un code inconnu prend le repli, le code reste au survol. */}
                  {annonce.stage === 'consented' && annonce.stage_reason ? (
                    <>
                      <p className="text-detail font-medium text-foreground" title={annonce.stage_reason} data-testid={`radar-annonce-laissee-${annonce.id}`}>
                        {tRadar(`reasons.${MOTIFS_RADAR[annonce.stage_reason] ?? MOTIF_LAISSEE_REPLI}`)}
                      </p>
                      {annonce.purge_at ? (
                        <p className="text-detail text-muted-foreground" data-testid={`radar-annonce-purge-${annonce.id}`}>
                          {t('purgeOn', { date: fmt.date(annonce.purge_at) })}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                </div>
                <StatusBadge tone="neutral" label={tRadar(`stages.${annonce.stage}`)} />
                <Link
                  href={`/super-admin/radar/${annonce.id}`}
                  aria-label={t('open', { id: annonce.id })}
                  className="rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {t('number', { id: annonce.id })}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {pleine ? <p className="px-4 pb-3 text-detail text-muted-foreground max-md:p-0">{t('limit', { max: RADAR_OUTREACH_MAX_LISTINGS })}</p> : null}
    </section>
  );
}
