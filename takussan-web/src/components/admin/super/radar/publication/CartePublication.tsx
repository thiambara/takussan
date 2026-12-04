'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Check, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import type { RadarPublicationListing } from '@/types/radar';
import { useLibelleCodePublication } from '../annonceur/useMessageEchecAnnonceur';
import { ActionsDeLaReserve, PhotosReserve } from './PhotosReserve';

interface CartePublicationProps {
  readonly annonce: RadarPublicationListing;
  readonly cochee: boolean;
  readonly desactive: boolean;
  readonly onBascule: () => void;
  readonly onRetirerPhoto: (mediaId: number) => void;
  readonly onDeposerPhotos: (fichiers: readonly File[]) => void;
  readonly onRecupererPhotos: () => void;
}

/** TCK-3068 — un point de la liste de contrôle : tenu (✓, vert) ou à faire (⚠, ambre — jamais rouge), avec son remède. */
interface PointDeControle {
  readonly cle: string;
  readonly tenu: boolean;
  readonly libelle: string;
  /** Le pourquoi, dit par le code de l'API quand c'est un blocage. */
  readonly detail?: string;
  readonly remede?: ReactNode;
}

function Point({ point }: { readonly point: PointDeControle }) {
  return (
    <li
      // TCK-3068 — au téléphone (maquette `PublicationTelephone`), la carte ne dit que ce qui reste à faire : un point tenu
      // (sans geste, par construction) se résume dans l'état de la carte (« Prête »).
      className={cn('flex items-start gap-2.5 rounded-md px-2 py-1.5 text-sm', !point.tenu && 'bg-warning/[0.08]', point.tenu && 'max-md:hidden')}
      data-testid={`radar-publication-point-${point.cle}`}
      data-tenu={point.tenu ? 'oui' : 'non'}
    >
      <span
        className={cn(
          'mt-px inline-flex size-[1.125rem] flex-none items-center justify-center rounded-full',
          point.tenu ? 'bg-success/15 text-success' : 'bg-warning/20 text-warning',
        )}
      >
        {point.tenu
          ? <Check className="size-3" strokeWidth={3} aria-hidden="true" />
          : <TriangleAlert className="size-3" strokeWidth={2.5} aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('text-foreground', !point.tenu && 'font-medium')}>{point.libelle}</p>
        {point.detail ? <p className="mt-0.5 text-detail text-muted-foreground">{point.detail}</p> : null}
        {point.remede ? <div className="mt-1.5">{point.remede}</div> : null}
      </div>
    </li>
  );
}

/**
 * TCK-2389 — une annonce couverte par un accord : de quoi la reconnaître (titre, prix, quartier), ses photos (la réserve),
 * et ce qui l'alerte — un rapprochement ou un doublon (à regarder AVANT de publier). Une annonce bloquée ne se coche pas :
 * l'API la refuserait.
 *
 * TCK-3068 (audit 12, chantier F, maquette `console-f12-publication` a) — les blocages deviennent **une liste de contrôle**,
 * en tâches et non en erreurs : ✓ champs requis · ✓ quartier rattaché · ✓ photos, chaque point non tenu en ambre avec son
 * remède — « Récupérer les photos de la source », « Déposer des photos » (les gestes de la réserve, déplacés dans le point),
 * « Corriger sur la fiche › » (`/super-admin/radar/{id}`). Les points ne se déduisent que de ce que l'aperçu rend
 * (`blocking`, `neighborhood_id`, `photos`, `photo_preparation`).
 */
export function CartePublication({
  annonce,
  cochee,
  desactive,
  onBascule,
  onRetirerPhoto,
  onDeposerPhotos,
  onRecupererPhotos,
}: CartePublicationProps) {
  const t = useTranslations('superAdmin.pages.radar.publication.listings');
  const fmt = useFormatteurs();
  const tBlocage = useTranslations('superAdmin.pages.radar.publication.listings.blocking');
  const tControle = useTranslations('superAdmin.pages.radar.publication.listings.checklist');
  const libelleDuCode = useLibelleCodePublication();
  const bloquee = annonce.blocking.length > 0;
  const idCase = `radar-publication-annonce-${annonce.id}`;

  // Une carte ne parle que d'UNE annonce : « Cette annonce… », pas le « Une annonce… » du refus d'un envoi qui en porte plusieurs.
  // Sans photo à la source, rien à « récupérer » : le texte ne propose que le dépôt.
  const sansPhotoSource = annonce.photo_preparation.total === 0;
  const libelle = (code: string): string => {
    switch (code) {
      case 'radar.publish.no_photo': return tBlocage(sansPhotoSource ? 'noPhotoNoSource' : 'noPhoto');
      case 'radar.publish.photos_pending': return tBlocage('photosPending');
      case 'radar.publish.missing_field': return tBlocage('missingField');
      default: return libelleDuCode(code);
    }
  };

  const rapprochements = annonce.matches.map((match) =>
    match.kind === 'property' ? t('matchProperty', { id: match.id }) : t('matchListing', { id: match.id }));
  const doublons = [
    annonce.duplicate_of_listing_id !== null ? t('duplicateOfListing', { id: annonce.duplicate_of_listing_id }) : null,
    annonce.duplicate_of_property_id !== null ? t('duplicateOfProperty', { id: annonce.duplicate_of_property_id }) : null,
  ].filter((texte): texte is string => texte !== null);

  // TCK-3068 — la liste de contrôle. Les photos tiennent quand la réserve en porte une au moins et que rien ne se prépare.
  const MANQUE = 'radar.publish.missing_field';
  const SANS_PHOTO = 'radar.publish.no_photo';
  const EN_PREPARATION = 'radar.publish.photos_pending';
  const preparation = annonce.photo_preparation;
  const photosEnCours = annonce.blocking.includes(EN_PREPARATION) || preparation.status === 'pending';
  const photosTenues = annonce.photos.length > 0 && !photosEnCours && !annonce.blocking.includes(SANS_PHOTO);
  const actions = (
    <ActionsDeLaReserve annonce={annonce} desactive={desactive} onDeposer={onDeposerPhotos} onRecuperer={onRecupererPhotos} />
  );
  const points: PointDeControle[] = [
    annonce.blocking.includes(MANQUE)
      ? { cle: `champs-${annonce.id}`, tenu: false, libelle: tControle('fieldsMissing'), detail: libelle(MANQUE) }
      : { cle: `champs-${annonce.id}`, tenu: true, libelle: tControle('fields') },
    annonce.neighborhood_id !== null
      ? { cle: `quartier-${annonce.id}`, tenu: true, libelle: tControle('neighborhood', { name: annonce.neighborhood ?? '' }) }
      : { cle: `quartier-${annonce.id}`, tenu: false, libelle: tControle('neighborhoodMissing') },
    photosTenues
      ? { cle: `photos-${annonce.id}`, tenu: true, libelle: tControle('photos', { count: annonce.photos.length }) }
      : {
        cle: `photos-${annonce.id}`,
        tenu: false,
        libelle: photosEnCours
          ? tControle('photosPending', { done: preparation.done, total: preparation.total })
          : tControle('photosNone', { count: annonce.photos.length }),
        detail: annonce.blocking.includes(EN_PREPARATION) ? libelle(EN_PREPARATION) : annonce.blocking.includes(SANS_PHOTO) ? libelle(SANS_PHOTO) : undefined,
        remede: actions,
      },
    // Tout autre code qui bloque CETTE annonce : un point à faire, dit par son code.
    ...annonce.blocking
      .filter((code) => code !== MANQUE && code !== SANS_PHOTO && code !== EN_PREPARATION)
      .map((code) => ({ cle: `${code}-${annonce.id}`, tenu: false, libelle: libelle(code) })),
  ];
  const aFaire = points.filter((p) => !p.tenu).length;

  return (
    <li
      className={cn('rounded-xl border bg-card', cochee ? 'border-primary/40' : 'border-border', bloquee && 'bg-muted/40')}
      data-testid={`radar-publication-carte-${annonce.id}`}
    >
      {/* TCK-3068 — au téléphone, la carte se resserre (12 px de retrait, maquette `PublicationTelephone`). */}
      <div className="flex flex-wrap items-start gap-3 border-b border-border p-4 max-md:gap-y-1 max-md:border-b-0 max-md:p-3">
        <input
          id={idCase}
          type="checkbox"
          className="mt-1 size-4 accent-primary disabled:cursor-not-allowed"
          checked={cochee}
          disabled={bloquee || desactive}
          aria-label={t('select', { id: annonce.id })}
          onChange={onBascule}
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[0.9375rem] font-semibold text-foreground">
            {annonce.title || t('untitled')}
            {annonce.title_built ? (
              <span
                className="ml-2 inline-block rounded-full border px-2 py-0.5 align-middle text-detail font-normal text-muted-foreground"
                data-testid={`radar-publication-titre-construit-${annonce.id}`}
              >
                {t('titleBuilt')}
              </span>
            ) : null}
          </p>
          {annonce.title_built ? <p className="text-detail text-muted-foreground">{t('titleBuiltHint')}</p> : null}
          <p className="text-sm text-muted-foreground">
            {[annonce.price === null ? null : fmt.montant(annonce.price, 'XOF'), annonce.neighborhood]
              .filter(Boolean)
              .join(' · ')}
            {' · '}
            <Link
              href={`/super-admin/radar/${annonce.id}`}
              aria-label={t('open', { id: annonce.id })}
              className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t('number', { id: annonce.id })}
            </Link>
          </p>
        </div>
        <span
          // TCK-3068 — au téléphone, l'état passe sous le titre, en 14 px (« Prête · 4 photos » de la maquette).
          className={cn('flex-none text-detail font-medium max-md:order-last max-md:basis-full max-md:pl-7 max-md:text-onglet max-md:font-normal', aFaire === 0 ? 'text-success' : 'text-warning')}
          data-testid={`radar-publication-etat-${annonce.id}`}
        >
          {aFaire === 0 ? tControle('ready') : tControle('toDo', { count: aFaire })}
        </span>
      </div>

      <div className="grid gap-4 p-4 max-md:gap-3 max-md:p-3 max-md:pt-0 max-md:pl-10 md:grid-cols-2">
        <div className="space-y-1">
          <ul className="space-y-1" aria-label={tControle('aria', { id: annonce.id })} data-testid={`radar-publication-controles-${annonce.id}`}>
            {points.map((point) => <Point key={point.cle} point={point} />)}
          </ul>
          {aFaire > 0 ? (
            <Link
              href={`/super-admin/radar/${annonce.id}`}
              className="ml-8 inline-block rounded-sm pt-1 text-detail font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              data-testid={`radar-publication-corriger-${annonce.id}`}
            >
              {tControle('fix')}
            </Link>
          ) : null}
        </div>

        <div className="min-w-0 space-y-3">
          {rapprochements.length > 0 || doublons.length > 0 ? (
            <div
              className="flex items-start gap-2 rounded-md border border-warning/60 bg-warning/5 p-2 text-detail text-foreground"
              data-testid={`radar-publication-alerte-${annonce.id}`}
            >
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                {rapprochements.length > 0 ? <p>{t('matches', { list: rapprochements.join(', ') })}</p> : null}
                {doublons.map((doublon) => <p key={doublon}>{doublon}</p>)}
              </div>
            </div>
          ) : null}

          <PhotosReserve
            annonce={annonce}
            desactive={desactive}
            onRetirer={onRetirerPhoto}
            onDeposer={onDeposerPhotos}
            onRecuperer={onRecupererPhotos}
            avecActions={photosTenues}
          />
        </div>
      </div>
    </li>
  );
}
