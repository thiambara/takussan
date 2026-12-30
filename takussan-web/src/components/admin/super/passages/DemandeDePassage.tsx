'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Eye, EyeOff, Send } from 'lucide-react';

import { BarreDeDecision, Geste, PageDeConsole, usePeutAgir } from '@/components/admin/super/briques';
import { FILTRES_LISTE_DEMANDES_DE_PASSAGE, retourALaListe } from '@/components/admin/super/retour-de-liste';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { ErrorState } from '@/components/feedback';
import { PdfViewer } from '@/components/files/PdfViewer';
import { SharedIdentifiersNotice } from '@/components/kyc/SharedIdentifiersNotice';
import { ReviewActionsModal, type ReviewMode } from '@/components/super-admin/ReviewActionsModal';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useTitreDeLOnglet } from '@/hooks/useTitreDeLOnglet';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { initialesDe, nomCompletDe } from '@/lib/identite';
import { GESTE_SUPER_ADMIN, gesteDeLaRoute } from '@/lib/navigation/inventaire-console';
import {
  fetchAdminAgencyUpgradeRequest,
  remindKycAdminAgencyUpgradeRequest,
  type AdminAgencyUpgradeRequestDetail,
  type AgencyUpgradeRequestStatus,
  type EtatKycDuPassage,
} from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

import { Conditions, ERREURS_DE_RELANCE, joursCalendairesDepuis, kycDecidable, PastilleKyc } from './pieces';

/**
 * TCK-3086 (audit 09, chantier F ; décision 3b) — **une demande de passage, en page** : à gauche la demande (demandeur,
 * identité de la société, statuts en PDF à largeur utile, historique de l'agence) ; à droite, dès `xl`, la **colonne
 * de décision collante** qui dit la conséquence AVANT le geste — l'abonnement, son prix, sa date, lus dans `offer`
 * (TCK-3080 : la même résolution que l'approbation). Sous `xl`, la colonne passe en tête de la demande et les verbes
 * dans la barre collante du bas (`BarreDeDecision`, TCK-3085).
 *
 * KYC non vérifié : « Approuver » désactivé AVEC sa raison (TCK-1003), l'aperçu du message et « Relancer pour le KYC ».
 * Offre indisponible : « Approuver » désactivé, l'approbation serait refusée (`agency_upgrade.plan_unavailable`).
 */

const TON_DE_L_ISSUE: Readonly<Record<AgencyUpgradeRequestStatus, StatusTone>> = {
  pending: 'attention',
  approved: 'success',
  rejected: 'danger',
  revoked: 'neutral',
};

const CLES_DES_MOTIFS = ['illisible', 'rccm', 'statuts', 'activite'] as const;
const KINDS_CONNUS = new Set(['individual', 'standard']);

/** L'état KYC de la demande (le détail ne sert que le statut brut du dossier). */
function etatKyc(statut: string | null | undefined): EtatKycDuPassage {
  switch (statut) {
    case 'verified':
    case 'submitted':
    case 'rejected':
    case 'pending':
      return statut;
    default:
      return 'missing';
  }
}

/** Les quatre derniers caractères, le reste masqué. */
function masque(valeur: string): string {
  const net = valeur.replace(/\s+/g, '');
  return `•••• ${net.slice(-4)}`;
}

function nomDe(p: { first_name: string | null; last_name: string | null } | null | undefined): string {
  return nomCompletDe(p) ?? '';
}

export function DemandeDePassage({ id }: { readonly id: number }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande');
  const tFile = useTranslations('superAdmin.pages.upgradeRequests');
  const lecture = useQuery({
    queryKey: ['super-admin', 'agency-upgrade-requests', id],
    queryFn: () => fetchAdminAgencyUpgradeRequest(id),
  });
  const d = lecture.data;
  const nom = d ? nomDe(d.submitter) || d.submitter?.email || VALEUR_ABSENTE : '';
  useTitreDeLOnglet(d ? t('metaTitleNomme', { nom }) : null);

  return (
    <div className="space-y-3 pb-2">
      {/* Clôture du 2026-12-04 — au téléphone, « ← Fatou Sow » est la barre de la COQUE (maquette `console-f09-passages`
          a-1 à a-3, `EnTeteConsole retour`) : le nom du demandeur, la société restant le titre de la page. Le lien
          « Retour aux demandes » ne vit qu'au bureau. */}
      {d ? <EnTeteDuTelephone nom={nom} /> : null}
      <RetourALaFile className="max-md:hidden" />
      <PageDeConsole
        title={
          d ? (
            <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>{d.company_legal_name || d.agency?.name || VALEUR_ABSENTE}</span>
              <EnTeteKyc demande={d} />
            </span>
          ) : (
            tFile('title')
          )
        }
        description={d ? <SousTitre demande={d} nom={nom} /> : undefined}
        lecture={{ chargement: lecture.isPending, erreur: lecture.error, donnee: lecture.data, onRetry: () => void lecture.refetch(), lignesDeSquelette: 3, classeDeLigne: 'h-40' }}
      >
        {d ? <Demande demande={d} nom={nom} /> : null}
      </PageDeConsole>
    </div>
  );
}

/** Le lien de retour rend la liste quittée (TCK-1744) : sa requête arrive dans `?liste=`, bornée. */
function useHrefDeLaFile(): string {
  const searchParams = useSearchParams();
  return retourALaListe('/super-admin/agency-upgrade-requests', searchParams.get('liste'), FILTRES_LISTE_DEMANDES_DE_PASSAGE);
}

/** Le téléphone seul : la page déclare « ← <demandeur> » à la barre de la coque, repli vers la liste quittée. */
function EnTeteDuTelephone({ nom }: { readonly nom: string }) {
  const href = useHrefDeLaFile();
  const telephone = useMatchesMedia('(width < 48rem)');
  return telephone ? <DeclarerEnTete forme="detail" titre={nom} repli={href} /> : null;
}

function RetourALaFile({ className }: { readonly className?: string }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande');
  const href = useHrefDeLaFile();
  return (
    <Link
      href={href}
      aria-label={t('retourAria')}
      className={cn(
        '-my-2 inline-flex min-h-10 items-center gap-1 rounded-md text-ui font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <ArrowLeft className="size-3.5 stroke-2" aria-hidden="true" />
      {t('retour')}
    </Link>
  );
}

export function IdentifiantInvalide() {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande');
  return (
    <div className="space-y-4">
      <RetourALaFile />
      <ErrorState message={t('invalidId')} />
    </div>
  );
}

function SousTitre({ demande, nom }: { readonly demande: AdminAgencyUpgradeRequestDetail; readonly nom: string }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests');
  const fmt = useFormatteurs();
  const [maintenant] = useState(() => Date.now());
  const jours = demande.status === 'pending' ? joursCalendairesDepuis(demande.submitted_at, maintenant) : null;
  return (
    <>
      {t('demande.sousTitre', { nom })}
      {' · '}
      {jours !== null ? (
        <span className={cn(jours > 7 && 'font-semibold text-warning')} data-testid="attente-de-la-demande">
          {t('demande.attendDepuis', { duree: t('attend', { jours }) })}
        </span>
      ) : (
        t('demande.soumiseLe', { date: fmt.date(demande.submitted_at) })
      )}
    </>
  );
}

function EnTeteKyc({ demande }: { readonly demande: AdminAgencyUpgradeRequestDetail }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande');
  const tStatut = useTranslations('superAdmin.pages.upgradeRequests.statut');
  if (demande.status !== 'pending') {
    return <StatusBadge tone={TON_DE_L_ISSUE[demande.status]} label={tStatut(demande.status)} data-testid="issue-de-la-demande" />;
  }
  const etat = etatKyc(demande.agency?.kyc_status);
  return <PastilleKyc etat={etat} texte={t(`kycEtat.${etat === 'pending' ? 'missing' : etat}`)} />;
}

function Demande({ demande, nom }: { readonly demande: AdminAgencyUpgradeRequestDetail; readonly nom: string }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande');
  const fmt = useFormatteurs();
  const toast = useToast();
  const queryClient = useQueryClient();
  const idRaison = useId();
  const messageErreur = useMessageErreurApi({
    tables: [{ t: useTranslations('superAdmin.pages.upgradeRequests.erreurs'), codes: ERREURS_DE_RELANCE }],
  });
  const tFile = useTranslations('superAdmin.pages.upgradeRequests');
  const [maintenant] = useState(() => Date.now());
  const [mode, setMode] = useState<ReviewMode | null>(null);

  const enCours = demande.status === 'pending';
  const etat = etatKyc(demande.agency?.kyc_status);
  const kycOk = kycDecidable(etat);
  const offre = demande.offer;
  const agence = demande.agency?.name || demande.company_legal_name || VALEUR_ABSENTE;
  const pieces = demande.documents ?? [];
  const partages = Boolean(demande.shared_identifiers && (demande.shared_identifiers.ninea?.length || demande.shared_identifiers.rib_pro?.length));
  const approuvable = enCours && kycOk && offre !== null;
  const montant = offre ? fmt.montant(Number(offre.monthly_amount), offre.currency) : '';

  const invalider = () => queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency-upgrade-requests'] });

  const relance = useMutation({
    mutationFn: () => remindKycAdminAgencyUpgradeRequest(demande.id),
    onSuccess: () => {
      toast.add({ title: tFile('relance.toast'), description: tFile('relance.toastTexte', { nom }), type: 'success' });
      void invalider();
    },
    onError: (e) => toast.add({ title: messageErreur(e), type: 'error' }),
  });
  const derniereRelance = relance.data?.last_kyc_reminder_at ?? demande.last_kyc_reminder_at;

  const conditionKyc = (() => {
    if (kycOk) {
      const date = demande.agency?.kyc_reviewed_at ? fmt.jourMois(demande.agency.kyc_reviewed_at) : null;
      const par = demande.agency?.kyc_reviewer_name;
      if (date && par) return t('decision.kycVerifiePar', { date, nom: par });
      if (date) return t('decision.kycVerifieLe', { date });
      return t('decision.kycVerifie');
    }
    if (etat === 'submitted') return t('decision.kycSoumis');
    if (etat === 'rejected') return t('decision.kycRejete');
    return t('decision.kycACompleter');
  })();

  const conditions = [
    { cle: 'kyc', ok: kycOk, texte: conditionKyc },
    { cle: 'identifiants', ok: !partages, texte: partages ? t('decision.identifiantsPartages') : t('decision.identifiantsOk') },
    {
      cle: 'statuts',
      ok: pieces.length > 0,
      texte: pieces.length > 0 ? t('decision.statutsFournis', { count: pieces.length }) : t('decision.statutsAbsents'),
    },
  ];

  const phraseOffre = offre
    ? t('decision.offreTexte', { montant, nom, agence, agents: demande.planned_agents_count ?? 0 })
    : t('decision.offreIndisponible');
  const raisonDuBlocage = !kycOk ? t('decision.raisonKyc', { nom }) : offre === null ? t('decision.raisonOffre') : null;

  const quandRelance = (() => {
    if (!derniereRelance) return t('decision.relanceAucune');
    return new Date(derniereRelance).toDateString() === new Date(maintenant).toDateString()
      ? t('decision.relanceAujourdhui')
      : t('decision.relanceLe', { date: fmt.jourMois(derniereRelance) });
  })();
  const recue = t('decision.recue', { jours: joursCalendairesDepuis(demande.submitted_at, maintenant) ?? 0 });

  /* ─────────── La colonne de décision : conditions, conséquence, relance ─────────── */
  const resume = enCours ? (
    <div className="space-y-4" data-testid="resume-de-decision">
      <Conditions items={conditions} />
      {kycOk ? (
        offre ? (
          <div className="rounded-lg bg-primary/[0.06] px-3.5 py-3 text-ui leading-snug" data-testid="consequence-de-l-approbation">
            <p className="font-semibold text-foreground">{t('decision.offreTitre', { plan: offre.plan.label || offre.plan.code })}</p>
            <p className="mt-0.5 text-encre-douce">{phraseOffre}</p>
          </div>
        ) : (
          <p className="rounded-lg bg-muted px-3.5 py-3 text-sm leading-snug text-foreground" data-testid="offre-indisponible">
            {t('decision.offreIndisponible')}
          </p>
        )
      ) : (
        <div className="space-y-2">
          <p id={idRaison} className="text-ui leading-snug text-muted-foreground" data-testid="raison-du-blocage">
            {raisonDuBlocage}
          </p>
          <blockquote
            className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-ui leading-snug text-foreground"
            aria-label={t('decision.apercuAria', { nom })}
          >
            « {t('decision.apercu')} »
          </blockquote>
        </div>
      )}
    </div>
  ) : (
    <DecisionTranchee demande={demande} />
  );

  const verbes = (pleine: boolean) =>
    enCours ? (
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Button variant="outline" className={cn(pleine && 'flex-1', 'max-md:h-11 md:px-3')} onClick={() => setMode('reject')}>
          {pleine ? t('decision.rejeter') : t('decision.rejeterCourt')}
        </Button>
        <Button
          variant={approuvable ? 'default' : 'outline'}
          className={cn(pleine && 'flex-1', 'max-md:h-11 md:px-3')}
          onClick={() => setMode('approve')}
          disabled={!approuvable}
          aria-describedby={raisonDuBlocage && !kycOk ? idRaison : undefined}
        >
          <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
          {t('decision.approuver')}
        </Button>
      </Geste>
    ) : null;

  return (
    <>
      <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        {/* La colonne de décision : en tête sous `xl`, collante à droite dès `xl`. */}
        <aside
          className="order-first rounded-xl border border-border bg-card xl:sticky xl:top-5 xl:order-last"
          aria-labelledby={`${idRaison}-titre`}
          data-testid="colonne-de-decision"
        >
          <h2 id={`${idRaison}-titre`} className="border-b border-border px-4 py-3 text-[0.9375rem] font-semibold">
            {t('decision.titre')}
          </h2>
          <div className="px-4 py-4">{resume}</div>
          {/* Maquette : le pied de la colonne porte la relance, puis les deux verbes, puis la dernière relance. */}
          {enCours ? (
            <div className={cn('space-y-2 border-t border-border px-4 py-3', kycOk && 'hidden xl:block')}>
              {!kycOk ? (
                <Geste geste={GESTE_SUPER_ADMIN}>
                  <Button className="w-full max-md:h-11 md:px-3" onClick={() => relance.mutate()} disabled={relance.isPending}>
                    <Send className="size-3.5 stroke-2" aria-hidden="true" />
                    {relance.isPending ? t('decision.relanceEnvoi') : t('decision.relancer')}
                  </Button>
                </Geste>
              ) : null}
              <div className="hidden gap-2 xl:flex" data-testid="verbes-de-la-colonne">
                {verbes(true)}
              </div>
              {!kycOk ? (
                <p className="text-detail text-muted-foreground" data-testid="derniere-relance">
                  {t('decision.derniereRelance', { quand: quandRelance, recue })}
                </p>
              ) : null}
            </div>
          ) : null}
        </aside>

        <div className="min-w-0 space-y-4">
          <Demandeur demande={demande} nom={nom} />
          <IdentiteDeLaSociete demande={demande} />
          <Bloc titre={t('statuts.titre', { count: pieces.length })}>
            {pieces.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('statuts.aucun')}</p>
            ) : (
              <div className={cn('grid gap-4', pieces.length > 1 && '2xl:grid-cols-2')} data-testid="statuts-de-la-societe">
                {pieces.map((doc) => (
                  <PdfViewer key={doc.id} url={doc.media_url} filename={doc.name ?? `document-${doc.id}.pdf`} height={520} />
                ))}
              </div>
            )}
          </Bloc>
          <Historique demande={demande} />
        </div>
      </div>

      {/* Sous `xl` : la décision en barre collante au bas de l'écran, désactivée avec sa raison quand elle l'est. */}
      {enCours ? (
        <BarreDeDecision
          className="-mx-4 mt-4 xl:hidden"
          data-testid="barre-de-decision-du-passage"
          message={!kycOk ? t('decision.raisonCourte') : offre ? t('decision.offreCourte', { montant }) : t('decision.raisonOffre')}
          raison={!kycOk || !offre}
          actions={verbes(false)}
        />
      ) : null}

      {mode ? (
        <ReviewActionsModal
          open
          mode={mode}
          requestId={demande.id}
          onOpenChange={(ouvert) => {
            if (!ouvert) setMode(null);
          }}
          onDecided={() => void invalider()}
          titre={mode === 'approve' ? t('dialogue.approuverTitre', { nom }) : t('dialogue.rejeterTitre', { nom })}
          description={mode === 'approve' ? phraseOffre : agence}
          note={mode === 'reject' ? t('dialogue.rejeterNote', { nom }) : undefined}
          motifs={CLES_DES_MOTIFS.map((c) => t(`dialogue.motifs.${c}`))}
          libelleMotifs={t('dialogue.motifsTitre')}
          libelleConfirmer={mode === 'approve' ? t('dialogue.approuver') : t('dialogue.rejeter')}
        />
      ) : null}
    </>
  );
}

function Bloc({ titre, action, children, testid }: { readonly titre: ReactNode; readonly action?: ReactNode; readonly children: ReactNode; readonly testid?: string }) {
  return (
    <section className="rounded-xl border border-border bg-card" data-testid={testid}>
      <div className="flex min-h-[3rem] items-center gap-3 border-b border-border px-4">
        <h2 className="min-w-0 flex-1 text-corps leading-normal font-semibold text-foreground">{titre}</h2>
        {action}
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

function Rangee({ libelle, children }: { readonly libelle: string; readonly children: ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-ui max-md:flex-col max-md:gap-0.5 max-md:text-sm max-md:leading-normal">
      <dt className="w-[calc(var(--spacing)*32)] flex-none text-muted-foreground">{libelle}</dt>
      <dd className="min-w-0 flex-1 break-words tabular-nums text-foreground">{children}</dd>
    </div>
  );
}

function Demandeur({ demande, nom }: { readonly demande: AdminAgencyUpgradeRequestDetail; readonly nom: string }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande.demandeur');
  const geste = gesteDeLaRoute('/super-admin/users/1');
  const peutOuvrir = usePeutAgir(geste ?? GESTE_SUPER_ADMIN) && geste !== null;
  const s = demande.submitter;
  const initiales = initialesDe({ first_name: s?.first_name, last_name: s?.last_name }) ?? '';
  return (
    <Bloc
      titre={t('titre')}
      testid="bloc-demandeur"
      action={
        s && peutOuvrir ? (
          <Link href={`/super-admin/users/${s.id}`} className="rounded-sm text-ui font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
            {t('ouvrirFiche')}
          </Link>
        ) : null
      }
    >
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-10 flex-none items-center justify-center rounded-full bg-secondary text-ui font-semibold text-encre-douce">
          {initiales || '·'}
        </span>
        <div className="min-w-0 flex-1 text-ui">
          <p className="text-[0.9375rem] font-semibold text-foreground">{nom}</p>
          <dl className="flex flex-wrap gap-x-1 text-muted-foreground">
            {s?.phone ? (
              <div className="flex gap-1">
                <dt className="sr-only">{t('telephone')}</dt>
                <dd className="tabular-nums">{s.phone}</dd>
              </div>
            ) : null}
            {s?.phone && s.email ? <span aria-hidden="true">·</span> : null}
            {s?.email ? (
              <div className="flex min-w-0 gap-1">
                <dt className="sr-only">{t('email')}</dt>
                <dd className="break-all">{s.email}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>
    </Bloc>
  );
}

function Masque({ valeur, champ }: { readonly valeur: string | null; readonly champ: string }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande.societe');
  const [clair, setClair] = useState(false);
  if (!valeur) return <>{VALEUR_ABSENTE}</>;
  return (
    <>
      <span>{clair ? valeur : masque(valeur)}</span>{' '}
      <button
        type="button"
        onClick={() => setClair((v) => !v)}
        aria-label={clair ? t('masquerAria', { champ }) : t('afficherAria', { champ })}
        className="ml-1 inline-flex items-center gap-1 rounded-sm text-ui font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11"
      >
        {clair ? <EyeOff className="size-3.5 stroke-2" aria-hidden="true" /> : <Eye className="size-3.5 stroke-2" aria-hidden="true" />}
        {clair ? t('masquer') : t('afficher')}
      </button>
    </>
  );
}

function IdentiteDeLaSociete({ demande }: { readonly demande: AdminAgencyUpgradeRequestDetail }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande.societe');
  return (
    <Bloc titre={t('titre')} testid="bloc-societe">
      <dl>
        <Rangee libelle={t('raison')}>{demande.company_legal_name || VALEUR_ABSENTE}</Rangee>
        <Rangee libelle={t('adresse')}>
          <span className="whitespace-pre-line">{demande.address_fiscale || VALEUR_ABSENTE}</span>
        </Rangee>
        <Rangee libelle={t('rccm')}>
          {demande.rc || VALEUR_ABSENTE}
        </Rangee>
        <Rangee libelle={t('ninea')}>
          <Masque valeur={demande.ninea} champ={t('ninea')} />
        </Rangee>
        <Rangee libelle={t('rib')}>
          <Masque valeur={demande.rib_pro} champ={t('rib')} />
        </Rangee>
        <Rangee libelle={t('agents')}>{demande.planned_agents_count ?? VALEUR_ABSENTE}</Rangee>
      </dl>
      {/* TCK-601 — NINEA ou RIB déjà portés par une autre agence : un signal, pas un refus. */}
      <SharedIdentifiersNotice shared={demande.shared_identifiers} className="mt-3" />
    </Bloc>
  );
}

function Historique({ demande }: { readonly demande: AdminAgencyUpgradeRequestDetail }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests.demande.historique');
  const fmt = useFormatteurs();
  const geste = gesteDeLaRoute('/super-admin/agencies/1');
  const peutOuvrir = usePeutAgir(geste ?? GESTE_SUPER_ADMIN) && geste !== null;
  const agence = demande.agency;
  const kind = agence?.kind ? (KINDS_CONNUS.has(agence.kind) ? t(`kinds.${agence.kind}`) : agence.kind) : VALEUR_ABSENTE;
  return (
    <Bloc
      titre={t('titre')}
      testid="bloc-historique"
      action={
        agence && peutOuvrir ? (
          <Link href={`/super-admin/agencies/${agence.id}`} className="rounded-sm text-ui font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
            {t('ouvrir')}
          </Link>
        ) : null
      }
    >
      <dl>
        <Rangee libelle={t('type')}>{kind}</Rangee>
        <Rangee libelle={t('creee')}>{fmt.date(agence?.created_at)}</Rangee>
        <Rangee libelle={t('biens')}>{fmt.nombre(demande.counts?.properties ?? 0)}</Rangee>
        <Rangee libelle={t('autres')}>{fmt.nombre(demande.counts?.other_requests ?? 0)}</Rangee>
      </dl>
    </Bloc>
  );
}

/** Une demande tranchée se lit : statut, date, par qui, commentaire. */
function DecisionTranchee({ demande }: { readonly demande: AdminAgencyUpgradeRequestDetail }) {
  const t = useTranslations('superAdmin.pages.upgradeRequests');
  const fmt = useFormatteurs();
  const par = nomDe(demande.reviewer) || demande.reviewer?.email || null;
  return (
    <div className="space-y-3" data-testid="decision-tranchee">
      <StatusBadge tone={TON_DE_L_ISSUE[demande.status]} label={t(`statut.${demande.status}`)} />
      <dl className="space-y-2 text-ui">
        <div>
          <dt className="text-detail text-muted-foreground">{t('demande.decision.decideeLe')}</dt>
          <dd className="text-foreground">{fmt.dateTime(demande.reviewed_at)}</dd>
        </div>
        {par ? (
          <div>
            <dt className="text-detail text-muted-foreground">{t('demande.decision.par')}</dt>
            <dd className="text-foreground">{par}</dd>
          </div>
        ) : null}
        {demande.review_comment ? (
          <div>
            <dt className="text-detail text-muted-foreground">{t('demande.decision.commentaire')}</dt>
            <dd className="whitespace-pre-wrap text-foreground">{demande.review_comment}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
