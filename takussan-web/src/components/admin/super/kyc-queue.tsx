'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { AlertTriangle, ArrowRight, ChevronRight, CircleCheckBig, Info, Send, ShieldCheck } from 'lucide-react';

import { RouvrirLeDossier } from '@/components/admin/super/kyc/RouvrirLeDossier';
import { BarreDeDecision, Geste, usePeutAgir } from '@/components/admin/super/briques';
import { DOCUMENTS_REQUIS, PiecesDuDossier } from '@/components/admin/super/kyc/PiecesDuDossier';
import { StatusBadge, type StatusTone } from '@/components/console';
import { KycEcheance } from '@/components/kyc/KycEcheance';
import { BoutonFlecheDeRetour } from '@/components/navigation-publique/FlecheDeRetour';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { attendreLaRelecture } from '@/lib/attendre-la-relecture';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminAgencyDetail, postKycReview } from '@/lib/queries/super-admin';
import { fetchDossierKyc, JOURS_D_ECHEANCE, postRappelKyc, type DossierKyc, type OngletKyc } from '@/lib/queries/file-kyc';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import type { KycDossierStatus } from '@/types/super-admin';
import { cn } from '@/lib/utils';
import { initiales } from '@/lib/fiche-publique';

/**
 * TCK-3085 (audit 09 § 4, décisions 1a et 3b) — la file KYC et sa décision : la liste des dossiers (à gauche au
 * bureau, l'écran de départ au téléphone) et le panneau du dossier (à droite, l'écran du dossier au téléphone), les
 * pièces DANS le panneau, et la barre de décision collante. La décision KYC est la seule porte de la vérification
 * d'une agence (1a) : la fiche d'agence y mène.
 *
 * Les quatre écritures (`verify`, `reject`, `reopen`, `remind`) passent par `<Geste>` avec le geste de LEUR route : aucune n'en
 * déclare (`admin/kyc/*`, refus par défaut), d'où la sentinelle `super_admin`.
 */

/** Le statut du dossier → le ton sémantique du DS (TCK-357). */
const KYC_STATUS_TONES: Record<KycDossierStatus, StatusTone> = {
  pending: 'neutral',
  submitted: 'attention',
  verified: 'success',
  rejected: 'danger',
};

/** Le seul état depuis lequel l'API accepte une décision (`KycWorkflowService::assertTransitionable()`). */
const STATUT_INSTRUISIBLE: KycDossierStatus = 'submitted';

/** Le plancher de `RejectKycDossierRequest` (`min:5`), vérifié à la source le 2026-08-27. */
const MOTIF_LONGUEUR_MIN = 5;

/** Au-delà, « attend depuis » passe en ocre (décision de la maquette, audit 09 § 4). */
const ATTENTE_LONGUE_H = 48;

/** Les motifs fréquents d'un rejet, en jetons qui préremplissent le champ (clés de `superAdmin.pages.kyc.motifs`). */
const MOTIFS_FREQUENTS = ['illisible', 'nomDifferent', 'expiree', 'nineaIncoherent'] as const;

/** Le marqueur DOM d'un libellé de sujet qui est un repli — cf. `nomDuSujet`. */
export const REPLI_SUJET_TESTID = 'kyc-subject-fallback';

/**
 * Les refus de workflow que CE panneau peut atteindre : le `message` serveur est de l'anglais codé en dur, le front
 * possède ces libellés (principe n° 5).
 */
const CODES_REFUS_KYC = {
  transitionRefusee: 'kyc.not_transitionable',
  documentsManquants: 'kyc.documents_missing',
  rappelTropTot: 'kyc.remind_too_soon',
} as const;

/**
 * Le libellé du sujet — et, quand ce n'en est pas un, le fait que c'est un REPLI (TCK-362).
 *
 * | ce que la réponse porte | libellé |
 * |---|---|
 * | `subject: {name}` | le nom |
 * | `subject: null` | « Agence supprimée (#12) » |
 * | `subject: {type: 'User'}` | « User #7 » |
 * | pas de clé `subject` | « Agence #12 » |
 */
export function nomDuSujet(
  dossier: Pick<DossierKyc, 'subject' | 'subject_id'>,
  t: (key: string, values?: Record<string, string>) => string,
): { libelle: string; repli: boolean } {
  const id = String(dossier.subject_id);
  if (dossier.subject === undefined) return { libelle: t('agencyUnknown', { id }), repli: true };
  if (dossier.subject === null) return { libelle: t('agencyFallback', { id }), repli: true };
  const nom = dossier.subject.name?.trim();
  if (nom) return { libelle: nom, repli: false };
  return { libelle: t('subjectFallback', { type: dossier.subject.type, id }), repli: true };
}

/** Depuis quand le dossier attend : heures sous un jour, jours au-delà ; « longue » au-delà de 48 h. */
export function attente(depuis: string | null | undefined, maintenant = Date.now()): { heures: number; jours: number; longue: boolean } | null {
  if (!depuis) return null;
  const ms = maintenant - new Date(depuis).getTime();
  if (!Number.isFinite(ms)) return null;
  const heures = Math.max(0, Math.floor(ms / 3_600_000));
  return { heures, jours: Math.floor(heures / 24), longue: heures > ATTENTE_LONGUE_H };
}

/** Jours civils jusqu'à une date (`AAAA-MM-JJ` ou ISO), arrondis vers le haut ; négatif si passée. */
function joursAvant(date: string | null | undefined, maintenant = Date.now()): number | null {
  if (!date) return null;
  const t = new Date(date).getTime();
  return Number.isFinite(t) ? Math.ceil((t - maintenant) / 86_400_000) : null;
}

function nombreDePieces(dossier: DossierKyc): number {
  return dossier.documents_count ?? DOCUMENTS_REQUIS.filter((type) => dossier.documents.some((d) => d.document_type === type)).length;
}

/** La pièce qui fait expirer un dossier vérifié : celle dont l'échéance est celle du dossier (la pièce du dirigeant d'ordinaire). */
function pieceQuiExpire(dossier: DossierKyc) {
  const jour = dossier.expires_at?.slice(0, 10);
  return dossier.documents.find((d) => d.document_expires_at && d.document_expires_at === jour);
}

function AttenteDuDossier({ dossier }: { readonly dossier: DossierKyc }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const a = attente(dossier.waiting_since ?? dossier.submitted_at);
  if (!a) return null;
  return (
    <span className={cn(a.longue && 'font-semibold text-warning')} data-testid="kyc-attente" data-longue={a.longue ? '' : undefined}>
      {a.jours >= 1 ? t('attendDepuisJours', { n: a.jours }) : t('attendDepuisHeures', { n: a.heures })}
    </span>
  );
}

/** La ligne d'état d'un dossier dans la liste, selon l'onglet. */
function SousLigne({ dossier, onglet }: { readonly dossier: DossierKyc; readonly onglet: OngletKyc }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const tDocuments = useTranslations('kyc.documents');
  const fmt = useFormatteurs();
  const pieces = t('piecesCompte', { n: String(nombreDePieces(dossier)), total: String(dossier.documents_required ?? DOCUMENTS_REQUIS.length) });
  if (onglet === 'expirent') {
    const jours = joursAvant(dossier.expires_at);
    const piece = pieceQuiExpire(dossier);
    return (
      <span className="font-semibold text-warning">
        {t('expireDans', { piece: piece ? tDocuments(piece.document_type) : t('leDossier'), n: jours ?? 0 })}
      </span>
    );
  }
  if (onglet === 'decides') {
    return <>{t(dossier.status === 'verified' ? 'verifieLe' : 'rejeteLe', { date: fmt.date(dossier.reviewed_at) })}</>;
  }
  if (onglet === 'a-completer') return <>{pieces}</>;
  return (
    <>
      {pieces} · <AttenteDuDossier dossier={dossier} />
    </>
  );
}

const PREMIERE_AGENCE_PARTAGEE = (d: DossierKyc) => d.shared_identifiers?.ninea?.[0]?.name;

/**
 * La liste de la file : une ligne par dossier, plus ancien d'abord. Au bureau elle est la colonne de gauche ; au
 * téléphone, l'écran de départ (une ligne ouvre l'écran du dossier, `?dossier=<id>`).
 */
export function ListeDesDossiersKyc({
  dossiers,
  onglet,
  selectedId,
  ouvertAuBureau = null,
  onSelect,
}: {
  readonly dossiers: readonly DossierKyc[];
  readonly onglet: OngletKyc;
  readonly selectedId: number | null;
  /** Le dossier que le bureau ouvre de lui-même (le premier) quand l'URL n'en nomme aucun : marqué au bureau seulement. */
  readonly ouvertAuBureau?: number | null;
  readonly onSelect: (dossier: DossierKyc) => void;
}) {
  const t = useTranslations('superAdmin.pages.kyc');
  return (
    <section className="overflow-hidden border-y border-border bg-card max-xl:-mx-4 xl:rounded-xl xl:border" aria-label={t('tableCaption')}>
      <p className="flex h-9 items-center border-b border-border px-4 text-[0.6875rem] font-semibold uppercase tracking-[0.05em] text-muted-foreground max-xl:text-detail">
        {t(onglet === 'expirent' ? 'ordreEcheance' : onglet === 'decides' ? 'ordreRecent' : 'ordreAncien')}
      </p>
      <ul>
        {dossiers.map((dossier) => {
          const sujet = nomDuSujet(dossier, t);
          const partage = onglet === 'a-instruire' ? PREMIERE_AGENCE_PARTAGEE(dossier) : undefined;
          const choisi = selectedId === dossier.id;
          const auBureau = !choisi && ouvertAuBureau === dossier.id;
          return (
            <li key={dossier.id} className="border-b border-border last:border-b-0">
              <button
                type="button"
                onClick={() => onSelect(dossier)}
                aria-current={choisi ? 'true' : undefined}
                data-testid={`kyc-dossier-${dossier.id}`}
                className={cn(
                  'flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset max-xl:min-h-18',
                  choisi && 'bg-primary/[0.06] shadow-[inset_2px_0_0_var(--primary)]',
                  auBureau && 'xl:bg-primary/[0.06] xl:shadow-[inset_2px_0_0_var(--primary)]',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold max-xl:text-base" data-testid={sujet.repli ? REPLI_SUJET_TESTID : undefined}>
                    {sujet.libelle}
                  </span>
                  <span className="mt-0.5 block truncate text-detail text-muted-foreground max-xl:text-sm">
                    <SousLigne dossier={dossier} onglet={onglet} />
                  </span>
                  {/* Clôture (2026-12-04, TCK-3085) — la maquette ne dessine cette ligne qu'au téléphone : au bureau, le dossier
                      ouvert à côté porte déjà l'avis des identifiants partagés, et la ligne passerait de 64 à 75,6 px. */}
                  {partage ? (
                    <span className="mt-0.5 block truncate text-detail font-medium text-warning max-xl:text-[0.8125rem] xl:hidden">
                      ⚠ {t('nineaDejaPorte', { agence: partage })}
                    </span>
                  ) : null}
                </span>
                <ChevronRight className="size-4 flex-none text-muted-foreground max-xl:size-5 stroke-2" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Un avis du panneau : `alerte` (ocre), `info` (neutre — une décision prise ailleurs n'est pas une erreur). */
function Avis({
  ton = 'alerte',
  titre,
  children,
  testid,
  action,
}: {
  readonly ton?: 'alerte' | 'info';
  readonly titre: ReactNode;
  readonly children?: ReactNode;
  readonly testid?: string;
  /** Fidélité TCK-3085 — le lien de l'avis, à droite du texte (sous lui au téléphone). */
  readonly action?: ReactNode;
}) {
  const Icone = ton === 'info' ? Info : AlertTriangle;
  return (
    <div
      role={ton === 'info' ? 'status' : undefined}
      data-testid={testid}
      data-ton={ton}
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[0.8125rem] leading-normal max-md:flex-wrap max-md:text-sm',
        ton === 'alerte' ? 'border-warning/30 bg-warning/[0.08]' : 'border-border bg-muted/50',
      )}
    >
      <Icone className={cn('mt-0.5 size-4 flex-none', ton === 'alerte' ? 'text-warning' : 'text-muted-foreground')} strokeWidth={1.9} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{titre}</p>
        {children ? <div className="mt-0.5 text-encre-douce">{children}</div> : null}
      </div>
      {action ? <div className="flex-none self-center max-md:basis-full max-md:pl-6.5">{action}</div> : null}
    </div>
  );
}

/** « NINEA déjà porté par … » : un signal pour la revue, jamais un refus (TCK-601). */
function IdentifiantsPartages({ dossier }: { readonly dossier: DossierKyc }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const tPartages = useTranslations('kyc.sharedIdentifiers');
  const shared = dossier.shared_identifiers;
  if (!shared) return null;
  const lignes = (['ninea', 'rib_pro'] as const).map((cle) => ({ cle, agences: shared[cle] ?? [] })).filter((l) => l.agences.length > 0);
  if (lignes.length === 0) return null;
  return (
    <div className="space-y-2" data-testid="kyc-shared-identifiers">
      {lignes.map(({ cle, agences }) => (
        <Avis
          key={cle}
          titre={t('identifiantDejaPorte', { identifiant: tPartages(cle), agences: agences.map((a) => a.name).join(', ') })}
          action={agences.map((agence, i) => (
            <span key={agence.id}>
              {i > 0 ? ', ' : null}
              <Geste geste="platform.agencies.view">
                <Link href={`/super-admin/agencies/${agence.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                  {t('voirLAgence', { agence: agence.name })}
                </Link>
              </Geste>
            </span>
          ))}
        >
          {t('identifiantPartageAide', { identifiant: tPartages(cle) })}
        </Avis>
      ))}
    </div>
  );
}

type Decision = { statut: KycDossierStatus; a: string | null };

/**
 * Le panneau du dossier — en-tête (agence → fiche), avis, pièces, échéances, puis la barre de décision collante.
 *
 * ⚠ Le motif ne se remet PAS à zéro ici : l'appelant monte ce panneau avec `key={dossier.id}`, donc changer de
 * dossier le remonte et l'état repart vide. Sans elle, un motif saisi pour un dossier partirait avec la décision d'un
 * AUTRE (gardé par « changer de dossier vide le motif »).
 */
export function KycDecisionPanel({
  dossier,
  onDone,
  onRetour,
  repli,
  decideAilleurs: decideAilleursEpingle = false,
  onDecideAilleurs,
}: {
  readonly dossier: DossierKyc | null;
  readonly onDone: () => void;
  /** Le retour à la file (en-tête du téléphone, « ← Keur Immo Mbour »). */
  readonly onRetour?: () => void;
  /** Fidélité TCK-3085 — l'URL de la file, repli de la flèche de la barre de la coque au téléphone. */
  readonly repli?: string;
  /**
   * La page a épinglé ce dossier parce qu'il a été décidé ailleurs : `dossier` est alors l'état relu (`show`), et
   * l'avis se lit dessus. L'épingle vit dans la page, pas ici : la file relue n'a plus ce dossier, et le panneau ne
   * doit ni basculer sur un autre ni perdre l'avis.
   */
  readonly decideAilleurs?: boolean;
  /** Une décision prise ailleurs : le dossier relu, pour que la page l'épingle AVANT de relire la file. */
  readonly onDecideAilleurs?: (frais: DossierKyc) => void;
}) {
  const t = useTranslations('superAdmin.pages.kyc');
  const tStatus = useTranslations('kyc.status');
  const tDocuments = useTranslations('kyc.documents');
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  // Sans le geste, « ⋯ » ne doit pas ouvrir une section vide : la ligne n'est déclarée que si elle sera rendue.
  const peutOuvrirLaFiche = usePeutAgir('platform.agencies.view');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'repos' | 'confirmer' | 'deplier'>('repos');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [decisionLocale, setDecideAilleurs] = useState<Decision | null>(null);
  const decideAilleurs: Decision | null =
    decisionLocale ?? (decideAilleursEpingle && dossier ? { statut: dossier.status, a: dossier.reviewed_at } : null);
  const [prevenue, setPrevenue] = useState(false);

  const instruisible = dossier?.status === STATUT_INSTRUISIBLE && decideAilleurs === null;
  const agenceId = dossier?.subject ? dossier.subject.id : null;

  /*
   * L'état de l'agence, pour la phrase de « Vérifier » : une agence SUSPENDUE devient vérifiée mais le reste
   * (`KycWorkflowService::verify`, garde de TCK-3080). Même clé que la fiche d'agence : une seule lecture.
   */
  const agence = useQuery({
    queryKey: ['super-admin', 'agency', agenceId],
    queryFn: () => fetchAdminAgencyDetail(agenceId as number),
    enabled: instruisible && agenceId !== null,
    staleTime: 60_000,
  });

  const invaliderLaFile = () => queryClient.invalidateQueries({ queryKey: ['super-admin', 'kyc'] });

  const mutation = useMutation({
    mutationFn: ({ action }: { action: 'verify' | 'reject' }) => {
      if (!dossier) throw new Error('kyc:no-dossier-selected');
      return postKycReview(dossier.id, action, action === 'reject' ? reason.trim() : undefined);
    },
    onSuccess: async () => {
      setReason('');
      setError(null);
      setMode('repos');
      /*
       * La file ET le compteur (`['super-admin', 'kyc']` est un préfixe : pages, compte de la coque), et les tuiles de
       * l'accueil (une vérification bascule l'agence en `is_verified`).
       */
      // Attendues : la page choisit le dossier suivant dans la file relue, l'ancienne lui rendrait celui-ci.
      await attendreLaRelecture(queryClient, ['super-admin', 'kyc'], ['super-admin', 'system-metrics'], ...(agenceId !== null ? [['super-admin', 'agency', agenceId]] : []));
      onDone();
    },
    /*
     * Une décision prise ailleurs (422 `kyc.not_transitionable`, ou 409) n'est pas une erreur de l'opérateur : un
     * avis neutre dit ce qui a été décidé, la file est rafraîchie, et rien n'est envoyé deux fois.
     */
    onError: async (err: ApiError) => {
      const code = err.codeMetier;
      if (dossier && (err.status === 409 || (err.status === 422 && code === CODES_REFUS_KYC.transitionRefusee))) {
        setMode('repos');
        setError(null);
        try {
          const frais = await fetchDossierKyc(dossier.id);
          setDecideAilleurs({ statut: frais.data.status, a: frais.data.reviewed_at });
          onDecideAilleurs?.(frais.data);
        } catch {
          setDecideAilleurs({ statut: dossier.status, a: null });
          onDecideAilleurs?.(dossier);
        }
        // Après l'épingle : la file relue n'a plus ce dossier.
        void invaliderLaFile();
        return;
      }
      if (err.status === 422 && code === CODES_REFUS_KYC.documentsManquants) {
        setError(t('incompleteDossier'));
        void invaliderLaFile();
        return;
      }
      setError(messageErreur(err, t('decisionFailed')));
    },
  });

  const rappel = useMutation({
    mutationFn: () => {
      if (!dossier) throw new Error('kyc:no-dossier-selected');
      return postRappelKyc(dossier.id);
    },
    onSuccess: () => {
      setPrevenue(true);
      setError(null);
      void invaliderLaFile();
    },
    onError: (err: ApiError) => {
      setError(err.status === 422 && err.codeMetier === CODES_REFUS_KYC.rappelTropTot ? t('rappelTropTot') : messageErreur(err, t('rappelEchoue')));
    },
  });

  if (!dossier) {
    return (
      <aside className="rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-border">
        <ShieldCheck className="mb-3 size-5 stroke-2" aria-hidden="true" />
        {t('selectRow')}
      </aside>
    );
  }

  const sujet = nomDuSujet(dossier, t);
  const fournies = nombreDePieces(dossier);
  const motifTropCourt = reason.trim().length < MOTIF_LONGUEUR_MIN;
  const joursEcheance = dossier.status === 'verified' ? joursAvant(dossier.expires_at) : null;
  const expireBientot = joursEcheance !== null && joursEcheance <= JOURS_D_ECHEANCE;
  const pieceEchue = expireBientot ? pieceQuiExpire(dossier) : undefined;
  const premierPartage = PREMIERE_AGENCE_PARTAGEE(dossier);
  const rappelsAuto = Array.isArray(dossier.metadata?.expiry_reminders) ? (dossier.metadata.expiry_reminders as unknown[]).filter((j): j is number => typeof j === 'number') : [];
  const rappelsManuels = Array.isArray(dossier.metadata?.manual_reminders) ? (dossier.metadata.manual_reminders as unknown[]).filter((d): d is string => typeof d === 'string') : [];

  const verifier = () => {
    // Un second clic pendant l'envoi ne renvoie rien (le bouton est aussi désactivé).
    if (mutation.isPending) return;
    mutation.mutate({ action: 'verify' });
  };

  const rejeter = () => {
    if (mutation.isPending) return;
    // `.trim()` des deux côtés : `TrimStrings` replierait six espaces en vide, et l'audit journaliserait les espaces.
    if (motifTropCourt) {
      setError(t('reasonRequired', { min: String(MOTIF_LONGUEUR_MIN) }));
      return;
    }
    mutation.mutate({ action: 'reject' });
  };

  const annuler = () => {
    setMode('repos');
    setError(null);
  };

  const statutAgence = agence.data?.data.status;
  const consequence =
    agence.isPending && agenceId !== null ? null : statutAgence === 'suspended' ? (
      t.rich('consequenceSuspendue', { nom: sujet.libelle, b: (c) => <strong className="font-semibold">{c}</strong> })
    ) : statutAgence === undefined ? (
      // L'état de l'agence n'a pas pu être lu : la phrase ne promet rien qu'elle ne sache.
      t.rich('consequenceNeutre', { nom: sujet.libelle, b: (c) => <strong className="font-semibold">{c}</strong> })
    ) : (
      t.rich('consequence', { nom: sujet.libelle, b: (c) => <strong className="font-semibold">{c}</strong> })
    );

  const erreur = error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;

  // Lot fidélité 5 — au téléphone, « Vérifier… » et « Rejeter… » ouvrent la FEUILLE DU BAS de la maquette
  // (`console-f09-kyc` a-3, a-4) sur l'écran du dossier, barre au repos derrière ; au bureau, la barre se déplie (TCK-3044).
  // Les gestes ne changent pas : mêmes boutons, même `Geste`, motif obligatoire au rejet.
  const tactile = telephone ? 'h-11 flex-1 rounded-md px-4 text-corps leading-normal' : 'md:px-3';
  const messageVerifier = (
    <div data-testid="kyc-recapitulatif" className={cn('space-y-1', telephone && 'space-y-3')}>
      {telephone ? null : <p className="font-semibold xl:hidden">{t('verifierTitre', { nom: sujet.libelle })}</p>}
      {consequence === null ? (
        <Skeleton className="h-4 w-64 max-w-full rounded" aria-hidden="true" />
      ) : (
        <p className={cn(telephone && 'text-corps leading-relaxed')}>{consequence}</p>
      )}
      {premierPartage ? <p className={cn('text-warning', telephone && 'text-[0.875rem]')}>⚠ {t('rappelPartage', { agence: premierPartage })}</p> : null}
      {erreur}
    </div>
  );
  const actionsVerifier = (
    <>
      <Button type="button" variant={telephone ? 'outline' : 'ghost'} onClick={annuler} className={tactile}>
        {t('annuler')}
      </Button>
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Button type="button" onClick={verifier} disabled={mutation.isPending || consequence === null} className={tactile}>
          {t('verify')}
        </Button>
      </Geste>
    </>
  );
  const contenuRejeter = (
    <>
      {telephone ? null : <p className="text-sm font-semibold">{t('rejeterTitre', { nom: sujet.libelle })}</p>}
      <div>
        <p className={cn('mb-1.5 text-[0.8125rem] font-medium', telephone && 'mb-2 text-[0.875rem]')}>{t('motifsFrequents')}</p>
        <div className={cn('flex flex-wrap gap-1.5', telephone && 'gap-2')}>
          {[...MOTIFS_FREQUENTS.map((m) => t(`motifs.${m}`)), ...(dossier.rejection_reason ? [dossier.rejection_reason] : [])].map((texte, i) => (
            <button
              key={`${i}-${texte}`}
              type="button"
              aria-pressed={reason === texte}
              onClick={() => {
                setReason(texte);
                setError(null);
              }}
              className={cn(
                'inline-flex h-7 max-w-full items-center truncate rounded-full border px-3 text-detail font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring max-md:h-9 max-md:text-sm',
                reason === texte ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-encre-douce hover:bg-muted',
              )}
              title={i >= MOTIFS_FREQUENTS.length ? t('motifPrecedent') : undefined}
            >
              {i >= MOTIFS_FREQUENTS.length ? `${t('motifPrecedent')} : ${texte}` : texte}
            </button>
          ))}
        </div>
      </div>
      <label className={cn('block space-y-1.5 text-[0.8125rem] font-medium', telephone && 'text-[0.875rem]')}>
        <span>{t('reasonLabel', { min: String(MOTIF_LONGUEUR_MIN) })}</span>
        <Textarea profil="texte-long" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('reasonPlaceholder')} rows={3} />
      </label>
      {telephone ? <p className="text-[0.8125rem] text-muted-foreground">{t('rejetAide')}</p> : null}
      {erreur}
    </>
  );
  const actionsRejeter = (
    <>
      <Button type="button" variant={telephone ? 'outline' : 'ghost'} onClick={annuler} className={tactile}>
        {t('annuler')}
      </Button>
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Button type="button" variant="destructive" onClick={rejeter} disabled={mutation.isPending} className={tactile}>
          {telephone ? null : <Send className="size-3.5 stroke-2" aria-hidden="true" />}
          {t('envoyerLeRejet')}
        </Button>
      </Geste>
    </>
  );

  let barre: ReactNode = null;
  const feuille: ReactNode =
    telephone && instruisible ? (
      <FeuilleDuBas
        open={mode !== 'repos'}
        onOpenChange={(ouverte) => !ouverte && annuler()}
        titre={mode === 'deplier' ? t('rejeterTitreCourt') : t('verifierTitre', { nom: sujet.libelle })}
        pied={<div className="flex gap-2">{mode === 'deplier' ? actionsRejeter : actionsVerifier}</div>}
        data-testid="kyc-feuille-de-decision"
      >
        {mode === 'deplier' ? <div className="space-y-4">{contenuRejeter}</div> : messageVerifier}
      </FeuilleDuBas>
    ) : null;
  if (instruisible && mode === 'confirmer' && !telephone) {
    barre = (
      <BarreDeDecision
        mode="confirmer"
        icone={<CircleCheckBig className="size-5 text-success" strokeWidth={1.75} aria-hidden="true" />}
        message={messageVerifier}
        actions={actionsVerifier}
      />
    );
  } else if (instruisible && mode === 'deplier' && !telephone) {
    barre = (
      <BarreDeDecision
        mode="deplier"
        contenu={contenuRejeter}
        message={<span className="text-detail">{t('rejetAide')}</span>}
        actions={actionsRejeter}
      />
    );
  } else if (instruisible) {
    barre = (
      <BarreDeDecision
        raison={fournies < DOCUMENTS_REQUIS.length || error !== null}
        message={
          <>
            {fournies >= DOCUMENTS_REQUIS.length ? t('dossierComplet', { n: fournies, total: DOCUMENTS_REQUIS.length }) : t('dossierIncomplet', { n: fournies, total: DOCUMENTS_REQUIS.length })}
            {erreur}
          </>
        }
        actions={
          <Geste geste={GESTE_SUPER_ADMIN}>
            <Button type="button" variant="outline" onClick={() => { setMode('deplier'); setError(null); }} className="max-md:h-11 md:px-3">
              {t('rejeterEllipse')}
            </Button>
            <Button type="button" onClick={() => { setMode('confirmer'); setError(null); }} className="max-md:h-11 md:px-3">
              {t('verifierEllipse')}
            </Button>
          </Geste>
        }
      />
    );
  } else if (expireBientot && decideAilleurs === null) {
    barre = (
      <BarreDeDecision
        raison
        message={
          <>
            {t('rienADeciderEcheance')}
            {erreur}
          </>
        }
        actions={
          prevenue ? (
            <p className="text-sm font-medium text-success" role="status">
              {t('agencePrevenue')}
            </p>
          ) : (
            <Geste geste={GESTE_SUPER_ADMIN}>
              <Button type="button" onClick={() => !rappel.isPending && rappel.mutate()} disabled={rappel.isPending} className="max-md:h-11 md:px-3">
                <Send className="size-3.5 stroke-2" aria-hidden="true" />
                {t('prevenirLAgence')}
              </Button>
            </Geste>
          )
        }
      />
    );
  }

  return (
    <aside className="flex min-w-0 flex-col rounded-xl bg-card ring-1 ring-border max-xl:-mx-4 max-xl:rounded-none max-xl:ring-0" data-testid="kyc-decision-panel">
      {/* Téléphone : « ← Keur Immo Mbour » est la barre de la COQUE (en-tête de détail déclaré, maquette `console-f09-kyc`
          a-1) ; tablette : l'écran du dossier pose sa propre barre. */}
      {/* Coque gelée (2026-12-04) — « Ouvrir la fiche », masqué dans le panneau au téléphone, passe derrière « ⋯ » de la
          barre : aucune sortie ne se perd. */}
      {onRetour && telephone ? (
        <DeclarerEnTete
          forme="detail"
          titre={sujet.libelle}
          repli={repli}
          actions={
            agenceId !== null && peutOuvrirLaFiche ? (
              <Link href={`/super-admin/agencies/${agenceId}`} className="flex h-11 items-center rounded-lg px-2 text-corps text-foreground hover:bg-muted">
                {t('ouvrirLaFiche')}
              </Link>
            ) : undefined
          }
        />
      ) : null}
      {onRetour ? (
        <div className="hidden h-14 items-center gap-1 border-b border-border pr-4 md:flex xl:hidden">
          <BoutonFlecheDeRetour libelle={t('retourALaFile')} onClick={onRetour} />
          <h2 className="min-w-0 flex-1 truncate text-[1.0625rem] font-semibold" data-testid={sujet.repli ? REPLI_SUJET_TESTID : undefined}>
            {sujet.libelle}
          </h2>
        </div>
      ) : null}

      <div className={cn('flex items-center gap-3 border-b border-border px-5 py-3.5', onRetour && 'max-xl:border-b-0 max-xl:px-4 max-xl:pb-0')}>
        {/* Maquette : le monogramme de l'agence, 40 px, au bureau. */}
        <span aria-hidden="true" className="hidden size-[2.5rem] flex-none items-center justify-center rounded-lg bg-primary/10 text-onglet font-semibold text-primary-deep xl:inline-flex">
          {initiales(sujet.libelle)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className={cn('truncate text-[1.0625rem] font-semibold', onRetour && 'max-xl:hidden')} data-testid={sujet.repli ? REPLI_SUJET_TESTID : undefined}>
            {sujet.libelle}
          </h2>
          <p className="truncate text-[0.8125rem] text-muted-foreground max-xl:text-[0.9375rem] max-xl:text-foreground">
            {[
              agence.data?.data.address?.city,
              dossier.status === 'submitted' && dossier.submitted_at ? t('soumisLe', { date: fmt.date(dossier.submitted_at) }) : null,
              dossier.status !== 'submitted' && dossier.reviewed_at ? t(dossier.status === 'verified' ? 'verifieLe' : 'rejeteLe', { date: fmt.date(dossier.reviewed_at) }) : null,
              (dossier.status === 'verified' || dossier.status === 'rejected') && dossier.reviewer ? t('decidePar', { nom: dossier.reviewer.name }) : null,
              t('dossierRef', { id: String(dossier.id) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <StatusBadge tone={KYC_STATUS_TONES[dossier.status] ?? 'neutral'} label={tStatus(dossier.status)} />
        {agenceId !== null ? (
          <Geste geste="platform.agencies.view">
            <Link href={`/super-admin/agencies/${agenceId}`} className="flex flex-none items-center gap-1 text-[0.8125rem] font-medium text-primary hover:underline max-md:hidden">
              {t('ouvrirLaFiche')}
              <ArrowRight className="size-3.5 stroke-2" aria-hidden="true" />
            </Link>
          </Geste>
        ) : null}
      </div>

      <div className="space-y-4 px-5 py-4 max-xl:px-4">
        {decideAilleurs ? (
          <Avis ton="info" testid="kyc-decide-ailleurs" titre={decideAilleurs.a ? t('decideAilleursA', { heure: fmt.heure(decideAilleurs.a), statut: tStatus(decideAilleurs.statut).toLowerCase() }) : t('decideAilleurs', { statut: tStatus(decideAilleurs.statut).toLowerCase() })}>
            {t('decideAilleursAide')}
          </Avis>
        ) : (
          <IdentifiantsPartages dossier={dossier} />
        )}

        {expireBientot ? (
          <Avis titre={t(joursEcheance !== null && joursEcheance < 0 ? 'pieceEchue' : 'pieceExpireLe', { piece: pieceEchue ? tDocuments(pieceEchue.document_type) : t('leDossier'), date: fmt.date(dossier.expires_at), n: Math.max(0, joursEcheance ?? 0) })} testid="kyc-echeance-proche">
            {t('perteDeVerification')}
          </Avis>
        ) : null}

        <PiecesDuDossier documents={dossier.documents} />

        {/* TCK-601 — un dossier vérifié a une fin de validité. */}
        <KycEcheance kind="dossier" value={dossier.expires_at} />

        {expireBientot ? (
          <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-detail text-muted-foreground" data-testid="kyc-rappels">
            {t('canalDuRappel')} · {rappelsAuto.length > 0 ? t('dernierRappelAuto', { jours: String(Math.min(...rappelsAuto)) }) : t('aucunRappelAuto')}
            {rappelsManuels.length > 0 ? ` · ${t('dernierRappelManuel', { date: fmt.date(rappelsManuels[rappelsManuels.length - 1]) })}` : null}
          </p>
        ) : null}

        {dossier.rejection_reason && mode !== 'deplier' ? <p className="rounded-lg bg-muted p-3 text-sm text-foreground">{t('previousReason', { reason: dossier.rejection_reason })}</p> : null}

        {/* TCK-3714 — la vérification donnée à tort se retire d'ici, et de nulle part ailleurs. */}
        {dossier.status === 'verified' && decideAilleurs === null ? <RouvrirLeDossier dossier={dossier} nom={sujet.libelle} onRouvert={onDone} /> : null}
        {!instruisible && !expireBientot ? <p className="text-sm text-muted-foreground">{t('notReviewable')}</p> : null}
        {!barre ? erreur : null}
      </div>

      {barre}
      {feuille}
    </aside>
  );
}
