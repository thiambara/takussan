'use client';

import { useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp, ExternalLink, TriangleAlert } from 'lucide-react';

import { StatusBadge, type StatusTone } from '@/components/console';
import { LienLocalise } from '@/components/shared/LienLocalise';
import { Button } from '@/components/ui/button';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { RadarMatch, RadarMatches, RadarMatchSignal, RadarMatchStrength } from '@/types/radar';

const TON: Record<RadarMatchStrength, StatusTone> = { high: 'danger', medium: 'attention', low: 'neutral' };

/** Un rapprochement de force `medium` ou plus : celui qui mérite qu'on s'arrête avant de valider. */
export const estRapprochementFort = (match: RadarMatch): boolean => match.strength === 'high' || match.strength === 'medium';

/** Au-delà, la liste se replie : un annonceur au gros catalogue rend des dizaines de « même téléphone ». */
export const RAPPROCHEMENTS_VISIBLES = 5;

/**
 * Une annonce cible déjà fermée en doublon : l'API refuse d'en faire une origine (`radar.duplicate.chain`),
 * il faut viser l'annonce dont elle est elle-même le doublon.
 */
export const estDoublonDejaFerme = (match: RadarMatch): boolean =>
  match.kind === 'listing' && match.target.stage === 'duplicate';

/**
 * TCK-3066 (audit 12, chantier D) — l'alerte résumée qui ouvre la colonne droite : « ⚠ 2 ressemblances fortes ·
 * vérifiez avant de valider · Voir ». Elle compte TOUS les rapprochements de force `medium` ou plus (repliés ou non) ;
 * « Voir » déplie la liste DANS l'alerte (la section du bas s'efface alors), « Replier » la rend à sa place. Rien sous
 * le seuil : aucune alerte.
 */
export function AlerteRapprochements({ matches, deplie, onBascule, children }: {
  readonly matches: RadarMatches | undefined;
  readonly deplie: boolean;
  readonly onBascule: () => void;
  readonly children?: ReactNode;
}) {
  const t = useTranslations('superAdmin.pages.radar.listing.fiche.matchesSummary');
  const idListe = useId();
  const forts = (matches?.matches ?? []).filter(estRapprochementFort).length;
  if (forts === 0) return null;
  return (
    <div className="rounded-xl border border-warning/30 bg-warning/[0.07]" data-testid="radar-matches-alerte">
      <div role="alert" className="flex min-h-11 items-center gap-2 px-4 py-2 text-sm">
        <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
        <span className="flex-1">
          <strong className="font-semibold">{t('count', { count: forts })}</strong>{' '}
          <span className="text-encre-douce">{t('hint')}</span>
        </span>
        <button
          type="button"
          aria-expanded={deplie}
          aria-controls={deplie ? idListe : undefined}
          onClick={onBascule}
          className="inline-flex items-center gap-1 rounded-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {deplie ? t('hide') : t('show')}
          {deplie ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
        </button>
      </div>
      {deplie ? <div id={idListe} className="px-3 pb-3">{children}</div> : null}
    </div>
  );
}

interface RadarMatchesPanelProps {
  readonly matches: RadarMatches | undefined;
  readonly chargement: boolean;
  readonly erreur: boolean;
  /** « Doublon de celui-ci » : ouvre le dialogue de doublon prérempli avec ce rapprochement. */
  readonly onDoublon: (match: RadarMatch) => void;
  /** Le geste « doublon » n'est pas permis maintenant (geste en cours, étape). */
  readonly desactive: boolean;
  /** TCK-3066 — fiche close : aucun « Doublon de celui-ci » dans le DOM. */
  readonly sansGeste?: boolean;
}

/**
 * TCK-2387 (ADR-0077 §6), TCK-3066 — la liste des rapprochements de la fiche : les biens et annonces qu'elle ressemble
 * déjà. Pour chacun : la vignette, le titre, le prix et le quartier, les signaux en libellés, la force, le lien, et le
 * geste « doublon de celui-ci ». Aucun rapprochement : une ligne discrète. Pendant le calcul des empreintes de photo, le
 * compteur dit où il en est — le signal photo peut manquer tant qu'il n'est pas fini.
 *
 * Les {@link RAPPROCHEMENTS_VISIBLES} plus forts (la liste arrive triée) s'affichent, le reste se déplie. L'alerte, elle,
 * vit à part ({@link AlerteRapprochements}), en tête de la colonne.
 */
export function RadarMatchesPanel({ matches, chargement, erreur, onDoublon, desactive, sansGeste = false }: RadarMatchesPanelProps) {
  const t = useTranslations('superAdmin.pages.radar.listing.matches');
  const liste = matches?.matches ?? [];
  const [toutes, setToutes] = useState(false);
  const idListe = useId();
  const reste = Math.max(0, liste.length - RAPPROCHEMENTS_VISIBLES);
  const visibles = toutes ? liste : liste.slice(0, RAPPROCHEMENTS_VISIBLES);
  const photos = matches?.photos;

  return (
    <div className="space-y-2" data-testid="radar-matches">
      {photos?.status === 'pending' ? (
        <p className="text-[0.75rem] text-muted-foreground" data-testid="radar-photos-progress">
          {t('photosProgress', { done: photos.done, total: photos.total })}
        </p>
      ) : null}
      {erreur ? (
        <p className="text-sm text-muted-foreground">{t('loadError')}</p>
      ) : chargement ? null : liste.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <>
          <ul id={idListe} className="space-y-2" aria-label={t('heading')}>
            {visibles.map((match) => (
              <CarteRapprochement key={`${match.kind}:${match.id}`} match={match} onDoublon={onDoublon} desactive={desactive} sansGeste={sansGeste} />
            ))}
          </ul>
          {reste > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={toutes}
              aria-controls={idListe}
              onClick={() => setToutes((ouvert) => !ouvert)}
            >
              {toutes ? t('seeLess') : t('seeMore', { count: reste })}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

function CarteRapprochement({ match, onDoublon, desactive, sansGeste }: {
  readonly match: RadarMatch;
  readonly onDoublon: (match: RadarMatch) => void;
  readonly desactive: boolean;
  readonly sansGeste: boolean;
}) {
  const t = useTranslations('superAdmin.pages.radar.listing.matches');
  const tStatut = useTranslations('property.status');
  const tEtapes = useTranslations('superAdmin.pages.radar.stages');
  const fmt = useFormatteurs();
  const bien = match.kind === 'property' ? match.target : null;
  const annonce = match.kind === 'listing' ? match.target : null;
  const target = match.target;
  const dejaDoublon = estDoublonDejaFerme(match);
  const indice = useId();

  const libelleSignal = (signal: RadarMatchSignal): string => {
    if (signal.signal === 'phone') return t('signals.phone');
    if (signal.signal === 'neighborhood_price_bedrooms') return t('signals.neighborhood_price_bedrooms');
    if (signal.signal === 'photo') return t(`signals.photo_${signal.strength}`);
    // TCK-2423 — des vecteurs rapprochent le sens, pas les mots : « presque identique » serait faux pour une reformulation.
    if (signal.signal === 'text' && signal.method === 'embeddings') return t(signal.strength === 'low' ? 'signals.meaning_low' : 'signals.meaning_close');
    // TCK-2392 — le texte n'est jamais un signal fort à lui seul : proche (≥ `radar.similarity.close`) ou ressemblant.
    if (signal.signal === 'text') return t(signal.strength === 'low' ? 'signals.text_low' : 'signals.text_close');
    return signal.signal;
  };

  const titre = target.title || t('untitled');
  const details = [
    target.price == null ? null : fmt.montant(target.price, 'XOF'),
    bien?.bedrooms != null ? t('bedrooms', { count: bien.bedrooms }) : null,
    bien?.neighborhood ?? null,
  ].filter(Boolean).join(' · ');

  const statut = bien
    ? (bien.status && tStatut.has(bien.status) ? tStatut(bien.status) : bien.status)
    : (annonce && tEtapes.has(annonce.stage) ? tEtapes(annonce.stage) : annonce?.stage);

  const lien = match.kind === 'listing' ? (
    <Link
      href={`/super-admin/radar/${match.id}`}
      className="inline-flex items-center gap-1 rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {t('openListing')}
    </Link>
  ) : bien?.is_public && bien.slug ? (
    <LienLocalise
      href={`/properties/${bien.slug}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {t('openPublic')}
      <ExternalLink className="size-3.5" aria-hidden="true" />
    </LienLocalise>
  ) : (
    <Link
      href={`/super-admin/properties?filter[search]=${encodeURIComponent(bien?.reference_number ?? String(match.id))}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {t('openConsole')}
      <ExternalLink className="size-3.5" aria-hidden="true" />
    </Link>
  );

  // TCK-3066 — la carte de la maquette : vignette 84 × 64, nature et force, titre, détails et signaux ; le lien et le
  // geste à droite (empilés sous le contenu au téléphone).
  return (
    <li className="flex flex-wrap gap-3 rounded-lg border bg-card p-3 sm:flex-nowrap" data-testid={`radar-match-${match.kind}-${match.id}`}>
      <div className="h-16 w-21 shrink-0 overflow-hidden rounded-md bg-muted">
        {target.thumbnail_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- vignette d'un bien (conversion publique), d'une capture signée ou d'une photo de site tiers (ADR-0077, décision 10a) : jamais par un loader.
          <img
            src={target.thumbnail_url}
            alt={t('thumbnailAlt', { title: titre })}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="size-full object-cover"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.75rem] text-muted-foreground">
          <span>
            {t(`kinds.${match.kind}`)}
            {statut ? ` · ${statut}` : ''}
            {bien && !bien.is_public ? ` · ${t('notPublic')}` : ''}
          </span>
          <StatusBadge tone={TON[match.strength]} label={t('strengthLabel', { strength: t(`strength.${match.strength}`) })} />
        </p>
        <p className="truncate text-sm font-semibold text-foreground">{titre}</p>
        {details ? <p className="truncate text-[0.75rem] text-muted-foreground">{details}</p> : null}
        <ul className="flex flex-wrap gap-1 pt-0.5" aria-label={t('heading')}>
          {match.signals.map((signal) => (
            <li key={signal.signal} className="rounded bg-muted px-1.5 py-px text-[0.75rem] lg:text-legende text-encre-douce">
              {libelleSignal(signal)}
            </li>
          ))}
        </ul>
        {dejaDoublon && !sansGeste ? <p id={indice} className="text-[0.75rem] text-muted-foreground">{t('duplicateClosedHint')}</p> : null}
      </div>
      <div className="flex w-full flex-row items-center justify-between gap-2 sm:w-auto sm:flex-none sm:flex-col sm:items-end">
        {lien}
        {sansGeste ? null : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={desactive || dejaDoublon}
            aria-describedby={dejaDoublon ? indice : undefined}
            onClick={() => onDoublon(match)}
          >
            {t('duplicateOfThis')}
          </Button>
        )}
      </div>
    </li>
  );
}
