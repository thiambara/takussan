'use client';

import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { PageDeConsole } from '@/components/admin/super/briques/PageDeConsole';
import { cn } from '@/lib/utils';
import { StatusBadge } from '@/components/console';
import type { ApiError } from '@/lib/api';
import { fetchRadarDashboard, fetchRadarListing, fetchRadarMatches, RADAR_POLL_MS, radarKeys } from '@/lib/queries/radar';
import type { RadarDashboardResponse, RadarListingDetail, RadarListingDetailResponse, RadarMatch, RadarMatchesResponse } from '@/types/radar';
import { hrefDesAnnonces, SOURCES_DISPARUES, TOUTES_LES_ETAPES, vueDepuisLaFiche, type VueDesAnnonces } from '../annonces/vue';
import { STAGE_TONE, useAge } from '../RadarWorkList';
import { BandeauClose, BandeauEchouee, ChampsAVenir, estClose } from './BandeauxDeFiche';
import { BarreDeFiche } from './BarreDesGestes';
import { DialogueDoublon, DialogueEcart } from './DialoguesFiche';
import { FormulaireFiche } from './FormulaireFiche';
import { PanneauProvenances, provenancesAMontrer } from './PanneauProvenances';
import { PanneauSource } from './PanneauSource';
import type { SurPassage } from './passage';
import { AlerteRapprochements, estRapprochementFort, RadarMatchesPanel } from './RadarMatchesPanel';
import { SectionDeFiche } from './SectionDeFiche';
import { useCorrectionsFiche } from './useCorrectionsFiche';
import { useGestesFiche } from './useGestesFiche';
import { useRaccourcisFiche } from './useRaccourcisFiche';

interface RadarListingFicheProps {
  readonly id: number;
}

type Dialogue =
  | { readonly type: 'duplicate'; readonly prefill: RadarMatch | null }
  | { readonly type: 'discard' };

/**
 * La fiche chargée (TCK-2387, refaite par TCK-3066 — audit 12, chantier D, approche A « les champs d'abord ») : la source
 * collante à gauche ; à droite l'alerte résumée des rapprochements, puis Le bien → Le lieu → L’annonceur →
 * Rapprochements → Provenances ; la barre collante d'une ligne sous les deux colonnes. Une fiche close a son bandeau et
 * aucune barre ; une extraction échouée a le sien, avec ses remèdes, à la place des champs.
 *
 * Le passage cité par le champ survolé ou focalisé descend dans la source ; il vit ici, entre les deux. Les trois gestes
 * (valider, doublon, écarter), leurs raccourcis et leurs dialogues aussi : chacun envoie d'abord les corrections en
 * attente.
 */
function FicheChargee({ detail, vue }: { readonly detail: RadarListingDetail; readonly vue: VueDesAnnonces }) {
  const tFiche = useTranslations('superAdmin.pages.radar.listing');
  const idFormulaire = useId();
  const [survol, setSurvol] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const passage = survol ?? focus;
  const surPassage: SurPassage = (cite, origine) => (origine === 'survol' ? setSurvol(cite) : setFocus(cite));
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [deplie, setDeplie] = useState(false);
  const corrections = useCorrectionsFiche(detail);
  const gestes = useGestesFiche(detail, corrections, vue);

  const close = estClose(detail);
  const echouee = detail.stage === 'extraction_failed';
  const enExtraction = detail.stage === 'captured';
  const sansChamps = echouee || (enExtraction && detail.extracted === null);

  const rapprochements = useQuery<RadarMatchesResponse, ApiError>({
    queryKey: radarKeys.matches(detail.id),
    queryFn: () => fetchRadarMatches(detail.id),
    staleTime: 10_000,
    enabled: !sansChamps,
    refetchInterval: (query) => (query.state.data?.data.photos.status === 'pending' ? RADAR_POLL_MS : false),
  });
  const matches = rapprochements.data?.data.matches ?? [];
  const alerte = !close && matches.some(estRapprochementFort);

  const ouvrir = (suivant: Dialogue) => {
    if (gestes.enCours) return;
    gestes.effacerErreur();
    corrections.effacerErreur();
    setDialogue(suivant);
  };
  const ouvrirDoublon = (prefill: RadarMatch | null = null) => {
    if (gestes.peutFermer) ouvrir({ type: 'duplicate', prefill });
  };
  const ouvrirEcart = () => {
    if (gestes.peutFermer) ouvrir({ type: 'discard' });
  };
  const fermer = () => {
    gestes.effacerErreur();
    corrections.effacerErreur();
    setDialogue(null);
  };

  useRaccourcisFiche({ valider: () => void gestes.valider(), doublon: () => ouvrirDoublon(), ecarter: ouvrirEcart });

  const liste = (
    <RadarMatchesPanel
      matches={rapprochements.data?.data}
      chargement={rapprochements.isLoading}
      erreur={rapprochements.isError}
      onDoublon={(match) => ouvrirDoublon(match)}
      desactive={!gestes.peutFermer || gestes.enCours}
      sansGeste={close}
    />
  );
  const provenances = provenancesAMontrer(detail);

  return (
    <div data-testid="radar-fiche">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <PanneauSource
          detail={detail}
          passage={passage}
          className="lg:sticky lg:top-4 lg:max-h-[calc(100dvh-var(--spacing)*8)] lg:overflow-y-auto"
        />
        <div className="min-w-0 space-y-4">
          {close ? <BandeauClose detail={detail} /> : null}
          {echouee ? <BandeauEchouee detail={detail} onEcarter={ouvrirEcart} /> : null}
          {sansChamps ? (
            <ChampsAVenir enCours={enExtraction} />
          ) : (
            <>
              {alerte ? (
                <AlerteRapprochements matches={rapprochements.data?.data} deplie={deplie} onBascule={() => setDeplie((d) => !d)}>
                  {deplie ? liste : null}
                </AlerteRapprochements>
              ) : null}
              <FormulaireFiche
                id={idFormulaire}
                detail={detail}
                corrections={corrections}
                surPassage={surPassage}
                apres={(
                  <>
                    {/* TCK-2461 — seize rapprochements repoussaient le formulaire : ils viennent après les champs, repliés à cinq. */}
                    {alerte && deplie ? null : (
                      <SectionDeFiche titre={tFiche('matches.heading')} compte={rapprochements.data ? matches.length : undefined} id={`${idFormulaire}-rapprochements`}>
                        {liste}
                      </SectionDeFiche>
                    )}
                    {provenances.length > 0 ? (
                      <SectionDeFiche titre={tFiche('provenances.heading')} compte={provenances.length} id={`${idFormulaire}-provenances`}>
                        <PanneauProvenances detail={detail} />
                      </SectionDeFiche>
                    ) : null}
                  </>
                )}
              />
            </>
          )}
        </div>
      </div>

      {close || sansChamps ? <div className="h-10" /> : (
        <BarreDeFiche
          formulaire={idFormulaire}
          corrections={corrections}
          editable={detail.stage === 'extracted'}
          gestes={gestes}
          stoppee={detail.stage === 'do_not_contact'}
          onDoublon={() => ouvrirDoublon()}
          onEcarter={ouvrirEcart}
          erreurGeste={dialogue ? undefined : gestes.erreur}
          avertissementGeste={!dialogue && gestes.nouveauxRapprochements ? tFiche('errors.newMatches') : undefined}
        />
      )}

      {dialogue?.type === 'duplicate' ? (
        <DialogueDoublon
          open
          onOpenChange={(ouvert) => { if (!ouvert) fermer(); }}
          listingId={detail.id}
          titre={detail.extracted?.title?.value || tFiche('title', { id: detail.id })}
          matches={matches}
          prefill={dialogue.prefill}
          pending={gestes.enCours}
          erreur={corrections.erreur ?? gestes.erreur}
          onConfirm={(cible) => void gestes.lancer({ type: 'duplicate', cible })}
        />
      ) : null}
      {dialogue?.type === 'discard' ? (
        <DialogueEcart
          open
          onOpenChange={(ouvert) => { if (!ouvert) fermer(); }}
          pending={gestes.enCours}
          erreur={corrections.erreur ?? gestes.erreur}
          onConfirm={(motif) => void gestes.lancer({ type: 'discard', motif })}
        />
      ) : null}
    </div>
  );
}

/**
 * TCK-3066 — « ← À relire (4) » : le retour à la file d'où l'on vient (`?from=`, posé par la liste, TCK-3065), son
 * compte lu dans le tableau du Radar DÉJÀ en cache (la liste l'a lu) — aucune requête de plus pour un compte.
 */
function Retour({ vue, titre }: { readonly vue: VueDesAnnonces; readonly titre?: string }) {
  const t = useTranslations('superAdmin.pages.radar');
  const tableau = useQuery<RadarDashboardResponse, ApiError>({
    queryKey: radarKeys.dashboard(),
    queryFn: fetchRadarDashboard,
    enabled: false,
  }).data?.data;
  const nom = t(`annonces.filtres.${vue.filtre}`);
  const compte = vue.filtre === TOUTES_LES_ETAPES || vue.recherche !== '' || vue.site || vue.cible || vue.passage
    ? undefined
    : vue.filtre === SOURCES_DISPARUES ? tableau?.source_gone_online : tableau?.stages[vue.filtre];
  return (
    <>
    {/* ADR-0142 (amendement du 2026-12-03) — au téléphone, « ← » et le titre montent dans la barre de la coque. */}
    {titre ? <DeclarerEnTete forme="detail" titre={titre} repli={hrefDesAnnonces(vue)} /> : null}
    <Link
      href={hrefDesAnnonces(vue)}
      className={cn('inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none', titre && 'max-md:hidden')}
      data-testid="radar-fiche-retour"
      data-repris-par-la-coque={titre ? '' : undefined}
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {compte === undefined ? t('listing.fiche.retour', { vue: nom }) : t('listing.fiche.retourCompte', { vue: nom, count: compte })}
    </Link>
    </>
  );
}

/** « n° 1042 · Expat-Dakar · saisie il y a 3 j ». */
function Meta({ detail }: { readonly detail: RadarListingDetail }) {
  const t = useTranslations('superAdmin.pages.radar');
  const age = useAge();
  return <>{t('listing.fiche.meta', { id: detail.id, site: t(`sites.${detail.source_site}`), age: age(detail.created_at) })}</>;
}

/** TCK-3066 — « Expat-Dakar · il y a 3 j », à côté de la pastille, au téléphone seul (doublon visuel de {@link Meta}). */
function MetaCourte({ detail }: { readonly detail: RadarListingDetail }) {
  const t = useTranslations('superAdmin.pages.radar');
  const age = useAge();
  return (
    <span className="text-detail font-normal text-muted-foreground md:hidden" aria-hidden="true">
      {`${t(`sites.${detail.source_site}`)} · ${age(detail.created_at)}`}
    </span>
  );
}

/**
 * TCK-2387 (ADR-0077), TCK-3066 — la fiche d'une annonce du Radar : la source et ce qu'on en a lu, côte à côte, pour
 * relire, corriger, puis valider, marquer en doublon ou écarter. Geste `platform.radar.operate`, jugé AVANT le
 * montage par la garde de page (serveur et coque, TCK-3037) : la fiche ne se garde plus elle-même (TCK-3065, même
 * motif — une garde cliente rendait verte l'ablation de la garde serveur). Un geste retiré en cours de route (403) rend
 * « Réservé » par {@link PageDeConsole}.
 */
export function RadarListingFiche({ id }: RadarListingFicheProps) {
  const t = useTranslations('superAdmin.pages.radar.listing');
  const tRadar = useTranslations('superAdmin.pages.radar');
  const vue = vueDepuisLaFiche(useSearchParams());

  const fiche = useQuery<RadarListingDetailResponse, ApiError>({
    queryKey: radarKeys.detail(id),
    queryFn: () => fetchRadarListing(id),
    staleTime: 10_000,
    // TCK-3066 — une source ajoutée (ou une relance) remet l'annonce en extraction : la fiche se relit jusqu'à la fin.
    refetchInterval: (query) => (query.state.data?.data.stage === 'captured' ? RADAR_POLL_MS : false),
  });

  const detail = fiche.data?.data;
  // Clôture du 2026-12-04 (maquette `FicheTelephone`) — la barre du téléphone dit « Mermoz · n° 1042 » : le quartier et le
  // numéro tiennent sur une ligne, le titre extrait est déjà le titre de la page. Sans quartier, le titre extrait.
  const titreDeLaBarre = (d: NonNullable<typeof detail>) => {
    const quartier = d.neighborhood_link?.name ?? d.extracted?.neighborhood?.value ?? null;
    return quartier ? t('headerShort', { quartier, id: d.id }) : d.extracted?.title?.value || t('title', { id });
  };

  return (
    <PageDeConsole
      bandeau={<Retour vue={vue} titre={detail ? titreDeLaBarre(detail) : undefined} />}
      title={(
        <span className="flex flex-wrap items-center gap-3 max-md:gap-x-2 max-md:gap-y-3">
          {/* TCK-3066 (clôture, maquette `FicheTelephone`) — au téléphone, la barre dit « Mermoz · n° 1042 » ; le titre de
              l'annonce passe SOUS la pastille et « site · âge », sur sa ligne, en 20 px. */}
          <span className={cn(detail && 'max-md:order-last max-md:basis-full max-md:font-display max-md:text-xl max-md:leading-tight')}>
            {detail?.extracted?.title?.value || t('title', { id })}
          </span>
          {detail ? <StatusBadge tone={STAGE_TONE[detail.stage]} label={tRadar(`stages.${detail.stage}`)} /> : null}
          {/* TCK-3066 — au téléphone (maquette `FicheTelephone`), « site · âge » suit la pastille, en tête de la fiche ;
              la ligne complète (« n° · site · saisie … ») reste aux lecteurs d'écran. */}
          {detail ? <MetaCourte detail={detail} /> : null}
        </span>
      )}
      description={detail ? <span className="max-md:sr-only"><Meta detail={detail} /></span> : undefined}
      lecture={{
        chargement: fiche.isPending,
        erreur: fiche.error,
        donnee: fiche.data,
        onRetry: () => void fiche.refetch(),
        lignesDeSquelette: 2,
        classeDeLigne: 'h-96',
      }}
    >
      {detail ? <FicheChargee key={detail.id} detail={detail} vue={vue} /> : null}
    </PageDeConsole>
  );
}
