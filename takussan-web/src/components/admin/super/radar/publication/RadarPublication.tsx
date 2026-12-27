'use client';

import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { PageHeader } from '@/components/console';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCleIdempotence } from '@/hooks/useCleIdempotence';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError, codeMetierDe } from '@/lib/api';
import {
  deleteRadarListingPhoto,
  fetchRadarAdvertiser,
  fetchRadarPublicationPreview,
  publishRadarAdvertiser,
  publishRadarAdvertiserUnderMandate,
  radarKeys,
  RADAR_POLL_MS,
  refetchRadarListingPhotos,
  uploadRadarListingPhotos,
} from '@/lib/queries/radar';
import {
  RADAR_PHOTOS_PAR_ENVOI_MAX,
  type RadarAdvertiserResponse,
  type RadarClaim,
  type RadarPublication as RadarPublicationResultat,
  type RadarPublicationPreviewResponse,
  type RadarPublicationResponse,
} from '@/types/radar';
import { BandeauPriseEnCharge } from '../annonceur/BandeauPriseEnCharge';
import { useGestesDePrise } from '../annonceur/useGestesDePrise';
import { useLibelleCodePublication, useMessageEchecAnnonceur } from '../annonceur/useMessageEchecAnnonceur';
import { usePriseEnCharge } from '../annonceur/usePriseEnCharge';
import { CartePublication } from './CartePublication';
import { CODES_SANS_SECOND_MESSAGE } from './codes-publication';
import { CompteACreer } from './CompteACreer';
import { DejaPubliees } from './DejaPubliees';
import { ConfirmerPublication } from './ConfirmerPublication';
import { PublierSousMandat } from './PublierSousMandat';
import {
  annoncesCochees,
  CODE_EN_COURS,
  depasseLesPlaces,
  depassePlafondDePhotos,
  estCochee,
  preparationEnCours,
  publicationFermee,
  rejouerSiEnCours,
  resumeDeLaPublication,
  type ChoixAnnonces,
} from './publication';
import { RecapitulatifPublication } from './RecapitulatifPublication';

interface RadarPublicationProps {
  readonly id: number;
}

/** Déposer plus de photos que l'API n'en accepte par envoi : elles partent en lots successifs. */
function parLots<T>(elements: readonly T[], taille: number): T[][] {
  const lots: T[][] = [];
  for (let i = 0; i < elements.length; i += taille) lots.push(elements.slice(i, i + taille));
  return lots;
}

/** Le refus qui dit que la prise n'est plus tenue : on la reprend sur place, puis on rejoue le geste. */
const PRISE_REQUISE = 'radar.advertiser.claim_required';

interface ApercuChargeProps {
  readonly id: number;
  readonly apercu: RadarPublicationPreviewResponse['data'];
  /** La prise en charge de l'annonceur, lue sur sa fiche : chaque geste de cet écran en exige une tenue par l'opérateur. */
  readonly claim: RadarClaim | null;
}

function ApercuCharge({ id, apercu, claim }: ApercuChargeProps) {
  const t = useTranslations('superAdmin.pages.radar.publication');
  const queryClient = useQueryClient();
  const messageEchec = useMessageEchecAnnonceur();
  const libelle = useLibelleCodePublication();
  const idempotence = useCleIdempotence();
  // TCK-2394 — la publication sous mandat est un autre geste : sa propre clé, pour qu'un réessai ne rejoue pas l'autre.
  const idempotenceMandat = useCleIdempotence();

  const [choix, setChoix] = useState<ChoixAnnonces>({});
  const [erreur, setErreur] = useState<unknown>(null);
  /** La confirmation ouverte : publier pour son compte, ou sous mandat Takussan (TCK-2394). */
  const [confirmation, setConfirmation] = useState<'compte' | 'mandat' | null>(null);
  const [erreurPublication, setErreurPublication] = useState<unknown>(null);
  const [resultat, setResultat] = useState<RadarPublicationResultat | null>(null);

  const relire = () => queryClient.invalidateQueries({ queryKey: radarKeys.publication(id) });
  // Un refus 409/422 dit que l'aperçu n'est plus ce que l'écran croit (accord révoqué, annonce changée d'étape) : il se relit.
  // Sauf `idempotency.in_progress` : l'envoi tourne encore, et relu, l'aperçu ne montrerait plus les biens qu'il vient de publier.
  const relireSurRefus = (e: unknown) => {
    if (codeMetierDe(e) === CODE_EN_COURS) return;
    if (e instanceof ApiError && (e.status === 409 || e.status === 422)) void relire();
  };
  const surEchec = (e: unknown) => {
    setErreur(e);
    relireSurRefus(e);
  };

  // TCK-2389 — la prise en charge se tient sur cet écran comme sur la fiche (mêmes gestes, même renouvellement) : sans
  // elle, le dépôt, le retrait, la relance et « Publier » rendent tous 409 `radar.advertiser.claim_required`.
  const { prise, renouvellement, restitution } = useGestesDePrise(id, surEchec);
  usePriseEnCharge({ claim, renouveler: () => renouvellement.mutate() });
  const mienne = claim?.mine === true;
  // TCK-3068 — la garde de page écarte déjà qui ne porte pas `platform.radar.publish` ; si le geste est retiré en cours de
  // route, les écritures de l'écran se ferment (l'API refuserait : 403).
  const peutPublier = usePeutAgir('platform.radar.publish');
  const stoppe = apercu.advertiser.do_not_contact_at !== null;
  // TCK-2394 (ADR-0079) — publié sous mandat, sans compte : le second message ne promet aucune activation. TCK-2421 : repris
  // par l'annonceur, il ne l'est plus (la même règle que `RadarAdvertiser::underMandate()`).
  const sousMandat = apercu.advertiser.mandate_at !== null && apercu.advertiser.mandate_taken_back_at === null;
  // Ce que l'API refuse de composer en 422 pour l'environnement : le second message promet l'activation par SMS.
  const messageRefuse = !sousMandat && apercu.blocking.some((code) => CODES_SANS_SECOND_MESSAGE.has(code));
  /** Une prise expirée entre deux lectures : le refus se rattrape ici (on reprend, on rejoue) au lieu d'envoyer à la fiche. */
  const avecPrise = async <T,>(appel: () => Promise<T>): Promise<T> => {
    try {
      return await appel();
    } catch (e) {
      if (codeMetierDe(e) !== PRISE_REQUISE) throw e;
      await prise.mutateAsync();
      return appel();
    }
  };

  const retrait = useMutation<void, ApiError, { annonce: number; media: number }>({
    mutationFn: ({ annonce, media }) => avecPrise(() => deleteRadarListingPhoto(annonce, media)),
    onSuccess: relire,
    onError: surEchec,
  });
  const depot = useMutation<void, ApiError, { annonce: number; fichiers: readonly File[] }>({
    mutationFn: async ({ annonce, fichiers }) => {
      for (const lot of parLots(fichiers, RADAR_PHOTOS_PAR_ENVOI_MAX)) await avecPrise(() => uploadRadarListingPhotos(annonce, lot));
    },
    // Un lot déjà rangé reste rangé même si le suivant échoue : l'aperçu se relit dans les deux cas.
    onSettled: relire,
    onError: surEchec,
  });
  const relance = useMutation<unknown, ApiError, number>({
    mutationFn: (annonce) => avecPrise(() => refetchRadarListingPhotos(annonce)),
    onSuccess: relire,
    onError: surEchec,
  });
  const publication = useMutation<RadarPublicationResponse, ApiError, readonly number[]>({
    // Une clé d'idempotence par ouverture de la confirmation : la même sur réessai (ADR-0072), renouvelée au succès
    // ou si la saisie a changé depuis un premier envoi arrivé (422 `idempotency.key_reused`).
    mutationFn: (ids) => avecPrise(() => rejouerSiEnCours(() => publishRadarAdvertiser(id, ids, idempotence.cle()))),
    onSuccess: (reponse) => {
      idempotence.apres({ ok: true });
      setConfirmation(null);
      setErreurPublication(null);
      setResultat(reponse.data);
      void queryClient.invalidateQueries({ queryKey: radarKeys.advertiser(id) });
      return relire();
    },
    onError: (e) => {
      idempotence.apres({ ok: false, code: codeMetierDe(e) });
      setErreurPublication(e);
      relireSurRefus(e);
    },
  });
  const publicationMandat = useMutation<RadarPublicationResponse, ApiError, readonly number[]>({
    mutationFn: (ids) => avecPrise(() => rejouerSiEnCours(() => publishRadarAdvertiserUnderMandate(id, ids, idempotenceMandat.cle()))),
    onSuccess: (reponse) => {
      idempotenceMandat.apres({ ok: true });
      setConfirmation(null);
      setErreurPublication(null);
      setResultat(reponse.data);
      void queryClient.invalidateQueries({ queryKey: radarKeys.advertiser(id) });
      return relire();
    },
    onError: (e) => {
      idempotenceMandat.apres({ ok: false, code: codeMetierDe(e) });
      setErreurPublication(e);
      relireSurRefus(e);
    },
  });

  const enCours = retrait.isPending || depot.isPending || relance.isPending || publication.isPending || publicationMandat.isPending
    || prise.isPending || restitution.isPending;
  // Sans prise à soi, ou sous STOP : on regarde, on ne touche à rien.
  const gestesFermes = enCours || !mienne || stoppe || !peutPublier;

  if (resultat !== null) {
    // TCK-3068 — « Reste à faire » : les annonces de l'aperçu (relu après la publication) que celle-ci n'a pas publiées.
    const publiees = new Set(resultat.properties.map((bien) => bien.radar_listing_id));
    const reste = apercu.listings.filter((annonce) => !publiees.has(annonce.id));
    return <RecapitulatifPublication advertiserId={id} publication={resultat} reste={reste} />;
  }

  const fermee = publicationFermee(apercu);
  // TCK-2394 — un blocage du compte (numéro inscrit, connexion par téléphone éteinte, déjà sous mandat) n'empêche pas de
  // cocher si le mandat reste ouvert : c'est précisément le cas où il sert.
  const mandatOuvert = apercu.mandate.enabled && apercu.mandate.blocking.length === 0;
  const cochageFerme = fermee && !mandatOuvert;
  const cochees = annoncesCochees(apercu.listings, choix);
  const pretes = apercu.listings.filter((annonce) => annonce.blocking.length === 0).length;
  const restantes = apercu.listings.length - pretes;
  const resume = resumeDeLaPublication(apercu, choix);
  const nom = apercu.advertiser.display_name || null;
  // Le plafond de photos d'UNE publication : au-delà l'API refuse (422), l'écran ne laisse pas confirmer.
  const tropDePhotos = depassePlafondDePhotos(resume, apercu);
  // TCK-3295 — chaque espace a son quota : celui de l'annonceur ne ferme pas le mandat, ni l'inverse.
  const placesDuCompte = apercu.account.listings_remaining;
  const tropPourLeCompte = depasseLesPlaces(resume, placesDuCompte);

  const lancer = (geste: () => void) => {
    setErreur(null);
    geste();
  };
  const bascule = (annonceId: number) => {
    const annonce = apercu.listings.find((a) => a.id === annonceId);
    if (!annonce) return;
    setChoix((courant) => ({ ...courant, [annonceId]: !estCochee(annonce, courant) }));
  };

  return (
    // TCK-3068 — au téléphone (maquette `PublicationTelephone`) : cartes serrées à 12 px, et la place de la barre « Publier »
    // posée en bas de l'écran.
    <div className="space-y-6 max-md:space-y-3 max-md:pb-32" data-testid="radar-publication">

      {apercu.blocking.length > 0 ? (
        <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="radar-publication-blocage">
          <p className="font-medium">{mandatOuvert ? t('blocking.headingAccount') : t('blocking.heading')}</p>
          <ul className="list-inside list-disc">
            {apercu.blocking.map((code) => <li key={code}>{libelle(code)}</li>)}
          </ul>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="radar-publication-erreur">
          {messageEchec(erreur)}
        </p>
      ) : null}

      <BandeauPriseEnCharge
        claim={claim}
        prendreFerme={stoppe || enCours}
        rendreFerme={enCours || renouvellement.isPending}
        enPrise={prise.isPending}
        enRestitution={restitution.isPending}
        texteLibre={t('claimNone')}
        onPrendre={() => lancer(() => prise.mutate())}
        onRendre={() => lancer(() => restitution.mutate())}
      />

      <CompteACreer nom={nom} compte={apercu.account} />

      <section aria-label={t('listings.heading')} className="space-y-3" data-testid="radar-publication-annonces">
        <h2 className="font-display text-base font-semibold text-foreground">
          {t('listings.heading')}
          {/* TCK-3068 — « · 1 prête sur 2 » : une annonce est prête quand rien ne la bloque. */}
          {apercu.listings.length > 0 ? (
            <span className="font-sans text-sm font-normal text-muted-foreground" data-testid="radar-publication-pretes">
              {' · '}
              {t('listings.ready', { ready: pretes, count: apercu.listings.length })}
            </span>
          ) : null}
        </h2>
        {apercu.listings.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('listings.none')}</p>
        ) : (
          <ul className="space-y-3">
            {apercu.listings.map((annonce) => (
              <CartePublication
                key={annonce.id}
                annonce={annonce}
                cochee={estCochee(annonce, choix)}
                desactive={gestesFermes || cochageFerme}
                onBascule={() => bascule(annonce.id)}
                onRetirerPhoto={(media) => lancer(() => retrait.mutate({ annonce: annonce.id, media }))}
                onDeposerPhotos={(fichiers) => lancer(() => depot.mutate({ annonce: annonce.id, fichiers }))}
                onRecupererPhotos={() => lancer(() => relance.mutate(annonce.id))}
              />
            ))}
          </ul>
        )}
      </section>

      {/* TCK-3068 — au téléphone, la barre « Publier » est celle du bas de l'écran, au-dessus des onglets de la coque : le
          bouton y prend la largeur (le résumé reste aux lecteurs d'écran ; les avertissements restent visibles). */}
      {/* Clôture du 2026-12-04 — au téléphone, la barre « Publier » se pose au-dessus des onglets QUAND la coque les
          porte (`data-barre-onglets`) ; sous l'en-tête de détail, ils sont effacés : elle tombe au bas de l'écran (maquette
          `PublicationTelephone`), au lieu de flotter à 64 px du bas sur du contenu. */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-border bg-background py-3 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:in-data-barre-onglets:bottom-[var(--barre-onglets-hauteur)] max-md:gap-2 max-md:bg-card max-md:px-4">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground max-md:sr-only" data-testid="radar-publication-barre">
          {t('checkedSummary', { count: cochees.length })}
          {restantes > 0 ? ` · ${t('waitingSummary', { count: restantes })}` : ''}
        </p>
        <Button type="button" className="max-md:h-11 max-md:w-full" disabled={gestesFermes || fermee || cochees.length === 0 || tropDePhotos || tropPourLeCompte} onClick={() => { setErreurPublication(null); setConfirmation('compte'); }}>
          {t('publish', { count: cochees.length })}
        </Button>
        {cochees.length === 0 && !cochageFerme ? <p className="text-detail text-muted-foreground">{t('nothingChecked')}</p> : null}
        {tropDePhotos ? (
          <p className="text-detail text-destructive" data-testid="radar-publication-plafond">
            {t('overPhotoLimit', { count: resume.photos, max: apercu.max_photos })}
          </p>
        ) : null}
        {!fermee && tropPourLeCompte ? (
          <p className="text-detail text-destructive" data-testid="radar-publication-places">
            {t('overPlaces', { count: resume.biens, places: placesDuCompte ?? 0 })}
          </p>
        ) : null}
      </div>

      {apercu.mandate.enabled ? (
        <PublierSousMandat
          mandat={apercu.mandate}
          depuis={apercu.advertiser.mandate_at}
          reprisLe={apercu.advertiser.mandate_taken_back_at}
          nbCochees={cochees.length}
          tropDAnnonces={depasseLesPlaces(resume, apercu.mandate.listings_remaining)}
          desactive={gestesFermes || tropDePhotos}
          onPublier={() => { setErreurPublication(null); setConfirmation('mandat'); }}
        />
      ) : null}

      <ConfirmerPublication
        open={confirmation !== null}
        nom={nom}
        resume={resume}
        compte={apercu.account}
        annonces={cochees}
        mandat={confirmation === 'mandat' ? (apercu.mandate.space?.name ?? '') : null}
        enCours={publication.isPending || publicationMandat.isPending}
        erreur={erreurPublication ? messageEchec(erreurPublication) : null}
        onAnnuler={() => setConfirmation(null)}
        onConfirmer={() => {
          const ids = cochees.map((annonce) => annonce.id);
          if (confirmation === 'mandat') publicationMandat.mutate(ids);
          else publication.mutate(ids);
        }}
      />

      {apercu.published.length > 0 ? (
        <DejaPubliees advertiserId={id} biens={apercu.published} stoppe={stoppe} messageRefuse={messageRefuse} sousMandat={sousMandat} />
      ) : null}
    </div>
  );
}

/**
 * TCK-2389 (ADR-0077 §6) — « Publier pour lui » : l'écran de vérification de ce qui sera créé au nom de l'annonceur, la
 * confirmation explicite, puis le récapitulatif avec les liens publics et le second message. Geste
 * `platform.radar.publish` (`super_admin`) : sans lui, la page rend « Réservé » avec le retour à la fiche (TCK-3068) —
 * l'API refuserait de toute façon (403).
 */
export function RadarPublication({ id }: RadarPublicationProps) {
  const t = useTranslations('superAdmin.pages.radar.publication');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();

  // ⚠ TCK-3068 — aucune garde ICI : la garde de page serveur (`garderPageDeConsole`) et celle de la coque rendent « Réservé »
  // au `support` et au `viewer` AVANT que ce composant ne monte — aucune lecture de `publication-preview` ne part.
  const apercu = useQuery<RadarPublicationPreviewResponse, ApiError>({
    queryKey: radarKeys.publication(id),
    queryFn: () => fetchRadarPublicationPreview(id),
    staleTime: 10_000,
    // La préparation des photos tourne en file : l'aperçu se relit tant qu'elle n'est pas finie, puis s'arrête.
    refetchInterval: (requete) => (preparationEnCours(requete.state.data?.data) ? RADAR_POLL_MS : false),
  });

  // La prise en charge est portée par la fiche de l'annonceur : la même lecture que la sienne, donc le même cache.
  const fiche = useQuery<RadarAdvertiserResponse, ApiError>({
    queryKey: radarKeys.advertiser(id),
    queryFn: () => fetchRadarAdvertiser(id),
    staleTime: 10_000,
  });

  const donnees = apercu.data?.data;
  const nom = donnees?.advertiser.display_name || null;

  // Maquette : le retour porte le nom de l'annonceur (« ← Ibrahima Fall ») ; sans nom, « Retour à la fiche de l'annonceur ».
  const retour = (
    <>
    {/* ADR-0142 (amendement du 2026-12-03) — au téléphone, « ← » et « Publier pour … » montent dans la barre de la coque. */}
    <DeclarerEnTete forme="detail" titre={nom ? t('title', { name: nom }) : t('titleUnnamed', { id })} repli={`/super-admin/radar/advertisers/${id}`} />
    <Link
      href={`/super-admin/radar/advertisers/${id}`}
      className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:hidden"
      data-testid="radar-publication-retour"
      data-repris-par-la-coque=""
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {nom ?? t('back')}
    </Link>
    </>
  );

  return (
    <div className="space-y-6 max-md:space-y-3">
      {retour}
      {/* ADR-0142 (amendement) — au téléphone, la barre de la coque porte déjà ce titre. */}
      <PageHeader title={<span className="max-md:sr-only">{nom ? t('title', { name: nom }) : t('titleUnnamed', { id })}</span>} description={t('intro')} />
      {apercu.isError || fiche.isError ? (
        <ErrorState
          message={`${t('loadError')} ${messageErreur(apercu.isError ? apercu.error : fiche.error)}`}
          onRetry={() => void (apercu.isError ? apercu.refetch() : fiche.refetch())}
          retryLabel={tCommon('actions.retry')}
        />
      ) : donnees && fiche.data ? (
        <ApercuCharge id={id} apercu={donnees} claim={fiche.data.data.claim} />
      ) : (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
    </div>
  );
}
