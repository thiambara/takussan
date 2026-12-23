'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ChevronRight, Lock } from 'lucide-react';
import Link from 'next/link';

import { ReserveeDeLaPage } from '@/components/admin/super/briques/GardeDePageDeConsole';
import { Geste, useAutorisation } from '@/components/admin/super/briques/Geste';
import { PageHeader } from '@/components/console';
import { ErrorState } from '@/components/feedback';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError, codeMetierDe } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { routeDeConsole } from '@/lib/navigation/inventaire-console';
import { formaterTelephone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import {
  depositRadarReply,
  fetchRadarAdvertiser,
  markRadarOutreachSent,
  prepareRadarOutreach,
  radarKeys,
  RADAR_POLL_MS,
  RADAR_REPLY_POLL_MS,
  RADAR_REPLY_WINDOW_MS,
  recordRadarOutcome,
  retouchRadarOutreach,
  sendRadarOutreach,
  settleRadarReply,
} from '@/lib/queries/radar';
import type {
  RadarAdvertiserDetail,
  RadarAdvertiserResponse,
  RadarConsent,
  RadarMessageLocale,
  RadarOutcomeRequest,
  RadarOutreach,
  RadarOutreachChanges,
  RadarOutreachResponse,
  RadarPrepareRequest,
  RadarPreparedOutreachResponse,
  RadarSettleRequest,
} from '@/types/radar';
import { AccordConfirme } from './AccordConfirme';
import { ApercuMessage } from './ApercuMessage';
import { raisonNonCochable } from './annonces';
import { BandeauPriseEnCharge } from './BandeauPriseEnCharge';
import { ConfirmerRemplacement } from './ConfirmerRemplacement';
import { DelierCompte } from './DelierCompte';
import { CHEMIN_DES_FILES, type VueDesFiles } from './files';
import { HistoriqueMessages } from './HistoriqueMessages';
import { ListeAnnonces } from './ListeAnnonces';
import { PanneauIdentite } from './PanneauIdentite';
import { PreparationMessage } from './PreparationMessage';
import { RelanceActivation } from './RelanceActivation';
import { RelanceReclamation } from './RelanceReclamation'; // TCK-3063
import { ReponseApresIssue } from './ReponseApresIssue';
import {
  attendUneReponseParLApi,
  langueDeRelance,
  messagesEnAttente,
  nonTranchee,
  remiseDuMessage,
  reponseRecueEnAttente,
  reponsesApresIssue,
  verificationEnCours,
} from './reponses';
import { SuiviMessage } from './SuiviMessage';
import { LigneDuHaut, PointDEtat, PositionDansLaFile, usePhraseDEtat, usePlaceDansLaFile } from './TeteDEtat';
import { useGestesDePrise } from './useGestesDePrise';
import { useMessageEchecAnnonceur } from './useMessageEchecAnnonceur';
import { usePriseEnCharge } from './usePriseEnCharge';

interface RadarAdvertiserCardProps {
  readonly id: number;
  /** TCK-3062 — la vue des files d'où l'on vient (`?queue=&q=&page=`), lue par la page serveur. */
  readonly vue?: VueDesFiles;
}

/** Un message qui change, remplacé dans la fiche lue : l'écran affiche ce que l'API vient de rendre. */
function avecMessage(detail: RadarAdvertiserResponse | undefined, message: RadarOutreach): RadarAdvertiserResponse | undefined {
  if (!detail) return detail;
  return { data: { ...detail.data, outreaches: detail.data.outreaches.map((m) => (m.id === message.id ? message : m)) } };
}

/**
 * TCK-3062 (maquette `ReponseTelephone`) — sous `md`, la prise en charge quitte la tête de page pour une ligne sous l'état,
 * suivie de « Annonceur n sur N ». Lu en JS et non en CSS : un seul nœud par geste (« Rendre », le suivant), jamais deux.
 */
const AU_TELEPHONE = '(max-width: 47.99rem)';

interface FicheChargeeProps {
  readonly annonceur: RadarAdvertiserDetail;
  readonly vue?: VueDesFiles;
  /** TCK-2426 — un envoi par l'API rouvre la fenêtre de relecture : sa réponse peut arriver. */
  readonly onEnvoiApi: () => void;
}

function FicheChargee({ annonceur, vue, onEnvoiApi }: FicheChargeeProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser');
  const tFiche2 = useTranslations('superAdmin.pages.radar.advertiser.fiche');
  const tFiche = useTranslations('superAdmin.pages.radar.listing');
  const phrase = usePhraseDEtat();
  const fmt = useFormatteurs();
  const queryClient = useQueryClient();
  const messageEchec = useMessageEchecAnnonceur();
  const peut = useAutorisation();
  const cle = radarKeys.advertiser(annonceur.id);

  const [selection, setSelection] = useState<ReadonlySet<number>>(new Set());
  const [locale, setLocale] = useState<RadarMessageLocale>('fr');
  const [erreur, setErreur] = useState<unknown>(null);
  /** La demande de préparation qui attend l'accord de l'opérateur : un brouillon existe, il serait remplacé. */
  const [remplacement, setRemplacement] = useState<RadarPrepareRequest | null>(null);
  /** Retouches enregistrées par message : la clé de l'aperçu en dépend, il repart de ce que l'API a rendu. */
  const [retouches, setRetouches] = useState<Readonly<Record<number, number>>>({});
  /** `ai_error` de chaque préparation reçue pendant cette visite, par message : l'API ne le rend qu'à la préparation. */
  const [erreursIa, setErreursIa] = useState<Readonly<Record<number, string | null>>>({});
  /** TCK-2413 — le compte supprimé vient d'être délié pendant cette visite. */
  const [delie, setDelie] = useState(false);
  /** TCK-2426 — l'erreur affichée vient d'une préparation ou d'un envoi : un 409 `reply_pending` s'y dit à l'échelle de l'annonceur, pas du dépôt. */
  const [erreurDeDemarchage, setErreurDeDemarchage] = useState(false);
  /** TCK-2426 — le dernier message envoyé par l'API pendant cette visite, tel que l'envoi l'a rendu : le brouillon a quitté l'écran, la fiche le dit. */
  const [envoiApiFait, setEnvoiApiFait] = useState<RadarOutreach | null>(null);
  /** TCK-3062 — le message dont « Poser l'issue » (tête d'état) a ouvert le dialogue : celui de son panneau, pas un second. */
  const [issueDemandee, setIssueDemandee] = useState<number | null>(null);
  // Lu une fois à l'affichage : une relance « due » ne dépend pas de la seconde (comme `SuiviMessage`).
  const [maintenant] = useState(() => Date.now());
  const telephone = useMatchesMedia(AU_TELEPHONE);
  const place = usePlaceDansLaFile(annonceur.id, vue, annonceur.state.queue);

  const relire = () => queryClient.invalidateQueries({ queryKey: radarKeys.all });

  // Un refus 409/422 dit que la fiche n'est plus ce que l'écran croit (prise perdue, message déjà parti) : elle se relit.
  const surEchec = (e: unknown) => {
    setErreur(e);
    setErreurDeDemarchage(false);
    if (e instanceof ApiError && (e.status === 409 || e.status === 422)) void relire();
  };
  const surEchecDemarchage = (e: unknown) => {
    surEchec(e);
    setErreurDeDemarchage(true);
  };

  // TCK-2389 — les gestes de la prise sont ceux de l'écran « Publier pour lui » aussi : un seul code les porte.
  const { prise, renouvellement, restitution } = useGestesDePrise(annonceur.id, surEchec);
  const preparation = useMutation<RadarPreparedOutreachResponse, ApiError, RadarPrepareRequest>({
    mutationFn: (demande) => prepareRadarOutreach(annonceur.id, demande),
    onSuccess: (reponse) => {
      setErreursIa((courant) => ({ ...courant, [reponse.data.id]: reponse.data.ai_error }));
      setSelection(new Set());
      return relire();
    },
    onError: surEchecDemarchage,
  });
  // Le dépôt rend la réponse, vérifiée en file : la fiche se relit, et se relira tant qu'elle est « en cours ».
  const reponse = useMutation<{ readonly data: RadarConsent }, ApiError, { id: number; fichiers: readonly File[] }>({
    mutationFn: ({ id, fichiers }) => depositRadarReply(id, fichiers),
    onSuccess: relire,
    onError: surEchec,
  });
  const issue = useMutation<RadarOutreachResponse, ApiError, { id: number; demande: RadarOutcomeRequest }>({
    mutationFn: ({ id, demande }) => recordRadarOutcome(id, demande),
    onSuccess: (resultat) => {
      queryClient.setQueryData<RadarAdvertiserResponse>(cle, (detail) => avecMessage(detail, resultat.data));
      return relire();
    },
  });
  // TCK-3191 — la réponse reçue après l'issue : le bloc porte ses propres erreurs, un refus relit la fiche.
  const reglement = useMutation<RadarOutreachResponse, ApiError, { id: number; demande: RadarSettleRequest }>({
    mutationFn: ({ id, demande }) => settleRadarReply(id, demande),
    onSuccess: (resultat) => {
      queryClient.setQueryData<RadarAdvertiserResponse>(cle, (detail) => avecMessage(detail, resultat.data));
      return relire();
    },
    onError: (e) => {
      if (e.status === 409 || e.status === 422) void relire();
    },
  });
  const retouche = useMutation<RadarOutreachResponse, ApiError, { id: number; changes: RadarOutreachChanges }>({
    mutationFn: ({ id, changes }) => retouchRadarOutreach(id, changes),
    onSuccess: (reponse) => {
      queryClient.setQueryData<RadarAdvertiserResponse>(cle, (detail) => avecMessage(detail, reponse.data));
      // L'API peut rendre un texte autre que celui saisi (espaces rognés) sans que la clé du texte change.
      setRetouches((courant) => ({ ...courant, [reponse.data.id]: (courant[reponse.data.id] ?? 0) + 1 }));
      return relire();
    },
    onError: surEchec,
  });
  const envoi = useMutation<RadarOutreachResponse, ApiError, number>({
    mutationFn: (id) => markRadarOutreachSent(id),
    onSuccess: (reponse) => {
      queryClient.setQueryData<RadarAdvertiserResponse>(cle, (detail) => avecMessage(detail, reponse.data));
      return relire();
    },
    onError: surEchecDemarchage,
  });
  // TCK-2426 — l'envoi par l'API : la réponse est le message envoyé, posé tel quel dans la fiche avant la relecture.
  const envoiApi = useMutation<RadarOutreachResponse, ApiError, number>({
    mutationFn: (id) => sendRadarOutreach(id),
    onSuccess: (reponse) => {
      queryClient.setQueryData<RadarAdvertiserResponse>(cle, (detail) => avecMessage(detail, reponse.data));
      setEnvoiApiFait(reponse.data);
      onEnvoiApi();
      return relire();
    },
    onError: surEchecDemarchage,
  });

  // TCK-2437 — le bandeau lit le message tel que la fiche le porte après relecture, comme sa pastille de remise : un
  // accusé `failed` arrivé depuis le fait tomber (la carte dit alors « Non remis »), sans jamais contredire la carte.
  const envoyeParLApi = envoiApiFait === null ? null : (annonceur.outreaches.find((m) => m.id === envoiApiFait.id) ?? envoiApiFait);
  const bandeauEnvoiApi = envoyeParLApi === null || remiseDuMessage(envoyeParLApi) === 'failed'
    ? null
    : (envoyeParLApi.provider_status === 'ambiguous' ? 'ambiguous' : 'accepted');

  const stoppe = annonceur.do_not_contact_at !== null;
  // TCK-2389 — « Publier pour lui » : offert dès qu'une annonce est couverte par un accord valide. TCK-3062 — le geste du
  // `super_admin` se juge par `<Geste geste="platform.radar.publish">` autour du lien, seul (TCK-3037).
  const publiable = !stoppe && annonceur.listings.some((a) => a.covered_by_consent);
  const mienne = annonceur.claim?.mine === true;
  const enCours = prise.isPending || restitution.isPending || preparation.isPending || retouche.isPending || envoi.isPending
    || envoiApi.isPending || reponse.isPending || issue.isPending || reglement.isPending;
  // On ne prépare que sur une prise à soi, et jamais pour un annonceur qui a dit STOP.
  const gestesFermes = stoppe || !mienne || enCours;

  const lancer = (geste: () => void) => {
    setErreur(null);
    setEnvoiApiFait(null);
    geste();
  };

  usePriseEnCharge({ claim: annonceur.claim, renouveler: () => renouvellement.mutate() });

  // Une annonce cochée qui n'est plus cochable (la fiche relue l'a changée d'étape) sort de la sélection.
  const choisies = new Set([...selection].filter((id) => {
    const annonce = annonceur.listings.find((a) => a.id === id);
    return annonce !== undefined && raisonNonCochable(annonce, annonceur.outreaches) === null;
  }));

  const enPreparation = annonceur.outreaches.filter((m) => m.status === 'prepared');
  const envoyes = annonceur.outreaches.filter((m) => m.status !== 'prepared');
  const ouverts = messagesEnAttente(annonceur.outreaches);
  // TCK-2426 — une réponse reçue par l'API, non tranchée, sur n'importe quelle annonce : rien ne se prépare ni ne part.
  const reponseNonTranchee = reponseRecueEnAttente(annonceur.outreaches);
  // TCK-3191 — reçues après l'issue finale de leur message : elles se tranchent une à une, dans « À faire ».
  const tardives = reponsesApresIssue(annonceur.outreaches);

  const deposer = async (id: number, fichiers: readonly File[]): Promise<boolean> => {
    setErreur(null);
    try {
      await reponse.mutateAsync({ id, fichiers });
      return true;
    } catch {
      return false; // `onError` a déjà posé l'erreur et relu la fiche
    }
  };
  // Le dialogue d'issue porte ses propres erreurs : il reste ouvert sur un refus, et la fiche ne les double pas.
  const trancher = (id: number, demande: RadarOutcomeRequest) => {
    setErreur(null);
    return issue.mutateAsync({ id, demande }).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 409) void relire();
      throw e;
    });
  };
  const classerSansReponse = (id: number) => {
    lancer(() => issue.mutate({ id, demande: { outcome: 'no_answer' } }, { onError: surEchec }));
  };
  // Préparer remplace le brouillon existant (l'API le supprime avec ses retouches) : l'opérateur le confirme d'abord.
  const preparer = (demande: RadarPrepareRequest) => {
    if (enPreparation.length > 0) {
      setRemplacement(demande);
      return;
    }
    lancer(() => preparation.mutate(demande));
  };
  const relancer = (message: RadarOutreach) => {
    preparer({ follow_up_of_id: message.id, locale: langueDeRelance(message) });
  };

  const bascule = (id: number) => {
    setSelection((courant) => {
      const suivant = new Set(courant);
      if (!suivant.delete(id)) suivant.add(id);
      return suivant;
    });
  };

  // TCK-3062 — « Nouveau message » n'apparaît que si une annonce est cochable (et jamais pour un annonceur qui a dit STOP).
  const cochable = !stoppe && annonceur.listings.some((a) => raisonNonCochable(a, annonceur.outreaches) === null);
  const etat = annonceur.state;
  const nature = tFiche(`options.natures.${annonceur.nature}`);
  const numero = annonceur.phone ? formaterTelephone(annonceur.phone) : t('noPhone');

  /*
   * TCK-3062 — le prochain geste de la tête d'état : `state.next_action` de l'API, porté par le message qu'il vise, lu
   * dans la fiche. Une seconde porte vers un geste existant, jamais un geste neuf : mêmes fermetures que le panneau du
   * message (prise, STOP, geste en vol, réponse non tranchée). L'état et les messages en désaccord : pas de bouton.
   */
  const aTrancher = etat.next_action === 'decide_reply'
    ? ouverts.find((m) => m.consents.some(nonTranchee)) ?? null
    : null;
  const aRelancer = etat.next_action === 'follow_up'
    ? ouverts.find((m) => m.follow_up?.due_at != null && new Date(m.follow_up.due_at).getTime() <= maintenant) ?? null
    : null;
  let prochainGeste: ReactNode = null;
  if (aTrancher) {
    prochainGeste = (
      <Button type="button" className={ACTION_TETE} disabled={gestesFermes} onClick={() => { setErreur(null); setIssueDemandee(aTrancher.id); }} data-testid="radar-annonceur-prochain-geste">
        {tFiche2('actions.decide_reply')}
      </Button>
    );
  } else if (aRelancer?.follow_up?.propose_no_answer) {
    prochainGeste = (
      <Button type="button" className={ACTION_TETE} disabled={gestesFermes || issue.isPending} onClick={() => classerSansReponse(aRelancer.id)} data-testid="radar-annonceur-prochain-geste">
        {tFiche2('actions.no_answer')}
      </Button>
    );
  } else if (aRelancer) {
    prochainGeste = (
      <Button type="button" className={ACTION_TETE} disabled={gestesFermes || reponseNonTranchee || preparation.isPending} onClick={() => relancer(aRelancer)} data-testid="radar-annonceur-prochain-geste">
        {tFiche2('actions.follow_up')}
      </Button>
    );
  }
  // TCK-3063 — `remind_claim` (le `support` sur un accord) : « Relancer la réclamation », fermé sans la prise.
  if (prochainGeste === null && etat.next_action === 'remind_claim') {
    prochainGeste = (
      <RelanceReclamation
        advertiserId={annonceur.id}
        nom={annonceur.display_name}
        depuis="fiche"
        mienne={mienne}
        desactive={stoppe || enCours}
        className={ACTION_TETE}
        testId="radar-annonceur-prochain-geste"
      />
    );
  }

  // TCK-2389 → TCK-3062 — « Publier pour lui › » : le geste du `super_admin` (`<Geste>`, TCK-3037 : absent, pas grisé),
  // offert dès qu'une annonce est couverte par un accord valide ; en plein quand c'est le prochain geste de l'état.
  const varianteDuLien = prochainGeste === null && tardives.length === 0 ? 'default' : 'outline';
  const barreBasse = prochainGeste !== null || (publiable && peut('platform.radar.publish'));
  const publier = publiable ? (
    <Geste geste="platform.radar.publish">
      <span data-testid="radar-annonceur-publier" className={prochainGeste === null ? ACTION_TETE_BOITE : undefined}>
        <Link
          href={`/super-admin/radar/advertisers/${annonceur.id}/publish`}
          className={cn(buttonVariants({ variant: varianteDuLien }), prochainGeste === null && ACTION_TETE)}
        >
          {tFiche2('actions.publish')}
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </span>
    </Geste>
  ) : null;

  const suivis = ouverts.length === 0 ? null : (
    <div key="suivis" className="space-y-4" data-testid="radar-annonceur-suivi">
      {ouverts.map((message) => (
        <SuiviMessage
          key={message.id}
          message={message}
          desactive={gestesFermes}
          depotEnCours={reponse.isPending}
          relanceEnCours={preparation.isPending}
          relanceFermee={reponseNonTranchee}
          sansReponseEnCours={issue.isPending}
          onDeposer={(fichiers) => deposer(message.id, fichiers)}
          onIssue={(demande) => trancher(message.id, demande)}
          onRelancer={() => relancer(message)}
          onSansReponse={() => classerSansReponse(message.id)}
          issueDemandee={issueDemandee === message.id}
          onIssueFermee={() => setIssueDemandee(null)}
        />
      ))}
    </div>
  );
  const reponsesATrancher = tardives.length === 0 || stoppe ? null : (
    <div key="tardives" className="space-y-5" data-testid="radar-annonceur-reponses-tardives">
      {tardives.map(({ message, reponse: tardive }) => (
        <ReponseApresIssue
          key={tardive.id}
          reponse={tardive}
          message={message.message}
          desactive={gestesFermes}
          onTrancher={(demande) => {
            setErreur(null);
            return reglement.mutateAsync({ id: tardive.id, demande });
          }}
        />
      ))}
    </div>
  );
  const nouveauMessage = cochable ? (
    <PreparationMessage
      key="nouveau"
      nbAnnonces={choisies.size}
      locale={locale}
      onLocale={setLocale}
      onPreparer={() => preparer({ listing_ids: [...choisies].sort((a, b) => a - b), locale })}
      desactive={gestesFermes || reponseNonTranchee}
      enCours={preparation.isPending}
      sansTitre={etat.key === 'to_contact'}
    />
  ) : null;
  const apercus = enPreparation.map((message) => (
    <ApercuMessage
      // Le texte de l'API est la clé : une retouche enregistrée remonte l'aperçu avec ce que l'API a rendu.
      key={`${message.id}:${message.salutation}:${message.summary}:${retouches[message.id] ?? 0}`}
      message={message}
      erreurIa={erreursIa[message.id] ?? null}
      desactive={gestesFermes}
      enRetouche={retouche.isPending}
      enEnvoi={envoi.isPending || envoiApi.isPending}
      onRetoucher={(changes) => lancer(() => retouche.mutate({ id: message.id, changes }))}
      onEnvoye={() => lancer(() => envoi.mutate(message.id))}
      apiDisponible={annonceur.whatsapp_api_available}
      reponseEnAttente={reponseNonTranchee}
      enEnvoiApi={envoiApi.isPending}
      onEnvoyerApi={() => lancer(() => envoiApi.mutate(message.id))}
    />
  ));

  // « À faire » d'abord, selon l'état : ce qui attend une issue avant ce qui se prépare, sauf à contacter.
  const titreAFaire = etat.key === 'consented'
    ? (peut('platform.radar.publish') ? 'consentedSuper' : 'consentedSupport')
    : stoppe ? 'do_not_contact' : etat.key === 'do_not_contact' ? 'do_not_contact' : etat.key;
  const suiviDAbord = etat.key === 'reply_to_read' || etat.key === 'follow_up_due' || etat.key === 'awaiting';
  const contenuAFaire = stoppe
    ? [<p key="stop" className="text-sm text-encre-douce">{tFiche2('aFaire.stopBody')}</p>, ...apercus, suivis]
    : suiviDAbord
      ? [reponsesATrancher, suivis, nouveauMessage, ...apercus]
      : [etat.key === 'consented' ? <AccordConfirme key="accord" annonceur={annonceur} mienne={mienne} desactive={stoppe || enCours} /> : null, nouveauMessage, ...apercus, suivis];
  const aFaireVide = contenuAFaire.every((c) => c === null);
  // TCK-3062 — la réponse non tranchée est ce que « À faire » montre : le bandeau devient son pied (maquette `AFaireReponse`).
  const reponseEnAFaire = reponseNonTranchee && etat.key === 'reply_to_read' && !stoppe && aTrancher !== null;

  // TCK-3063 — une relance de réclamation compte comme un envoi de l'historique.
  const envoyesDates = [...envoyes.map((m) => m.sent_at), ...(annonceur.claim_reminders ?? []).map((r) => r.sent_at)].filter((d): d is string => d !== null).sort();
  const dernierEnvoi = envoyesDates.at(-1) ?? null;

  const priseEnCharge = (
    <BandeauPriseEnCharge
      className={telephone ? 'basis-full border-0 bg-transparent p-0 max-md:-mt-2' : 'border-0 bg-transparent p-0 md:justify-end'}
      forme={telephone ? 'ligne' : 'tete'}
      suffixe={telephone ? <PositionDansLaFile place={place} forme="ligne" /> : undefined}
      claim={annonceur.claim}
      prendreFerme={stoppe || enCours}
      rendreFerme={enCours || renouvellement.isPending}
      enPrise={prise.isPending}
      enRestitution={restitution.isPending}
      onPrendre={() => lancer(() => prise.mutate())}
      onRendre={() => lancer(() => restitution.mutate())}
    />
  );

  return (
    <div className={cn('space-y-5 max-md:space-y-3', barreBasse && 'max-md:pb-24')} data-testid="radar-annonceur">
      <PageHeader
        // ADR-0142 (amendement) — au téléphone, la barre de la coque porte déjà ce nom.
        title={<span className="max-md:sr-only">{annonceur.display_name || t('unnamed')}</span>}
        description={<>{nature} · <span className="tabular-nums">{numero}</span></>}
        actions={telephone ? undefined : priseEnCharge}
      />

      {stoppe ? (
        <p role="alert" className="flex items-center gap-3 rounded-xl border border-border bg-muted/60 px-4 py-3 text-sm text-foreground" data-testid="radar-annonceur-stop">
          <Lock className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
          {t('doNotContact', { date: fmt.date(annonceur.do_not_contact_at) })}
        </p>
      ) : (
        // TCK-3062 — au téléphone, la tête d'état est une ligne (point et phrase), sans cadre : maquette `ReponseTelephone`.
        <div className={cn('flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3', AU_TELEPHONE_SANS_CADRE, 'max-md:-mt-1 max-md:px-0 max-md:py-0')} data-testid="radar-annonceur-etat" data-etat={etat.key}>
          <PointDEtat etat={etat.key} />
          <p className="min-w-0 flex-1 text-sm text-foreground max-md:text-onglet max-md:leading-normal">{phrase(annonceur)}</p>
          {prochainGeste ? <div className={ACTION_TETE_BOITE}>{prochainGeste}</div> : null}
          {publier}
          {telephone ? priseEnCharge : null}
        </div>
      )}
      {telephone && stoppe ? priseEnCharge : null}

      {/* TCK-2413 — le compte rattaché est supprimé : le `super_admin` le délie, la réclamation reprend. */}
      {annonceur.account?.releasable && peut('platform.radar.publish') ? (
        <DelierCompte annonceurId={annonceur.id} parReclamation={annonceur.account.claimed} onDelie={() => { setDelie(true); return relire(); }} />
      ) : null}
      {delie ? (
        <p role="status" className="rounded-lg bg-muted px-4 py-3 text-sm text-foreground" data-testid="radar-annonceur-compte-delie">
          {t('account.done')}
        </p>
      ) : null}

      {erreur ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="radar-annonceur-erreur">
          {erreurDeDemarchage && codeMetierDe(erreur) === 'radar.outreach.reply_pending' ? t('message.replyPending') : messageEchec(erreur)}
        </p>
      ) : null}
      {reponseNonTranchee && !reponseEnAFaire && reponsesATrancher === null ? (
        <p role="status" className="rounded-lg border border-warning/60 bg-warning/5 px-4 py-3 text-sm text-foreground" data-testid="radar-annonceur-reponse-en-attente">
          {t('message.replyPending')}
        </p>
      ) : null}
      {bandeauEnvoiApi !== null ? (
        <p
          role="status"
          className={bandeauEnvoiApi === 'ambiguous'
            ? 'rounded-lg border border-warning/60 bg-warning/5 px-4 py-3 text-sm text-foreground'
            : 'rounded-lg bg-muted px-4 py-3 text-sm text-foreground'}
          data-testid="radar-annonceur-envoi-api"
        >
          {bandeauEnvoiApi === 'ambiguous' ? t('message.apiAmbiguous') : t('message.apiSent')}
        </p>
      ) : null}

      {/* TCK-3062 — « À faire » et « Annonces » côte à côte dès 1280 (`xl`), « Annonces » dessous en deçà. */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:items-start">
        {/* TCK-3062 — au téléphone, « À faire » n'a plus de cadre ni de barre de titre (le titre reste aux lecteurs d'écran) :
            ses cartes (réponse, verdict, message) s'empilent directement, maquette `ReponseTelephone`. */}
        <section aria-labelledby={`a-faire-${annonceur.id}`} className={cn('rounded-xl border border-border bg-card', AU_TELEPHONE_SANS_CADRE)} data-testid="radar-annonceur-a-faire">
          <div className="flex min-h-11 items-center border-b border-border px-4 lg:min-h-[2.75rem] max-md:sr-only">
            <h2 id={`a-faire-${annonceur.id}`} className="text-onglet font-semibold text-foreground">{tFiche2(`aFaire.${titreAFaire}`)}</h2>
          </div>
          <div className="space-y-4 p-4 max-md:space-y-3 max-md:p-0">
            {aFaireVide ? <p className="text-sm text-muted-foreground">{tFiche2('aFaire.rien')}</p> : contenuAFaire}
            {reponseEnAFaire ? (
              // TCK-3062 (maquette, `AFaireReponse`) — « À faire » EST la réponse à trancher : le blocage se dit en pied de bloc.
              <p role="status" className="border-t border-border pt-3 text-detail text-muted-foreground" data-testid="radar-annonceur-reponse-en-attente">
                {tFiche2('aFaire.replyFootnote')}
              </p>
            ) : null}
          </div>
        </section>
        <div className="rounded-xl border bg-card max-md:p-4">
          <ListeAnnonces
            annonces={annonceur.listings}
            messages={annonceur.outreaches}
            selection={choisies}
            onBascule={bascule}
            desactive={gestesFermes}
          />
        </div>
      </div>

      {/* TCK-3062 — Identité et Historique repliés, avec leur compte ; l'historique n'existe pas sans message envoyé. */}
      <div className="space-y-2">
        <details className={REPLI} data-testid="radar-annonceur-repli-identite">
          <summary className={RESUME}>
            <ChevronRight className={CHEVRON} aria-hidden="true" />
            <span className="font-semibold text-foreground">{t('identity.heading')}</span>
            <span className="truncate text-muted-foreground">{tFiche2('identity', { nature, signals: annonceur.nature_signals.length })}</span>
          </summary>
          <div className="px-4 pb-4"><PanneauIdentite annonceur={annonceur} sansTitre /></div>
        </details>
        {envoyes.length + (annonceur.claim_reminders?.length ?? 0) > 0 ? (
          <details className={REPLI} data-testid="radar-annonceur-repli-historique">
            <summary className={RESUME}>
              <ChevronRight className={CHEVRON} aria-hidden="true" />
              <span className="font-semibold text-foreground">{tFiche2('history', { count: envoyes.length + (annonceur.claim_reminders?.length ?? 0) })}</span>
              {dernierEnvoi ? (
                <span className="truncate text-muted-foreground">{tFiche2('historyResume', { count: envoyes.length + (annonceur.claim_reminders?.length ?? 0), date: fmt.date(dernierEnvoi) })}</span>
              ) : null}
            </summary>
            <div className="px-4 pb-4"><HistoriqueMessages messages={envoyes} relances={annonceur.claim_reminders} sansTitre /></div>
          </details>
        ) : null}
      </div>

      <RelanceActivation advertiserId={annonceur.id} mienne={mienne} desactive={stoppe || enCours} />

      <ConfirmerRemplacement
        open={remplacement !== null}
        onAnnuler={() => setRemplacement(null)}
        onConfirmer={() => {
          const demande = remplacement;
          setRemplacement(null);
          if (demande !== null) lancer(() => preparation.mutate(demande));
        }}
      />
    </div>
  );
}

/** TCK-3062 — un panneau du bureau qui, au téléphone, perd son cadre : son contenu se pose sur le fond de la page. */
const AU_TELEPHONE_SANS_CADRE = 'max-md:rounded-none max-md:border-0 max-md:bg-transparent';

/** TCK-3062 — Identité et Historique repliés (maquette : une ligne de 44 px, chevron, titre et résumé). */
const REPLI = 'group rounded-xl border border-border bg-card';
/** TCK-3062 — au téléphone, le chevron passe à droite et pointe vers le bas (maquette : « Historique (2) ⌄ »). */
const CHEVRON = 'size-4 flex-none text-muted-foreground transition-transform group-open:rotate-90 max-md:order-last max-md:ml-auto max-md:rotate-90 max-md:group-open:-rotate-90';
const RESUME = 'flex min-h-11 lg:min-h-[2.75rem] cursor-pointer list-none items-center gap-3 rounded-xl px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden';

/**
 * TCK-3062 (décision 5a) — au téléphone, le prochain geste descend en barre basse, au-dessus des onglets de la coque :
 * le MÊME bouton, pas une copie (un seul nœud, une seule porte).
 */
const ACTION_TETE_BOITE = 'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:in-data-[barre-onglets]:bottom-[var(--barre-onglets-hauteur)] max-md:z-20 max-md:border-t max-md:border-border max-md:bg-card max-md:px-4 max-md:py-3';
const ACTION_TETE = 'max-md:h-11 max-md:w-full max-md:rounded-md max-md:px-4 max-md:text-corps';

/**
 * TCK-2388 (ADR-0077 §3, §4) → TCK-3062 (décision 7a) — la fiche annonceur, d'abord où il en est et son prochain geste :
 * la ligne du haut (« ← <file> », « Annonceur n sur N › »), la tête d'état, « À faire » selon l'état, les annonces à
 * côté, l'identité et l'historique repliés. Le geste d'écrire se prend (une prise en charge à durée limitée, renouvelée
 * tant que la page est ouverte) : deux opérateurs ne démarchent pas le même annonceur. Geste `platform.radar.operate` :
 * sans lui, « Réservé » et rien de lu (TCK-3037).
 */
export function RadarAdvertiserCard({ id, vue }: RadarAdvertiserCardProps) {
  const peut = useAutorisation();
  if (!peut('platform.radar.operate')) {
    return <ReserveeDeLaPage page={routeDeConsole(`${CHEMIN_DES_FILES}/${id}`)!} />;
  }
  return <FicheDeLAnnonceur id={id} vue={vue} />;
}

function FicheDeLAnnonceur({ id, vue }: RadarAdvertiserCardProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  /**
   * TCK-2426 — l'ouverture de la fenêtre de relecture à 30 s ({@link RADAR_REPLY_WINDOW_MS}) : l'arrivée sur la fiche, le
   * retour sur l'onglet, un envoi par l'API. Lue par `refetchInterval`, hors du rendu. Onglet caché, rien ne se relit
   * (`refetchIntervalInBackground` vaut `false`).
   */
  const debutFenetre = useRef<number | null>(null);
  useEffect(() => {
    debutFenetre.current = Date.now();
    const auRetour = () => {
      if (document.visibilityState !== 'visible') return;
      debutFenetre.current = Date.now();
      // La fenêtre a pu se fermer pendant l'absence : une lecture fraîche réévalue le rythme et le relance.
      void queryClient.invalidateQueries({ queryKey: radarKeys.advertiser(id) });
    };
    document.addEventListener('visibilitychange', auRetour);
    return () => document.removeEventListener('visibilitychange', auRetour);
  }, [queryClient, id]);

  const fiche = useQuery<RadarAdvertiserResponse, ApiError>({
    queryKey: radarKeys.advertiser(id),
    queryFn: () => fetchRadarAdvertiser(id),
    staleTime: 10_000,
    // Une réponse se vérifie en file : la fiche se relit tant qu'une vérification tourne, puis s'arrête. TCK-2426 — et, plus
    // lentement, tant qu'un envoi par l'API attend son issue : sa réponse arrive par le webhook, sans autre signal. Pas plus
    // que la fenêtre ouverte à l'arrivée, au retour sur l'onglet ou au dernier envoi par l'API.
    refetchInterval: (requete) => {
      const messages = requete.state.data?.data.outreaches ?? [];
      if (messages.some((m) => verificationEnCours(m.consents))) return RADAR_POLL_MS;
      const fenetreOuverte = debutFenetre.current === null || Date.now() - debutFenetre.current < RADAR_REPLY_WINDOW_MS;
      return fenetreOuverte && attendUneReponseParLApi(messages) ? RADAR_REPLY_POLL_MS : false;
    },
  });

  const annonceur = fiche.data?.data;
  const telephone = useMatchesMedia(AU_TELEPHONE);

  return (
    <div className="space-y-4">
      {annonceur ? (
        <LigneDuHaut id={id} vue={vue} fileDeLEtat={annonceur.state.queue} titre={annonceur.display_name || t('unnamed')} positionAilleurs={telephone} />
      ) : (
        <Link
          href={CHEMIN_DES_FILES}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('back')}
        </Link>
      )}
      {fiche.isError ? (
        <>
          <PageHeader title={t('title', { id })} />
          <ErrorState
            message={`${t('loadError')} ${messageErreur(fiche.error)}`}
            onRetry={() => void fiche.refetch()}
            retryLabel={tCommon('actions.retry')}
          />
        </>
      ) : annonceur ? (
        <FicheChargee key={annonceur.id} annonceur={annonceur} vue={vue} onEnvoiApi={() => { debutFenetre.current = Date.now(); }} />
      ) : (
        <>
          <PageHeader title={t('title', { id })} />
          <div className="grid gap-6 lg:grid-cols-2" aria-busy="true">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </>
      )}
    </div>
  );
}
