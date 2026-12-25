'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  natureDuDossier,
  priseActive,
  type DossierDeModeration,
  type OngletDeModeration,
} from '@/lib/queries/moderation-dossiers';
import { cn } from '@/lib/utils';

import { enRetard, libelleDAge, libelleDeNature, TON_DE_LA_NATURE } from './libelles';
import { Etoiles, Pastille, PrisPar } from './pieces';

interface ListeDeModerationProps {
  readonly onglet: OngletDeModeration;
  readonly dossiers: readonly DossierDeModeration[];
  /** Le dossier affiché (bureau) : la ligne est marquée. */
  readonly choisi: string | null;
  readonly onOuvrir: (cle: string) => void;
  /** Les cases (`super_admin` seul) : absentes pour le `support`, ni grisées ni désactivées. */
  readonly cases: null | {
    readonly cochees: ReadonlySet<string>;
    readonly onCocher: (cles: readonly string[], valeur: boolean) => void;
  };
  readonly page: number;
  readonly dernierePage: number;
  readonly total: number;
  readonly parPage: number;
  readonly onPage: (page: number) => void;
}

/** Les quatre colonnes de la maquette, partagées par l'en-tête et la ligne (bureau) ; la carte de 88 px au téléphone. */
const GRILLE =
  'grid min-w-0 flex-1 items-center gap-x-3 gap-y-1.5 text-left [grid-template-columns:auto_minmax(0,1fr)] md:[grid-template-columns:minmax(0,1fr)_7rem_7.75rem_3.5rem]';

/**
 * TCK-3052 (décision 1a) — **la liste de 40 px groupée par objet** : un dossier par ligne (sujet, source, agence ou
 * auteur, âge du serveur), la prise en charge en pastille, l'ancien en `warning`. Au téléphone, chaque ligne devient
 * une carte de 88 px (objet, source, agence, âge) qu'un toucher ouvre en plein écran.
 */
export function ListeDeModeration({ onglet, dossiers, choisi, onOuvrir, cases, page, dernierePage, total, parPage, onPage }: ListeDeModerationProps) {
  const t = useTranslations('superAdmin.moderation');
  const entetes = `liste.colonnes.${onglet}`;
  const toutCoche = dossiers.length > 0 && cases !== null && dossiers.every((d) => cases.cochees.has(d.key));
  const debut = total === 0 ? 0 : (page - 1) * parPage + 1;
  const fin = Math.min(total, page * parPage);

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-testid="moderation-liste">
      <div className="flex h-[2.5rem] flex-none items-center gap-3 border-b border-border px-4 text-detail font-medium text-muted-foreground max-md:hidden">
        {cases ? (
          <input
            type="checkbox"
            className="size-4 flex-none rounded border-input accent-primary"
            aria-label={t('liste.toutCocher')}
            checked={toutCoche}
            onChange={(e) => cases.onCocher(dossiers.map((d) => d.key), e.target.checked)}
          />
        ) : null}
        <div className={GRILLE} aria-hidden="true">
          <span className="col-span-2 md:col-span-1">{t(`${entetes}.sujet`)}</span>
          <span>{t(`${entetes}.source`)}</span>
          <span>{t(`${entetes}.tiers`)}</span>
          <span className="text-right col-span-2 md:col-span-1">{t(`${entetes}.age`)}</span>
        </div>
      </div>
      <ul aria-label={t('liste.aria')} className="max-md:space-y-2.5 max-md:px-4 max-md:pb-4">
        {dossiers.map((d) => {
          const estChoisi = d.key === choisi;
          const coche = cases?.cochees.has(d.key) ?? false;
          const prise = priseActive(d.claim) ? d.claim : null;
          const sujet = sujetDuDossier(d) ?? t('liste.sansTitre');
          const tiers = d.type === 'review'
            ? (d.review?.author?.name ?? '')
            : (d.agency?.name ?? t('liste.sansAgence'));
          return (
            <li
              key={d.key}
              data-testid={`dossier-${d.key}`}
              data-choisi={estChoisi || undefined}
              className={cn(
                'relative flex items-center gap-3 px-4 text-ui',
                'md:h-[2.5rem] md:border-b md:border-border',
                'max-md:h-[5.5rem] max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card',
                estChoisi && 'md:bg-primary/[0.07] md:font-semibold md:before:absolute md:before:inset-y-0 md:before:left-0 md:before:w-[3px] md:before:bg-primary',
                coche && !estChoisi && 'md:bg-primary/[0.04]',
              )}
            >
              {cases ? (
                <input
                  type="checkbox"
                  className="size-4 flex-none rounded border-input accent-primary max-md:hidden"
                  aria-label={t('liste.cocher', { sujet })}
                  checked={coche}
                  onChange={(e) => cases.onCocher([d.key], e.target.checked)}
                />
              ) : null}
              <button
                type="button"
                onClick={() => onOuvrir(d.key)}
                aria-current={estChoisi ? 'true' : undefined}
                className={cn(GRILLE, 'h-full rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:content-center')}
              >
                <span className="flex min-w-0 items-center gap-2 col-span-2 md:col-span-1 max-md:text-[0.9375rem] max-md:font-semibold">
                  {d.type === 'review' ? <Etoiles note={d.review?.rating ?? null} taille="size-[0.6875rem]" /> : null}
                  <span className="min-w-0 truncate">{sujet}</span>
                  {prise?.by ? <span className="max-md:hidden"><PrisPar nom={prise.by.name} /></span> : null}
                </span>
                <span>
                  <Pastille ton={TON_DE_LA_NATURE[natureDuDossier(d)]}>{libelleDeNature(d, t)}</Pastille>
                </span>
                <span className="min-w-0 truncate text-muted-foreground max-md:text-[0.8125rem]">{tiers}</span>
                <span
                  className={cn(
                    'flex items-center gap-2 tabular-nums col-span-2 md:col-span-1 md:justify-end max-md:text-xs',
                    natureDuDossier(d) !== 'review_hidden' && enRetard(d.age_minutes) ? 'font-semibold text-warning' : 'text-muted-foreground',
                  )}
                >
                  {libelleDAge(d.age_minutes, t)}
                  {prise?.by ? <span className="md:hidden"><PrisPar nom={prise.by.name} /></span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex h-[2.5rem] flex-none items-center gap-2 px-4 text-detail text-muted-foreground">
        <span className="flex-1 tabular-nums" data-testid="moderation-pagination">{t('liste.pagination', { debut, fin, total })}</span>
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md hover:bg-muted disabled:opacity-40 max-md:size-11"
          aria-label={t('liste.pagePrecedente')}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft className="size-[1rem] stroke-2" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md hover:bg-muted disabled:opacity-40 max-md:size-11"
          aria-label={t('liste.pageSuivante')}
          disabled={page >= dernierePage}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight className="size-[1rem] stroke-2" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Le titre d'un dossier : le bien, ou le titre de l'avis entre guillemets. */
export function sujetDuDossier(d: DossierDeModeration): string | null {
  if (d.type === 'review') return d.review?.title ? `« ${d.review.title} »` : null;
  return d.property?.title ?? null;
}
