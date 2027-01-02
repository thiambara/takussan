'use client';

import { AvisDAgenceSuspendue } from '@/components/agency/AvisDAgenceSuspendue';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  useAttribuerEnLot,
  useCancelVisit,
  useClaimVisit,
  useCompleteVisit,
  useMarkVisitNoShow,
  useConfirmVisit,
  useUpdateVisit,
  useVisit,
} from '@/lib/queries/visits';
import { heureMuraleADakar, instantADakar } from '@/lib/visites/heure-de-dakar';
import { smsRetenu } from '@/lib/visites/sort-du-sms';
import { useAuth } from '@/context/AuthContext';
import { ErreurDeLecture } from '@/components/feedback';
import { ApiError } from '@/lib/api';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import { estProfilPerdu } from '@/lib/profil-perdu';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMinuteCourante } from '@/hooks/useMinuteCourante';
import { useAgenceDuPersonnelActif } from '@/hooks/usePersonnelActif';
import { useMyProfiles } from '@/hooks/useProfiles';
import { VisitFeedbackForm } from './VisitFeedbackForm';
import { ProposerUnCreneau, VisitActionDialog, type VisitDialogKind } from './dialogues-de-la-visite';
import { avisOuvert, FENETRE_D_AVIS_HEURES } from '@/lib/visites/fenetre-d-avis';
import { REQUETE_TELEPHONE, SuiteDeLaVisite } from './compte-rendu/SuiteDeLaVisite';
import { EnTeteDeLaFiche, FicheDeLaVisite, type FicheDeLaVisiteProps, type GestesDeLaFiche } from './fiche/FicheDeLaVisite';
import { gestesDeLaVisite } from './fiche/gestes';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { closableParCompteRendu, compteRenduLisible } from '@/lib/visites/compte-rendu';
import { commenceeDeLUrl, commenceeRetenue, etatDeLaFiche } from '@/lib/visites/etat-de-la-fiche';
import type { PropertyVisit } from '@/types/visit';

export function VisitDetail({ id }: { id: number }) {
  useLecturesDuServeur();
  const visitQuery = useVisit(id);
  useAttendreLesLectures();
  const { data, isLoading } = visitQuery;
  const t = useTranslations('visits.detail');
  const tVisits = useTranslations('visits');
  const tCommon = useTranslations('common');
  const { user } = useAuth();
  const router = useRouter();
  const chemin = usePathname();
  const recherche = useSearchParams();
  // TCK-2587 — UNE horloge pour l'état de la fiche, sa pastille et les gestes permis (Absent dès
  // l'heure) : relue chaque minute, une fiche ouverte à 10:12 passe d'elle-même au jour J « en cours ».
  const maintenant = useMinuteCourante();
  const [dialog, setDialog] = useState<VisitDialogKind | null>(null);
  // `?heure=autre` (la carte d'une demande, TCK-2587 lot A) ouvre « Autre heure » d'emblée.
  const [autreHeure, setAutreHeure] = useState(() => recherche?.get('heure') === 'autre');

  const confirm = useConfirmVisit(id);
  const complete = useCompleteVisit(id);
  const markNoShow = useMarkVisitNoShow(id);
  const cancel = useCancelVisit(id);
  const updateVisit = useUpdateVisit(id);
  const claim = useClaimVisit(id);
  const attribuerEnLot = useAttribuerEnLot();
  const tPlanning = useTranslations('visitPlanning');
  const [proposer, setProposer] = useState(false);
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  // P182.01 — l'erreur d'un geste sans dialogue (confirmer, terminer, absent) se dit sous les
  // actions (ADR-0019) : sans `catch`, la promesse rejetée n'était rattrapée par rien.
  const [erreurGeste, setErreurGeste] = useState<string | null>(null);
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  // « Attribuer à un collègue » : l'API dit si le geste est permis (`abilities.assign`) ; l'agence du
  // personnel actif ne sert qu'à lister les collègues.
  const agence = useAgenceDuPersonnelActif();
  // TCK-2587 — la signature des messages au visiteur, « Sokhna, Dakar Immo » (maquette) : l'agence du
  // profil actif, lue comme la coque (le sélecteur d'espace) ; l'espace personnel n'est pas une agence.
  const { data: profils } = useMyProfiles();
  const profilActif = profils?.data.find((x) => x.id === profils.meta.active_profile_id) ?? null;
  const nomDeLAgence = agence !== null && profilActif?.agency?.kind !== 'individual' ? profilActif?.agency?.name?.trim() || null : null;

  if (isLoading) {
    return <Skeleton className="h-48 rounded-xl" />;
  }

  if (erreurRemplaceLEcran(visitQuery) || !data) {
    // La page n'a pas d'autre titre que celui de la visite : sans lui, l'écran d'erreur n'a
    // aucun h1 (mesuré sur une visite d'une autre agence, 403).
    return (
      <>
        <h1 className="sr-only">{tVisits('fallbackTitle', { id: String(id) })}</h1>
        <ErreurDeLecture
          erreur={visitQuery.error}
          message={t('error')}
          refus={t('forbidden')}
          onRetry={() => void visitQuery.refetch()}
          retryLabel={tCommon('actions.retry')}
        />
      </>
    );
  }

  const visit = data.data;
  const status = visit.status ?? 'scheduled';
  // TCK-2581 (AC6) — le client d'une visite ne reçoit plus sa fiche (`customer` masqué, TCK-2585) :
  // l'API dit si le lecteur est le demandeur (`abilities.feedback_customer`, au détail) ; les deux
  // comparaisons restent pour le visiteur à compte et une réponse de liste, sans `abilities`.
  const isVisitor =
    visit.abilities?.feedback_customer === true ||
    (!!user?.id && user.id === visit.visitor_id) ||
    (!!user?.id && !!visit.customer && user.id === visit.customer.user_id);
  // P152.04 — `manage` dit qui la fiche sert (messages au visiteur, fiche du client), jamais un geste.
  const peutGerer = visit.abilities?.manage === true;
  const feedbackLocked = !avisOuvert(visit);
  // TCK-3005 (ADR-0139) — les gestes se lisent dans `abilities` (policy ET état, jugés par l'API) : ni
  // `user.roles`, ni `useCan`, ni le statut pour décider ; aucun geste tant qu'`abilities` manque.
  const permis = gestesDeLaVisite(visit, maintenant);
  // TCK-2581 — le compte rendu (et « Et maintenant ? ») : la clé n'existe que pour le personnel.
  const lisible = compteRenduLisible(visit);
  // TCK-2587 — `?commencee=HH:MM` : « Commencer » pose l'heure du clic dans l'URL, rien en base.
  const commenceeA = commenceeRetenue(visit, maintenant, commenceeDeLUrl(recherche?.get('commencee') ?? null, maintenant));
  const etat = etatDeLaFiche(visit, maintenant, commenceeA);
  const enCours =
    confirm.isPending || complete.isPending || markNoShow.isPending || claim.isPending || attribuerEnLot.isPending;

  async function handleClaim() {
    try {
      await claim.mutateAsync();
      router.refresh();
      toast.add({ title: tPlanning('claimed'), type: 'success' });
    } catch (err) {
      if (estProfilPerdu(err)) return;
      const conflict = err instanceof ApiError && err.status === 409;
      toast.add({ title: tPlanning(conflict ? 'claimConflict' : 'actionError'), type: 'error' });
    }
  }

  // TCK-590 (passe 3, R1) — un SMS retenu par une borne se dit à l'agent : sans ce signal, il
  // croyait le client prévenu.
  function signalerSmsRetenu(reponse: unknown) {
    if (smsRetenu(reponse)) {
      toast.add({
        title: tPlanning('smsWithheld.title'),
        description: tPlanning('smsWithheld.description'),
        type: 'warning',
      });
    }
  }

  /**
   * Rend `true` si le geste a abouti ; l'erreur de l'API se dit sous les gestes (ADR-0019).
   * P322.02, P322.03 — tout geste réussi de la visite relit la page : Next garde celle d'où l'on vient (la fiche du
   * client, l'accueil) et la rendrait au retour dans son état d'avant.
   */
  async function geste(fn: () => Promise<void>): Promise<boolean> {
    setErreurGeste(null);
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      setErreurGeste(messageErreur(e));
      return false;
    }
  }

  async function handleConfirm(scheduledAt: string | null) {
    const reponse = await confirm.mutateAsync({ ...(scheduledAt ? { scheduled_at: scheduledAt } : {}), expected_scheduled_at: visit.scheduled_at });
    toast.add({
      title: t('toasts.confirmed.title'),
      description: t('toasts.confirmed.description'),
      type: 'success',
    });
    signalerSmsRetenu(reponse);
  }

  async function handleComplete() {
    await complete.mutateAsync({});
    toast.add({
      title: t('toasts.completed.title'),
      description: t('toasts.completed.description'),
      type: 'success',
    });
    // TCK-2581 — au téléphone, « Terminer » enchaîne sur le compte rendu (trois touches), pour qui
    // le lit : le personnel de l'agence du bien (la clé `report` émise par l'API).
    if (telephone && lisible) router.push(`/app/visits/${visit.id}?etape=compte-rendu`);
  }

  async function handleNoShow() {
    const reponse = await markNoShow.mutateAsync();
    // TCK-2882 — le visiteur est prévenu par `visit.no_show` (TCK-2871) ; un SMS retenu le dément.
    const retenu = reponse?.sms_sent === false;
    toast.add({
      title: t('toasts.noShow.title'),
      description: retenu ? undefined : t('toasts.noShow.description'),
      type: 'success',
    });
    if (retenu) toast.add({ title: tPlanning('smsWithheld.title'), description: tPlanning('smsWithheld.description'), type: 'warning' });
  }

  async function handleAttribuer(agentId: number) {
    const reponse = await attribuerEnLot.mutateAsync({ ids: [visit.id], agent_id: agentId });
    const ligne = reponse.data.find((l) => l.id === visit.id);
    if (ligne && !ligne.ok) throw new Error(tPlanning('actionError'));
    toast.add({ title: tVisits('fiche.attribuee'), type: 'success' });
  }

  // Revue design 2026-09-16 — l'annulation et la replanification passaient par
  // prompt natif du navigateur : un motif sans libellé et une date à taper au format « YYYY-MM-DD HH:mm ».
  // Elles passent par un `Dialog` (patron de `BookingDetail`) ; appels, paramètres et format
  // envoyé sont inchangés.
  async function submitCancel(reason: string) {
    const reponse = await cancel.mutateAsync({ reason });
    toast.add({
      title: t('toasts.cancelled.title'),
      description: t('toasts.cancelled.description'),
      type: 'success',
    });
    signalerSmsRetenu(reponse);
    setDialog(null);
    router.push('/app/visits');
    // Après le départ : une navigation abandonne la relecture qui la précède.
    router.refresh();
  }

  async function submitReschedule(nextSlot: string) {
    // TCK-590 — le champ se lit à l'heure de Dakar, comme la grille des visites : `new Date(champ)`
    // l'interprétait dans le fuseau du navigateur, et l'agent à Paris décalait la visite d'une heure.
    const iso = instantADakar(nextSlot.slice(0, 10), nextSlot.slice(11, 16));
    const reponse = await updateVisit.mutateAsync({ scheduled_at: iso });
    toast.add({
      title: t('toasts.rescheduled.title'),
      description: t('toasts.rescheduled.description'),
      type: 'success',
    });
    signalerSmsRetenu(reponse);
    setDialog(null);
    router.refresh();
  }

  const gestes: GestesDeLaFiche = {
    confirmer: permis.confirmer ? (scheduledAt) => geste(() => handleConfirm(scheduledAt)) : null,
    terminer: permis.terminer ? () => void geste(handleComplete) : null,
    absent: permis.absent ? () => void geste(handleNoShow) : null,
    replanifier: permis.replanifier ? () => setDialog('reschedule') : null,
    annuler: permis.annuler ? () => setDialog('cancel') : null,
    prendreEnCharge: permis.prendreEnCharge ? () => void handleClaim() : null,
    proposer: permis.proposer ? () => setProposer(true) : null,
    attribuer:
      permis.attribuer && agence !== null
        ? { agence, onChoisir: (agentId) => void geste(() => handleAttribuer(agentId)) }
        : null,
    enCours,
  };

  // La droite du bureau est au compte rendu (TCK-2581) quand il se fait ou se lit depuis la fiche ;
  // sinon, au visiteur (« Ses visites »).
  // TCK-2587 (réponse 3) — pendant « en cours », le compte rendu attend la fin prévue : « Terminer » y
  // mène, et il revient après la fin prévue ou une fois la visite terminée.
  const suiteMasquee = etat === 'en-cours';
  const suiteAPanneau = lisible && (!!visit.report || (closableParCompteRendu(visit, maintenant.getTime()) && !suiteMasquee));
  const fiche: FicheDeLaVisiteProps = {
    visite: visit,
    etat,
    maintenant,
    commenceeA,
    gestes,
    personnel: peutGerer,
    visiteur: isVisitor,
    compteRendu: lisible,
    signature: peutGerer && user?.first_name?.trim() ? [user.first_name.trim(), nomDeLAgence].filter(Boolean).join(', ') : null,
    colonne: !suiteAPanneau,
    // Cherche, Étape, biens correspondants : le personnel ACTIF de l'agence, jamais le bailleur.
    ficheClient: peutGerer && agence !== null,
    erreur: erreurGeste,
    onCommencer: () => router.replace(`${chemin}?commencee=${heureMuraleADakar(new Date()).slice(11, 16)}`),
    autreHeure,
    onAutreHeure: (ouverte) => {
      setErreurGeste(null);
      setAutreHeure(ouverte);
      if (!ouverte && recherche?.get('heure') === 'autre') router.replace(chemin);
    },
  };

  const principal = <FicheDeLaVisite {...fiche} telephone={telephone} />;

  // TCK-2581 — la candidature ou l'offre (TCK-2580) se saisit désormais depuis « Et maintenant ? ».
  // Le retour d'agent noté (1 à 5) laisse la place au compte rendu : il ne s'écrit plus, il se lit.
  const reste = (
    <>
      {status === 'completed' && (
        <FeedbackSection
          visit={visit}
          locked={feedbackLocked}
          canCustomer={isVisitor}
        />
      )}

      <VisitActionDialog
        kind={dialog}
        // `datetime-local` n'accepte que « AAAA-MM-JJTHH:MM » : la valeur par défaut est celle
        // que le prompt proposait, normalisée.
        defaultSlot={visit.scheduled_at?.slice(0, 16).replace(' ', 'T') ?? ''}
        pending={cancel.isPending || updateVisit.isPending}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        onCancel={submitCancel}
        onReschedule={submitReschedule}
      />

      {proposer ? <ProposerUnCreneau visitId={visit.id} onClose={() => setProposer(false)} onPropose={() => router.refresh()} /> : null}
    </>
  );

  // Au bureau, l'en-tête de la fiche couvre toute la largeur, au-dessus de la grille du compte rendu.
  const enTete = telephone ? null : <EnTeteDeLaFiche {...fiche} />;
  const avisDeSuspension = <AvisDAgenceSuspendue suspension={visit.agency_suspension} className="max-md:mx-4 max-md:mt-4" />;
  // TCK-3855 (P327.06) — bien vendu ou archivé : pourquoi « Proposer un autre créneau » n'est plus là.
  const avisDuBienParti =
    isVisitor && visit.property_no_longer_available === true && (status === 'scheduled' || status === 'confirmed') ? (
      <p role="status" className="rounded-xl border border-border bg-muted px-4 py-3 text-sm text-pretty text-foreground max-md:mx-4 max-md:mt-4">
        {t('bienParti')}
      </p>
    ) : null;
  if (lisible) {
    return (
      <>
        {enTete}
        {avisDeSuspension}
        {avisDuBienParti}
        <SuiteDeLaVisite visite={visit} principal={principal} reste={reste} masquee={suiteMasquee} />
      </>
    );
  }
  return (
    <div className="space-y-6">
      {enTete}
      {avisDeSuspension}
      {avisDuBienParti}
      {principal}
      {reste}
    </div>
  );
}

/** Un avis tel que `PropertyVisitController::feedback` l'écrit dans `metadata.feedback_<rôle>`. */
interface AvisDeVisite {
  readonly rating?: number | null;
  readonly comment?: string | null;
}

function avisDe(visit: PropertyVisit, role: 'customer' | 'agent'): AvisDeVisite | null {
  const brut = visit.metadata?.[`feedback_${role}`];
  return brut && typeof brut === 'object' ? (brut as AvisDeVisite) : null;
}

/**
 * Les avis de la visite. Le CLIENT y note la visite (1 à 5) dans sa fenêtre de 24 h — c'est son avis,
 * distinct du compte rendu de l'agence (TCK-2581), qu'il ne voit jamais. Ceux qui gèrent la visite
 * LISENT les avis déjà donnés ; ils n'écrivent plus de retour noté (le compte rendu le remplace).
 *
 * TCK-3005 — qui lit les avis ne se déduit plus de `user.roles` : l'API ne sert `metadata` (où ils
 * vivent) qu'aux outils de la console (`PropertyVisitResource::outilDeLaConsole`) ; sa présence est la garde.
 */
function FeedbackSection({
  visit,
  locked,
  canCustomer,
}: {
  visit: PropertyVisit;
  locked: boolean;
  canCustomer: boolean;
}) {
  const t = useTranslations('visits.detail');
  const [submitted, setSubmitted] = useState(false);
  const lus = (['customer', 'agent'] as const).flatMap((role) => {
    const avis = avisDe(visit, role);
    return avis && (avis.rating != null || avis.comment) ? [{ role, avis }] : [];
  });

  if (canCustomer && locked) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-sm text-pretty text-muted-foreground sm:p-6">
        {t('feedback.locked')}
      </div>
    );
  }
  if (!canCustomer && lus.length === 0) return null;

  return (
    <div data-slot="avis-de-la-visite" className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
      <div>
        <h2 className="font-display text-base font-semibold tracking-tight text-foreground">
          {t('feedback.title')}
        </h2>
        {canCustomer ? (
          <p className="text-xs text-muted-foreground">
            {t('feedback.window', { hours: String(FENETRE_D_AVIS_HEURES) })}
          </p>
        ) : null}
      </div>
      {canCustomer && !submitted && (
        <VisitFeedbackForm visitId={visit.id} role="customer" onSubmitted={() => setSubmitted(true)} />
      )}
      {lus.length > 0 ? (
        <dl className="space-y-3 text-sm">
          {lus.map(({ role, avis }) => (
            <div key={role}>
              <dt className="text-muted-foreground">{t(role === 'customer' ? 'feedback.avisClient' : 'feedback.avisAgent')}</dt>
              <dd className="text-foreground">
                {avis.rating != null ? <span className="font-medium tabular-nums">{t('feedback.note', { note: String(avis.rating) })}</span> : null}
                {avis.comment ? <span className="block whitespace-pre-line text-pretty">{avis.comment}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
