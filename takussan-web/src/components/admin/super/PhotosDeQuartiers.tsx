'use client';

import { useId, useState, type ChangeEvent } from 'react';
import Image from 'next/image';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, ImageOff, ImageUp } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Geste } from '@/components/admin/super/briques';
import { StatusBadge } from '@/components/console/StatusBadge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { referentielsKeys, type EtatDePhoto } from '@/lib/queries/referentiels';
import {
  TYPES_DE_PHOTO,
  envoyerPhoto,
  importerDeWikimedia,
  lienUnsplash,
  lirePropositionsWikimedia,
  photosDeQuartierKeys,
  refusDuFichier,
  retirerPhoto,
} from '@/lib/queries/super-admin-photos-de-quartier';

/** Les codes d'erreur de TCK-2844 (`geo_cover.*`), traduits ici : `messageErreurApi` ne les connaît pas. */
const CODES_DE_PHOTO: Record<string, string> = {
  'geo_cover.not_approved': 'notApproved',
  'geo_cover.attribution_required': 'attributionRequired',
  'geo_cover.source_not_found': 'sourceNotFound',
  'geo_cover.source_unavailable': 'sourceUnavailable',
};

/** L'état de la photo d'un quartier, tel que la fiche le lit (TCK-3056, `GET admin/geo/neighborhoods/{id}`). */
export interface PhotoDeLaFiche {
  readonly state: EtatDePhoto;
  readonly url: string | null;
  readonly added_at: string | null;
}

/**
 * TCK-2844 (ADR-0109), refait par TCK-3057 (décision 4a) — **la photo de tête d'un quartier**, dans sa fiche : la photo
 * telle que la tuile de l'accueil la montre, son état (« Envoyée le 4 nov. », « De Wikimedia », « Aucune »), l'envoi d'un
 * fichier (JPEG, PNG, WebP, 10 Mo), les propositions de Wikimedia Commons (un clic importe), la recherche Unsplash en
 * nouvel onglet et le retrait, confirmé. Chaque écriture est sous le geste du `super_admin` (`<Geste>`), et relit la
 * table ET la fiche (`referentielsKeys.all`) : la colonne Photo suit.
 *
 * ⚠ Aucun `useMemo` / `useCallback` : le React Compiler s'en charge (ADR-0015).
 */
export function PhotoDeTete({
  id,
  nom,
  ville,
  photo,
}: {
  readonly id: number;
  readonly nom: string;
  readonly ville: string;
  readonly photo: PhotoDeLaFiche;
}) {
  const t = useTranslations('superAdmin.photosDeQuartier');
  const tFiche = useTranslations('superAdmin.referentiels.quartiers');
  const tErreurs = useTranslations('superAdmin.photosDeQuartier.errors');
  const messageErreurApi = useMessageErreurApi({ tables: [{ t: tErreurs, codes: CODES_DE_PHOTO }] });
  const fmt = useFormatteurs();
  const queryClient = useQueryClient();
  const idFichier = useId();
  const [propositionsOuvertes, setPropositionsOuvertes] = useState(false);
  const [retraitDemande, setRetraitDemande] = useState(false);
  const [issue, setIssue] = useState<{ readonly ok: boolean; readonly texte: string } | null>(null);

  const messageDe = (erreur: unknown): string => messageErreurApi(erreur, t('errors.generic'));

  const relire = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: referentielsKeys.all }),
      queryClient.invalidateQueries({ queryKey: photosDeQuartierKeys.all }),
    ]);

  const geste = useMutation({
    mutationFn: (g: { type: 'upload'; fichier: File } | { type: 'import'; titre: string } | { type: 'remove' }) => {
      switch (g.type) {
        case 'upload':
          return envoyerPhoto(id, g.fichier).then(() => 'uploaded' as const);
        case 'import':
          return importerDeWikimedia(id, g.titre).then(() => 'imported' as const);
        case 'remove':
          return retirerPhoto(id).then(() => 'removed' as const);
      }
    },
    onMutate: () => setIssue(null),
    onSuccess: (fait) => {
      setIssue({ ok: true, texte: t(`done.${fait}`) });
      setRetraitDemande(false);
      if (fait === 'imported') setPropositionsOuvertes(false);
      return relire();
    },
    onError: (erreur) => setIssue({ ok: false, texte: messageDe(erreur) }),
  });

  const surFichier = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const fichier = input.files?.[0];
    input.value = '';
    if (!fichier) return;
    const refus = refusDuFichier(fichier);
    if (refus) {
      setIssue({ ok: false, texte: t(refus === 'type' ? 'errors.fileType' : 'errors.fileSize') });
      return;
    }
    geste.mutate({ type: 'upload', fichier });
  };

  const occupe = geste.isPending;
  const aUnePhoto = photo.state !== 'none' && photo.url !== null;
  const etat =
    photo.state === 'commons'
      ? tFiche('photo.commons')
      : photo.state === 'uploaded'
        ? photo.added_at
          ? tFiche('photo.uploadedOn', { date: fmt.date(photo.added_at, { day: 'numeric', month: 'short' }) })
          : tFiche('photo.uploaded')
        : tFiche('photo.none');

  return (
    <section aria-label={tFiche('fiche.photo')} className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">{tFiche('fiche.photo')}</h3>
      <div className="flex flex-wrap gap-3">
        <div className="relative h-[6.875rem] w-[11.25rem] flex-none overflow-hidden rounded-lg bg-muted" data-testid="photo-de-tete">
          {aUnePhoto && photo.url ? (
            <Image key={photo.url} src={photo.url} alt={tFiche('photo.alt', { name: nom })} fill sizes="180px" className="object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
              <ImageOff className="size-5" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <StatusBadge tone={photo.state === 'uploaded' ? 'success' : photo.state === 'commons' ? 'info' : 'neutral'} label={etat} data-testid="etat-photo" />
          <Geste geste={GESTE_SUPER_ADMIN}>
            <input
              id={idFichier}
              type="file"
              accept={TYPES_DE_PHOTO.join(',')}
              className="sr-only"
              // Le bouton ci-dessous est l'unique arrêt de tabulation ; le champ reste nommé pour les tests et les lecteurs d'écran.
              tabIndex={-1}
              aria-label={t('uploadLabel', { name: nom })}
              disabled={occupe}
              onChange={surFichier}
            />
            <Button type="button" size="sm" variant="ghost" className="-ml-2" disabled={occupe} onClick={() => document.getElementById(idFichier)?.click()}>
              <ImageUp aria-hidden="true" />
              {aUnePhoto ? tFiche('photo.uploadAnother') : t('upload')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="-ml-2"
              aria-expanded={propositionsOuvertes}
              onClick={() => setPropositionsOuvertes((o) => !o)}
            >
              {t('suggestions.toggle')}
            </Button>
          </Geste>
          <a
            href={lienUnsplash(nom, ville)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ size: 'sm', variant: 'ghost', className: '-ml-2' })}
          >
            {t('unsplash')}
            <ExternalLink aria-hidden="true" className="size-3.5" />
            <span className="sr-only">{t('newTab')}</span>
          </a>
          <Geste geste={GESTE_SUPER_ADMIN}>
            {aUnePhoto && !retraitDemande ? (
              <Button type="button" size="sm" variant="ghost" className="-ml-2 text-destructive" disabled={occupe} onClick={() => setRetraitDemande(true)}>
                {t('remove')}
              </Button>
            ) : null}
          </Geste>
        </div>
      </div>

      {retraitDemande ? (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <div role="group" aria-label={t('removeConfirmTitle')} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
            <p className="text-sm text-foreground">{t('removeConfirm', { name: nom })}</p>
            <Button type="button" size="sm" variant="destructive" disabled={occupe} onClick={() => geste.mutate({ type: 'remove' })}>
              {t('removeConfirmAction')}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setRetraitDemande(false)}>
              {t('cancel')}
            </Button>
          </div>
        </Geste>
      ) : null}

      {issue ? (
        <p role={issue.ok ? 'status' : 'alert'} className={issue.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
          {issue.texte}
        </p>
      ) : null}

      {propositionsOuvertes ? (
        <PropositionsWikimedia id={id} occupe={occupe} importer={(titre) => geste.mutate({ type: 'import', titre })} />
      ) : null}
    </section>
  );
}

function PropositionsWikimedia({
  id,
  occupe,
  importer,
}: {
  readonly id: number;
  readonly occupe: boolean;
  readonly importer: (titre: string) => void;
}) {
  const t = useTranslations('superAdmin.photosDeQuartier.suggestions');
  const propositions = useQuery({
    queryKey: photosDeQuartierKeys.propositions(id),
    queryFn: () => lirePropositionsWikimedia(id),
  });

  if (propositions.isLoading) return <p className="text-sm text-muted-foreground" role="status">{t('loading')}</p>;
  if (propositions.isError) return <p className="text-sm text-destructive" role="alert">{t('error')}</p>;

  const donnees = propositions.data;
  if (!donnees || donnees.indisponible || donnees.data.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <ImageOff aria-hidden="true" className="size-4" />
        {donnees?.indisponible ? t('unavailable') : t('empty')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {donnees.data.map((p) => (
          <li key={p.title}>
            <button
              type="button"
              disabled={occupe}
              aria-label={t('import', { title: p.title.replace(/^File:/, '') })}
              onClick={() => importer(p.title)}
              className="relative block aspect-square w-full overflow-hidden rounded-lg bg-muted ring-1 ring-border transition-[box-shadow,opacity] hover:ring-2 hover:ring-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {/* Vignette déjà réduite par Commons, hors du seau public : rendue telle quelle. */}
              <Image src={p.thumb_url} alt="" fill unoptimized sizes="160px" className="object-cover object-center" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
