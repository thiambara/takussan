'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { AlertTriangle, ArrowRight, CircleCheck, CircleX, FileCheck2, FileUp, Loader2, ShieldCheck } from 'lucide-react';

import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { PhraseDAction } from '@/components/admin/super/PhraseDAction';
import { usePeutAgir } from '@/components/admin/super/briques';
import { lienPermis } from '@/components/admin/super/accueil/liens';
import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { initialesDe } from '@/components/admin/super/utilisateurs/personne';
import { useQui } from '@/components/admin/super/utilisateurs/useQui';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { Button } from '@/components/ui/button';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs, type Formatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import {
  fetchPrivacyRequestActivity,
  prepareDataExportForRequest,
  privacyRequestKeys,
  updatePrivacyRequest,
  type CompteTrouve,
} from '@/lib/queries/privacy-requests';
import { cn } from '@/lib/utils';
import { PRIVACY_REQUEST_STATUSES, type PrivacyRequest, type PrivacyRequestStatus } from '@/types/privacy-request';

import { CLASSE_DU_TON, demandeOuverte, tonDEcheance } from './echeance';
import { RechercheDeCompte } from './RechercheDeCompte';

/** Les formats que l'API accepte pour la preuve (mêmes `mimes` que les pièces, ADR-0044). */
const PROOF_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,application/pdf,image/jpeg,image/png,image/webp,image/heic';
/** TCK-2150 (P222.06) — `UpdatePrivacyRequestRequest::PROOF_MAX_KB` (10240 Ko). La preuve part telle quelle. */
export const PROOF_MAX_MB = 10;
const PROOF_MAX_BYTES = PROOF_MAX_MB * 1024 * 1024;

/** Un export encore en file ou en préparation répondra la demande de lui-même (`PrivacyRegistryObserver`). */
const EXPORT_EN_COURS = new Set(['queued', 'processing']);

export const TON_DU_STATUT: Record<PrivacyRequestStatus, StatusTone> = {
  received: 'neutral',
  // Clôture finale (2026-12-04) — la maquette `console-f09-droits` pose « En cours » en terracotta profond, pas en bleu.
  in_progress: 'primary',
  answered: 'success',
  rejected: 'neutral',
  withdrawn: 'neutral',
};

/** La taille d'un fichier dans la locale active (`Intl`, unité courte) — jamais d'unité écrite en dur. */
export function tailleLisible(octets: number, fmt: Formatteurs): string {
  if (octets < 1024 * 1024) {
    return fmt.nombre(Math.max(1, Math.round(octets / 1024)), { style: 'unit', unit: 'kilobyte', unitDisplay: 'short', maximumFractionDigits: 0 });
  }
  return fmt.nombre(octets / (1024 * 1024), { style: 'unit', unit: 'megabyte', unitDisplay: 'short', maximumFractionDigits: 1 });
}

const JOUR_MOIS = { day: 'numeric', month: 'short' } as const;

function Titre({ children }: { readonly children: ReactNode }) {
  return <h3 className="mb-2 text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">{children}</h3>;
}

function Encart({ children, className, ...props }: { readonly children: ReactNode; readonly className?: string; readonly 'data-testid'?: string }) {
  return (
    <div className={cn('rounded-lg border border-border bg-muted/40 px-4 py-3', className)} {...props}>
      {children}
    </div>
  );
}

function LienFleche({ href, children }: { readonly href: string; readonly children: ReactNode }) {
  return (
    <Link href={href} className="mt-2 inline-flex items-center gap-1 text-ui font-medium text-primary underline-offset-4 hover:underline">
      {children}
      <ArrowRight className="size-3.5 stroke-2" aria-hidden="true" />
    </Link>
  );
}

interface PanneauDeDemandeProps {
  readonly demande: PrivacyRequest | null;
  readonly onFermer: () => void;
  /** La ligne que l'API a rendue après une écriture : le panneau la garde, même si elle quitte l'onglet. */
  readonly onMiseAJour: (demande: PrivacyRequest) => void;
}

/**
 * TCK-3089 (décision 6a) — **le panneau de traitement d'une demande, par type** : ce qui est demandé, qui la fait (le
 * compte reconnu, « Ouvrir sa fiche » par l'inventaire), **ce qui répond à la demande** — l'export à préparer
 * (accès, portabilité), l'effacement planifié et ses obligations (effacement), la fiche (rectification, opposition)
 * —, puis la preuve de la réponse et le journal de la demande.
 *
 * Les gestes (préparer l'export, rattacher un compte, garder la preuve) sont ceux de routes `super_admin` : jugés par
 * `usePeutAgir(GESTE_SUPER_ADMIN)`. Le panneau n'est ouvert qu'au bureau : le téléphone lit la file sans saisie.
 */
export function PanneauDeDemande({ demande, onFermer, onMiseAJour }: PanneauDeDemandeProps) {
  const t = useTranslations('superAdmin.privacyRequests');
  const fmt = useFormatteurs();

  const titre = demande ? t('panneau.titre', { type: t(`type.${demande.type}`), nom: demande.requester_name }) : '';
  const ton = demande ? tonDEcheance(demande) : 'close';
  const sousTitre = demande ? (
    <span className="flex flex-wrap items-center gap-2">
      {ton === 'close' ? (
        <StatusBadge tone={TON_DU_STATUT[demande.status]} label={t(`status.${demande.status}`)} />
      ) : (
        <span className={cn('text-ui font-semibold tabular-nums', CLASSE_DU_TON[ton])} data-testid="panneau-echeance">
          {t('panneau.echeance', { quand: phraseDEcheance(t, demande.days_left ?? 0), date: fmt.date(demande.due_at, JOUR_MOIS) })}
        </span>
      )}
      <span>{t('panneau.recue', { date: fmt.date(demande.received_at, JOUR_MOIS), canal: t(`canalPhrase.${demande.channel}`) })}</span>
    </span>
  ) : undefined;

  return (
    <PanneauDroit
      open={demande !== null}
      onOpenChange={(ouvert) => {
        if (!ouvert) onFermer();
      }}
      titre={titre}
      sousTitre={sousTitre}
      data-testid="panneau-demande"
      // Clôture finale (2026-12-04) — la maquette `console-f09-droits` a-1 et a-2 dessine le panneau à 460 px (le jeton
      // `w-panneau` en vaut 480, ADR-0142 « La coque gelée » : c'est l'appelant qui fixe la largeur).
      className="xl:w-[28.75rem]!"
    >
      {demande ? <ContenuDuPanneau key={demande.id} demande={demande} onMiseAJour={onMiseAJour} /> : null}
    </PanneauDroit>
  );
}

export function phraseDEcheance(t: ReturnType<typeof useTranslations<'superAdmin.privacyRequests'>>, jours: number): string {
  if (jours < 0) return t('echeance.retard', { jours: -jours });
  if (jours === 0) return t('echeance.aujourdhui');
  return t('echeance.dans', { jours });
}

function ContenuDuPanneau({ demande, onMiseAJour }: { readonly demande: PrivacyRequest; readonly onMiseAJour: (d: PrivacyRequest) => void }) {
  const t = useTranslations('superAdmin.privacyRequests');
  const tCommon = useTranslations('common');
  const fmt = useFormatteurs();
  const qui = useQui();
  const peut = useAutorisation();
  const ecrit = usePeutAgir(GESTE_SUPER_ADMIN);
  const garde = useGardeDoubleFacteur();
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const queryClient = useQueryClient();

  const ouverte = demandeOuverte(demande);
  const fiche = demande.user ? lienPermis(`/super-admin/users/${demande.user.id}`, peut) : null;

  const [rattacher, setRattacher] = useState(false);
  const [compte, setCompte] = useState<CompteTrouve | null>(null);
  const [statut, setStatut] = useState<PrivacyRequestStatus>(demande.status);
  const [resume, setResume] = useState(demande.response_summary ?? '');
  const [preuve, setPreuve] = useState<File | null>(null);
  const [preuveTropLourde, setPreuveTropLourde] = useState<string | null>(null);

  const journal = useQuery({
    queryKey: privacyRequestKeys.activity(demande.id),
    queryFn: () => fetchPrivacyRequestActivity(demande.id),
    staleTime: 10_000,
  });

  const apres = async (ligne: PrivacyRequest | null) => {
    if (ligne) onMiseAJour(ligne);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: privacyRequestKeys.all }),
      // La file « À traiter » de l'accueil et la pastille de la colonne lisent le même compte : il suit la réponse.
      queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE }),
    ]);
  };

  const exporter = useMutation<unknown, ApiError>({
    mutationFn: () => avecGardeDoubleFacteur(() => prepareDataExportForRequest(demande.user!.id, demande.id), garde),
    onSuccess: async () => {
      toast.add({ title: t('reponse.export.prepare'), type: 'success' });
      await apres(null);
    },
  });

  const lier = useMutation<PrivacyRequest, ApiError>({
    mutationFn: () => avecGardeDoubleFacteur(() => updatePrivacyRequest(demande.id, { user_id: compte!.id }), garde),
    onSuccess: async (ligne) => {
      setRattacher(false);
      setCompte(null);
      toast.add({ title: t('compte.rattache'), type: 'success' });
      await apres(ligne);
    },
  });

  const enregistrer = useMutation<PrivacyRequest, ApiError, PrivacyRequestStatus | null>({
    mutationFn: (versStatut) => avecGardeDoubleFacteur(() => updatePrivacyRequest(demande.id, {
      ...(versStatut && versStatut !== demande.status ? { status: versStatut } : {}),
      ...(resume !== (demande.response_summary ?? '') ? { response_summary: resume } : {}),
      proof: preuve,
    }), garde),
    onSuccess: async (ligne) => {
      setPreuve(null);
      setStatut(ligne.status);
      toast.add({ title: t('update.success'), type: 'success' });
      await apres(ligne);
    },
  });

  // Une demande liée dont l'export ou l'effacement suit son cours est répondue par l'application (TCK-1435).
  const reponduePar: 'export' | 'effacement' | null = !ouverte
    ? null
    : demande.erasure && demande.erasure.cancellable_until !== null
      ? 'effacement'
      : demande.data_export && EXPORT_EN_COURS.has(demande.data_export.status ?? '')
        ? 'export'
        : null;
  const inchange = statut === demande.status && resume === (demande.response_summary ?? '') && preuve === null;
  const erreurPreuve = preuveTropLourde
    ? t('fields.proofTooLarge', { max: PROOF_MAX_MB, files: preuveTropLourde })
    : enregistrer.error?.validationErrors?.proof?.[0];

  const nom = demande.user?.name ?? demande.requester_name;
  const ligneDuCompte = demande.user
    ? [qui(demande.user.who, 'liste'), demande.requester_contact].filter(Boolean).join(' · ')
    : [demande.requester_contact, t('compte.sansCompte')].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5 pb-2">
      {/* Le demandeur et son compte. */}
      <section aria-label={t('panneau.demandeur')}>
        <div className="flex items-center gap-3 rounded-lg border border-border px-3.5 py-2.5" data-testid="panneau-demandeur">
          <span className="flex size-9 flex-none items-center justify-center rounded-full bg-primary/10 text-detail font-semibold text-primary" aria-hidden="true">
            {initialesDe(nom)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-ui font-semibold">{nom}</span>
            <span className="block truncate text-detail text-muted-foreground">{ligneDuCompte}</span>
          </span>
          {fiche ? (
            <Link href={fiche} className="inline-flex flex-none items-center gap-1 text-ui font-medium text-primary underline-offset-4 hover:underline">
              {t('panneau.ouvrirFiche')}
              <ArrowRight className="size-3.5 stroke-2" aria-hidden="true" />
            </Link>
          ) : null}
          {!demande.user && ecrit && ouverte && !rattacher ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setRattacher(true)}>
              {t('compte.rattacher')}
            </Button>
          ) : null}
        </div>
        {rattacher ? (
          <div className="mt-2 space-y-2" data-testid="rattacher-un-compte">
            <label htmlFor="pr-rattacher" className="text-ui font-medium">{t('compte.libelle')}</label>
            <RechercheDeCompte id="pr-rattacher" choisi={compte} onChoisir={setCompte} />
            {lier.error ? <p role="alert" className="text-ui text-destructive">{messageErreur(lier.error, t('update.error'))}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => { setRattacher(false); setCompte(null); }}>
                {tCommon('actions.cancel')}
              </Button>
              <Button type="button" size="sm" disabled={!compte || lier.isPending} onClick={() => lier.mutate()}>
                {lier.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : null}
                {t('compte.confirmer')}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <Titre>{t('panneau.demande')}</Titre>
        <p className="text-ui text-pretty">{t(`explication.${demande.type}`)}</p>
      </section>

      <CeQuiRepond demande={demande} ecrit={ecrit && ouverte} fiche={fiche} exporter={exporter} messageErreur={messageErreur} fmt={fmt} />

      {/* 2 · Garder la preuve de la réponse. */}
      <section data-testid="panneau-preuve">
        <Titre>{demande.type === 'access' || demande.type === 'portability' ? t('preuve.titreNumerote') : t('preuve.titre')}</Titre>
        {ecrit && ouverte ? (
          <div className="space-y-3">
            <div className="grid gap-1">
              <label htmlFor="pr-resume" className="text-ui font-medium">{t('fields.responseSummary')}</label>
              <Textarea
                profil="texte-long"
                id="pr-resume"
                placeholder={t('placeholders.responseSummary')}
                value={resume}
                onChange={(e) => setResume(e.target.value)}
                rows={3}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="pr-preuve"
                className="inline-flex h-[2rem] cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-3 text-ui font-medium hover:bg-muted focus-within:ring-3 focus-within:ring-ring"
              >
                <FileUp className="size-3.5 stroke-2" aria-hidden="true" />
                {t('preuve.joindre')}
                <input
                  id="pr-preuve"
                  type="file"
                  accept={PROOF_ACCEPT}
                  className="sr-only"
                  aria-describedby="pr-preuve-aide"
                  onChange={(e) => {
                    const choisi = e.target.files?.[0] ?? null;
                    // Refusée au choix plutôt qu'en 422 après l'envoi (TCK-2150).
                    if (choisi && choisi.size > PROOF_MAX_BYTES) {
                      setPreuveTropLourde(choisi.name);
                      setPreuve(null);
                      e.target.value = '';
                      return;
                    }
                    setPreuveTropLourde(null);
                    setPreuve(choisi);
                  }}
                />
              </label>
              <Fichier nom={preuve?.name ?? demande.proof?.file_name ?? null} taille={preuve?.size ?? demande.proof?.size ?? null} fmt={fmt} />
            </div>
            <p id="pr-preuve-aide" className="text-detail text-muted-foreground">
              {demande.proof && !preuve ? t('fields.proofReplace', { name: demande.proof.file_name }) : t('preuve.aide', { max: PROOF_MAX_MB })}
            </p>
            {erreurPreuve ? <p className="text-detail text-destructive">{erreurPreuve}</p> : null}
            <div className="grid gap-1">
              <span id="pr-statut" className="text-ui font-medium">{t('fields.status')}</span>
              <Select value={statut} onValueChange={(v) => v && setStatut(v as PrivacyRequestStatus)} items={PRIVACY_REQUEST_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}>
                <SelectTrigger className="w-full" aria-labelledby="pr-statut">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIVACY_REQUEST_STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`status.${s}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {enregistrer.error && !enregistrer.error.validationErrors ? (
              <p role="alert" className="text-ui text-destructive">{messageErreur(enregistrer.error, t('update.error'))}</p>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
              <p className="mr-auto text-detail text-muted-foreground" data-testid="panneau-issue">
                {reponduePar ? t(`preuve.reponduePar.${reponduePar}`) : t('preuve.reponduDate')}
              </p>
              <Button type="button" size="sm" variant="outline" disabled={inchange || enregistrer.isPending} onClick={() => enregistrer.mutate(statut)}>
                {tCommon('actions.save')}
              </Button>
              {reponduePar === null ? (
                <Button type="button" size="sm" disabled={enregistrer.isPending} onClick={() => enregistrer.mutate('answered')}>
                  {enregistrer.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : null}
                  {t('preuve.marquerRepondue')}
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-2 text-ui">
            {demande.answered_at ? <p>{t('preuve.reponduLe', { date: fmt.date(demande.answered_at) })}</p> : null}
            <p className="text-pretty text-muted-foreground">{demande.response_summary || t('preuve.sansResume')}</p>
            <Fichier nom={demande.proof?.file_name ?? null} taille={demande.proof?.size ?? null} fmt={fmt} />
          </div>
        )}
      </section>

      <section data-testid="panneau-journal">
        <Titre>{t('journal.titre')}</Titre>
        {journal.isPending ? (
          <p className="text-ui text-muted-foreground">{t('journal.chargement')}</p>
        ) : journal.isError ? (
          <p className="text-ui text-muted-foreground">{t('journal.indisponible')}</p>
        ) : (journal.data?.data ?? []).length === 0 ? (
          <p className="text-ui text-muted-foreground">{t('journal.vide')}</p>
        ) : (
          <ul className="space-y-1.5 text-ui">
            {(journal.data?.data ?? []).map((a) => (
              <li key={a.id} className="flex gap-3">
                <span className="w-14 flex-none tabular-nums text-muted-foreground">{a.at ? fmt.date(a.at, JOUR_MOIS) : '—'}</span>
                <PhraseDAction activite={a} className="min-w-0 flex-1" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Fichier({ nom, taille, fmt }: { readonly nom: string | null; readonly taille: number | null; readonly fmt: Formatteurs }) {
  if (!nom) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-ui" data-testid="preuve-jointe">
      <FileCheck2 className="size-3.5 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
      <span className="break-all">{nom}</span>
      {taille !== null ? <span className="text-detail whitespace-nowrap text-muted-foreground">{tailleLisible(taille, fmt)}</span> : null}
    </span>
  );
}

interface CeQuiRepondProps {
  readonly demande: PrivacyRequest;
  readonly ecrit: boolean;
  readonly fiche: string | null;
  readonly exporter: { mutate: () => void; isPending: boolean; error: ApiError | null };
  readonly messageErreur: ReturnType<typeof useMessageErreurApi>;
  readonly fmt: Formatteurs;
}

/** « Ce qui répond à la demande », par type : l'export, l'effacement planifié, ou la fiche. */
function CeQuiRepond({ demande, ecrit, fiche, exporter, messageErreur, fmt }: CeQuiRepondProps) {
  const t = useTranslations('superAdmin.privacyRequests.reponse');

  if (demande.type === 'access' || demande.type === 'portability') {
    const ex = demande.data_export;
    return (
      <section data-testid="reponse-export">
        <Titre>{t('export.titre')}</Titre>
        <Encart>
          {ex ? (
            <>
              <p className="text-ui font-semibold">{t('export.prepareLe', { date: fmt.date(ex.created_at, JOUR_MOIS) })}</p>
              <p className="mt-0.5 text-ui text-muted-foreground">
                {ex.status && t.has(`export.statut.${ex.status}`) ? t(`export.statut.${ex.status}`) : null}
                {ex.expires_at ? ` ${t('export.valableJusquau', { date: fmt.date(ex.expires_at, JOUR_MOIS) })}` : null}
              </p>
            </>
          ) : (
            <>
              <p className="text-onglet font-semibold">{t('export.nom')}</p>
              <p className="mt-0.5 text-ui text-muted-foreground">{t('export.contenu')}</p>
              {demande.user && ecrit ? (
                <>
                  <Button type="button" size="sm" className="mt-3" disabled={exporter.isPending} onClick={() => exporter.mutate()}>
                    {exporter.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : null}
                    {t('export.preparer')}
                  </Button>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-detail text-muted-foreground">
                    <ShieldCheck className="size-3.5 stroke-2" aria-hidden="true" />
                    {t('export.secondFacteur')}
                  </p>
                  {exporter.error ? <p role="alert" className="mt-2 text-ui text-destructive">{messageErreur(exporter.error, t('export.erreur'))}</p> : null}
                </>
              ) : !demande.user ? (
                <p className="mt-2 text-detail text-muted-foreground">{t('export.sansCompte')}</p>
              ) : null}
            </>
          )}
        </Encart>
      </section>
    );
  }

  if (demande.type === 'erasure') {
    const ef = demande.erasure;
    if (!ef || !ef.scheduled_for) {
      return (
        <section data-testid="reponse-effacement">
          <Titre>{t('titre')}</Titre>
          <Encart>
            <p className="text-ui text-muted-foreground">{t('effacement.sansPlanification')}</p>
            {fiche ? <LienFleche href={fiche}>{t('ouvrirFiche')}</LienFleche> : null}
          </Encart>
        </section>
      );
    }
    // Deux instants rendus par l'API, comparés tels quels : aucune échéance n'est recalculée ici.
    const depasse = demandeOuverte(demande) && new Date(ef.scheduled_for).getTime() > new Date(demande.due_at).getTime();
    const o = ef.obligations;
    return (
      <section data-testid="reponse-effacement" className="space-y-4">
        <div>
          <Titre>{t('titre')}</Titre>
          <Encart>
            <p className="text-ui font-semibold">{t('effacement.planifie', { date: fmt.date(ef.scheduled_for, JOUR_MOIS) })}</p>
            <p className="mt-0.5 text-ui text-muted-foreground">
              {ef.cancellable_until
                ? t('effacement.annulable', { date: fmt.date(ef.cancellable_until, JOUR_MOIS), heure: fmt.heure(ef.cancellable_until) })
                : t('effacement.execute')}
            </p>
            {fiche ? <LienFleche href={fiche}>{t('effacement.voir')}</LienFleche> : null}
          </Encart>
        </div>
        {depasse ? (
          <div role="note" className="flex gap-2.5 rounded-lg border border-warning/40 bg-warning/[0.06] px-3.5 py-3 text-ui" data-testid="effacement-depasse">
            <AlertTriangle className="mt-0.5 size-4 flex-none text-warning stroke-2" aria-hidden="true" />
            <span>
              <strong className="block font-semibold">
                {t('effacement.depasse', { planifie: fmt.date(ef.scheduled_for, JOUR_MOIS), echeance: fmt.date(demande.due_at, JOUR_MOIS) })}
              </strong>
              <span className="text-muted-foreground">{t('effacement.depasseConseil', { echeance: fmt.date(demande.due_at, JOUR_MOIS) })}</span>
            </span>
          </div>
        ) : null}
        <ul className="space-y-1.5 text-ui" data-testid="obligations">
          {/* P345.07 (TCK-3985) — une ligne par famille non vide : une réservation ne se lit plus « paiement en attente ». */}
          {FAMILLES_D_OBLIGATIONS.filter((famille) => o[famille] > 0).map((famille) => (
            <Obligation key={famille} ok={false}>{t(`effacement.${famille}`, { n: o[famille] })}</Obligation>
          ))}
          <Obligation ok>{t('effacement.pieces')}</Obligation>
        </ul>
      </section>
    );
  }

  // Rectification, opposition : la réponse se fait sur la fiche.
  return (
    <section data-testid="reponse-fiche">
      <Titre>{t('titre')}</Titre>
      <Encart>
        <p className="text-ui text-muted-foreground">{t(`fiche.${demande.type}`)}</p>
        {fiche ? <LienFleche href={fiche}>{t('ouvrirFiche')}</LienFleche> : <p className="mt-2 text-detail text-muted-foreground">{t('export.sansCompte')}</p>}
      </Encart>
    </section>
  );
}

const FAMILLES_D_OBLIGATIONS = ['open_leases', 'payments_due', 'payouts_due', 'open_bookings'] as const;

function Obligation({ ok, children }: { readonly ok: boolean; readonly children: ReactNode }) {
  const Icone = ok ? CircleCheck : CircleX;
  return (
    <li className="flex gap-2">
      <Icone className={cn('mt-0.5 size-4 flex-none', ok ? 'text-success' : 'text-destructive')} aria-hidden="true" />
      <span>{children}</span>
    </li>
  );
}
