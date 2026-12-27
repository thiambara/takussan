'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, ChevronLeft, ChevronRight, Copy, Hand, Info, Layers, Lock, TriangleAlert } from 'lucide-react';

import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { MODERATION_REASON_CODES, type ModerationReasonCode } from '@/lib/moderation-reasons';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import {
  charge,
  decisionDeLaTouche,
  deciderEnLot,
  deciderUneSource,
  idsADecider,
  motifComplet,
  natureDuDossier,
  prendreLeDossier,
  priseActive,
  rendreLeDossier,
  sourcePrincipale,
  type BienDuDossier,
  type DossierDeModeration as Dossier,
} from '@/lib/queries/moderation-dossiers';
import { cn } from '@/lib/utils';
import type { ModerationDecision, ModerationSourceType } from '@/types/super-admin';

import {
  libelleCourtDeDecision,
  libelleDAge,
  libelleDeDecision,
  libelleDeNature,
  titreDuTelephoneDeNature,
  TON_DE_LA_NATURE,
  toucheDeDecision,
  toucheIgnoree,
} from './libelles';
import { sujetDuDossier } from './ListeDeModeration';
import { Etoiles, Pastille } from './pieces';

/** Les codes de refus de la file, dits par le front (jamais la prose brute de l'API). */
const ERREURS_DE_MODERATION: Readonly<Record<string, string>> = {
  'moderation.claimed_by_other': 'claimed_by_other',
  'moderation.already_decided': 'already_decided',
  'moderation.concurrent_decision': 'concurrent_decision',
  'moderation.decision_invalid_for_type': 'decision_invalid_for_type',
};

/** Précédent / suivant au téléphone : la ligne de texte seule (18 px), la cible tactile étendue à 36 px par `::after`. */
const CIBLE_DE_LA_BANDE = 'max-md:relative max-md:h-auto max-md:after:absolute max-md:after:-inset-y-2.5 max-md:after:inset-x-0';

/** Ce qu'une décision a produit, pour la ligne de résultat de la page. */
export interface DecisionRendue {
  readonly titre: string;
  readonly decision: ModerationDecision;
  readonly fermes: readonly string[];
}

interface DossierDeModerationProps {
  readonly dossier: Dossier;
  /** Le motif codé, gardé d'un dossier à l'autre. */
  readonly code: ModerationReasonCode | '';
  readonly onCode: (code: ModerationReasonCode | '') => void;
  /** La précision de CE dossier (P331.10) : elle ne va jamais à un autre, et se retrouve quand on revient. */
  readonly precision: string;
  readonly onPrecision: (precision: string) => void;
  /** « 7 sur 410 » et ses flèches (téléphone, panneau superposé). */
  readonly position: { readonly n: number; readonly total: number };
  readonly onPrecedent?: () => void;
  readonly onSuivant?: () => void;
  readonly onFermer: () => void;
  readonly onDecide: (rendue: DecisionRendue) => void;
  /** Les raccourcis `A`/`M`/`C` s'écoutent (le dossier affiché, au `super_admin`). */
  readonly clavier: boolean;
  readonly lien: string;
  /** Le titre de l'en-tête du téléphone (« Une à la fois » dans ce mode). */
  readonly titreDuTelephone?: string;
  /**
   * Clôture du 2026-12-04 — le dossier est OUVERT (`?dossier=`) : au téléphone, il se déclare à la barre de la coque
   * (`DeclarerEnTete forme="detail"`, « ← » et la nature), et ce lien vers la file est le repli de la flèche. Absent
   * (le premier dossier montré d'office au bureau), rien ne se déclare : la file garde sa barre et ses onglets.
   */
  readonly repliDuTelephone?: string;
}

/**
 * TCK-3052 (décision 1a) — **le dossier de 480 px qui montre l'objet jugé** : surtitre (source · agence · âge), titre,
 * puis l'objet — le bien (photos, prix, adresse, extrait), les deux annonces d'un doublon côte à côte, les
 * signalements d'une annonce, l'avis lisible (note, titre, texte, auteur sans contact) —, et le pied de décision :
 * prise en charge, motif codé + précision, décisions propres à la source, rappel du verrou, aide clavier.
 *
 * Le `support` lit le même dossier, SANS prise en charge, motif ni décision (absents, pas grisés) : « Lecture seule » et
 * « Copier le lien ». L'API refuse de toute façon ; le masquage est en plus, jamais à la place.
 *
 * Au téléphone, le dossier est plein écran, la barre d'action collée en bas, et le motif s'ouvre en feuille du bas.
 */
export function DossierDeModeration({
  dossier,
  code,
  onCode,
  precision,
  onPrecision,
  position,
  onPrecedent,
  onSuivant,
  onFermer,
  onDecide,
  clavier,
  lien,
  titreDuTelephone,
  repliDuTelephone,
}: DossierDeModerationProps) {
  const t = useTranslations('superAdmin.moderation');
  const id = useId();
  const peutDecider = usePeutAgir(GESTE_SUPER_ADMIN);
  const telephone = useMatchesMedia('(width < 48rem)');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const messageErreur = useMessageErreurApi({
    tables: [{ t: useTranslations('superAdmin.moderation.erreurs'), codes: ERREURS_DE_MODERATION }],
  });

  const [precisionOuverte, setPrecisionOuverte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [paire, setPaire] = useState(0);
  const [feuille, setFeuille] = useState<ModerationDecision | null>(null);

  const principale = sourcePrincipale(dossier);
  const decisions = principale?.decisions ?? [];
  const nature = natureDuDossier(dossier);
  // TCK-3674 — un avis masqué n'attend personne : ni prise en charge, ni motif codé, le seul geste « Republier ».
  const masque = nature === 'review_hidden';
  const prise = priseActive(dossier.claim) ? dossier.claim : null;
  const mienne = prise !== null && prise.by?.id === user?.id;
  const tenuParUnAutre = prise !== null && !mienne;
  const titre = sujetDuDossier(dossier) ?? t('liste.sansTitre');

  const invalider = () => {
    // La pastille de la colonne et la file de l'accueil suivent chaque décision (AC12).
    void queryClient.invalidateQueries({ queryKey: ['super-admin', 'moderation'] });
    void queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE });
  };

  const decider = useMutation({
    mutationFn: async (decision: ModerationDecision) => {
      const ids = idsADecider(dossier, decision, paire);
      const corps = charge(decision, code, precision);
      if (ids.length === 1) {
        const { data } = await deciderUneSource(ids[0], corps);
        return { decision, fermes: data.closed ?? ids };
      }
      // « Classer le signalement » : tous les signalements du bien, que l'API ne ferme qu'un à un.
      const { data } = await deciderEnLot(ids, corps);
      const reussis = data.filter((r) => r.ok);
      if (reussis.length === 0) throw new ApiError(data[0]?.status ?? 409, { code: data[0]?.code });
      return { decision, fermes: reussis.flatMap((r) => r.closed ?? [r.id]) };
    },
    onSuccess: ({ decision, fermes }) => {
      setErreur(null);
      setFeuille(null);
      invalider();
      onDecide({ titre, decision, fermes });
    },
    onError: (e) => setErreur(messageErreur(e)),
  });

  const prendre = useMutation({
    mutationFn: async (action: 'prendre' | 'rendre') => {
      if (action === 'prendre') await prendreLeDossier(dossier.key);
      else await rendreLeDossier(dossier.key);
    },
    onSuccess: () => {
      setErreur(null);
      invalider();
    },
    onError: (e) => setErreur(messageErreur(e)),
  });

  const idMotif = `${id}-motif`;
  const idPrecision = `${id}-precision`;

  // Les raccourcis : `A`, `M`, `C`, si la décision existe pour la source et si le motif requis est posé. Jugés ICI aussi,
  // pas seulement par les boutons : le clavier est un second chemin d'écriture.
  useEffect(() => {
    if (!clavier || !peutDecider) return undefined;
    const ecouter = (evenement: KeyboardEvent) => {
      if (toucheIgnoree(evenement)) return;
      const decision = decisionDeLaTouche(evenement.key, principale?.source_type);
      if (decision === null || !decisions.includes(decision)) return;
      evenement.preventDefault();
      if (tenuParUnAutre || decider.isPending) return;
      if (!motifComplet(decision, code, precision)) {
        if (code === '') document.getElementById(idMotif)?.focus();
        else {
          setPrecisionOuverte(true);
          document.getElementById(idPrecision)?.focus();
        }
        return;
      }
      decider.mutate(decision);
    };
    window.addEventListener('keydown', ecouter);
    return () => window.removeEventListener('keydown', ecouter);
  });

  const cliquer = (decision: ModerationDecision) => {
    // Au téléphone, le motif s'ouvre en feuille du bas ; approuver n'en demande pas.
    if (telephone && decision !== 'approve') {
      setFeuille(decision);
      return;
    }
    decider.mutate(decision);
  };

  const ageLong = libelleDAge(dossier.age_minutes, t, 'long');
  const surtitre = (
    <>
      <Pastille ton={TON_DE_LA_NATURE[nature]}>{libelleDeNature(dossier, t)}</Pastille>
      {nature === 'duplicate' ? <span>{t('dossier.detectionAutomatique')}</span> : null}
      {nature === 'report' ? <span>{t('dossier.signalementDAnnonce')}</span> : null}
      {dossier.type === 'review' ? <span>{t('dossier.avis.surUnSujet', { type: dossier.review?.target.type ?? 'other' })}</span> : null}
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-card" data-testid="moderation-dossier" data-dossier={dossier.key}>
      {telephone && repliDuTelephone ? (
        <DeclarerEnTete forme="detail" titre={titreDuTelephone ?? titreDuTelephoneDeNature(dossier, t)} repli={repliDuTelephone} />
      ) : null}
      {/* Panneau superposé (768 à 1279) : retour et nature ; au téléphone, c'est la barre de la coque qui les porte.
          Les deux : la position et précédent / suivant. */}
      <div className="flex-none border-b border-border xl:hidden">
        <div className="hidden h-14 items-center gap-2 px-2 md:flex">
          <button
            type="button"
            onClick={onFermer}
            className="inline-flex size-11 items-center justify-center rounded-md hover:bg-muted"
            aria-label={t('dossier.retourALaFile')}
          >
            <ChevronLeft className="size-5 stroke-2" aria-hidden="true" />
          </button>
          <p className="min-w-0 flex-1 truncate text-base font-semibold">{titreDuTelephone ?? libelleDeNature(dossier, t)}</p>
        </div>
        {/* Téléphone : la bande de 35 px de la maquette (`py-2`) ; la cible tactile garde 36 px par son `::after`. */}
        <div className="flex items-center justify-between border-t border-border/70 px-4 py-1 text-detail text-muted-foreground max-md:border-t-0 max-md:py-2">
          <button type="button" disabled={!onPrecedent} onClick={onPrecedent} className={cn('inline-flex h-9 items-center gap-1 disabled:opacity-40', CIBLE_DE_LA_BANDE)}>
            <ChevronLeft className="size-4 stroke-2" aria-hidden="true" />
            {t('dossier.precedent')}
          </button>
          <span className="tabular-nums" data-testid="moderation-position">{t('dossier.position', { n: position.n, total: position.total })}</span>
          <button type="button" disabled={!onSuivant} onClick={onSuivant} className={cn('inline-flex h-9 items-center gap-1 disabled:opacity-40', CIBLE_DE_LA_BANDE)}>
            {t('dossier.suivant')}
            <ChevronRight className="size-4 stroke-2" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* CONF-3 (a-19) — au téléphone, la maquette `DossierTel` pose « Lecture seule » en tête du dossier ; le pied ne garde que « Copier le lien ». */}
        {!peutDecider ? (
          <div className="px-4 pt-4 md:hidden">
            <BandeauLectureSeule />
          </div>
        ) : null}
        <div className="border-b border-border px-5 pb-3 pt-3.5">
          <div className="flex flex-wrap items-center gap-2 text-detail text-muted-foreground">{surtitre}</div>
          <h2 className="mt-1 font-display text-lg font-semibold leading-snug tracking-[-0.01em]">{titre}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-detail text-muted-foreground">
            {dossier.type === 'review' ? (
              <span>{t('dossier.avis.auteurDe', { name: dossier.review?.author?.name ?? t('dossier.avis.auteurInconnu') })}</span>
            ) : (
              <span>{[dossier.agency?.name ?? t('liste.sansAgence'), dossier.property?.reference].filter(Boolean).join(' · ')}</span>
            )}
            <span aria-hidden="true">·</span>
            <span className={cn(!masque && (dossier.age_minutes ?? 0) > 7 * 1440 && 'font-medium text-warning')}>{t(masque ? 'dossier.masqueDepuis' : 'dossier.depuis', { age: ageLong })}</span>
          </div>
        </div>
        <div className="space-y-4 px-5 py-4">
          {nature === 'duplicate' ? <CorpsDoublon dossier={dossier} paire={paire} onPaire={setPaire} /> : null}
          {nature === 'report' ? <CorpsSignalement dossier={dossier} /> : null}
          {nature === 'pending_review' && dossier.property ? <FicheBien bien={dossier.property} /> : null}
          {dossier.type === 'review' ? <CorpsAvis dossier={dossier} /> : null}
        </div>
      </div>

      <div className="sticky bottom-0 z-10 flex-none border-t border-border bg-card px-5 pb-3 pt-3" data-testid="moderation-pied">
        {peutDecider ? (
          <div className="space-y-2.5">
            {masque ? null : (
              <LigneDePrise
                prise={prise}
                mienne={mienne}
                enCours={prendre.isPending}
                onPrendre={() => prendre.mutate(mienne ? 'rendre' : 'prendre')}
              />
            )}
            <div className={cn('space-y-2 max-md:hidden', tenuParUnAutre && 'opacity-45')}>
              {masque ? (
                <MotifDeRepublication id={idPrecision} valeur={precision} onChange={onPrecision} />
              ) : (
                <ChampsDuMotif
                  idMotif={idMotif}
                  idPrecision={idPrecision}
                  code={code}
                  onCode={onCode}
                  precision={precision}
                  onPrecision={onPrecision}
                  ouverte={precisionOuverte}
                  onOuvrir={() => setPrecisionOuverte(true)}
                  desactive={tenuParUnAutre}
                  invite={dossier.type === 'review' ? 'placeholderAvis' : nature === 'pending_review' ? 'placeholderRefus' : 'placeholder'}
                />
              )}
            </div>
            {erreur ? (
              <p role="alert" className="text-ui text-muted-foreground" data-testid="moderation-erreur">
                {erreur}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2" data-testid="moderation-decisions">
              {principale
                ? decisions.map((decision) => {
                    const touche = toucheDeDecision(principale.source_type, decision);
                    const incomplet = !telephone && !motifComplet(decision, code, precision);
                    return (
                      <Button
                        key={decision}
                        type="button"
                        variant={decision === 'remove' ? 'destructive' : decisions[0] === decision ? 'default' : 'outline'}
                        className="min-w-0 flex-1 max-md:h-12"
                        disabled={tenuParUnAutre || decider.isPending || incomplet}
                        onClick={() => cliquer(decision)}
                      >
                        <span className="max-md:hidden">{libelleDeDecision(t, principale.source_type, decision)}</span>
                        <span className="md:hidden">{libelleCourtDeDecision(t, principale.source_type, decision)}</span>
                        {touche ? (
                          <kbd className="rounded bg-foreground/10 px-1 font-sans text-[0.625rem] max-md:hidden" aria-hidden="true">
                            {touche}
                          </kbd>
                        ) : null}
                      </Button>
                    );
                  })
                : null}
            </div>
            {decisions.includes('hide') && dossier.type === 'property' ? (
              <p className="flex items-start gap-1.5 text-detail leading-snug text-muted-foreground max-md:hidden">
                <Lock className="mt-px size-3.5 flex-none" aria-hidden="true" />
                {t('dossier.verrou')}
              </p>
            ) : null}
            <p className="text-[0.6875rem] text-muted-foreground max-md:hidden">{t('dossier.aideClavier', toucheesDuDossier(principale?.source_type, decisions))}</p>
          </div>
        ) : (
          <LectureSeule lien={lien} />
        )}
      </div>

      <Geste geste={GESTE_SUPER_ADMIN}>
        {feuille && principale ? (
          <FeuilleDuBas
            open
            onOpenChange={(ouverte) => (ouverte ? undefined : setFeuille(null))}
            titre={libelleDeDecision(t, principale.source_type, feuille)}
            pied={
              <div className="flex w-full gap-2">
                <Button type="button" variant="outline" className="h-12 flex-1" onClick={() => setFeuille(null)}>
                  {t('dossier.annuler')}
                </Button>
                <Button
                  type="button"
                  className="h-12 flex-1"
                  disabled={decider.isPending || !motifComplet(feuille, code, precision)}
                  onClick={() => decider.mutate(feuille)}
                >
                  {feuille === 'hide' && dossier.type === 'property' ? t('dossier.masquerEtVerrouiller') : libelleDeDecision(t, principale.source_type, feuille)}
                </Button>
              </div>
            }
          >
            <div className="space-y-4">
              {masque ? (
                <MotifDeRepublication id={`${idPrecision}-feuille`} valeur={precision} onChange={onPrecision} />
              ) : (
                <MotifEnListe
                  id={`${idMotif}-feuille`}
                  idPrecision={`${idPrecision}-feuille`}
                  code={code}
                  onCode={onCode}
                  precision={precision}
                  onPrecision={onPrecision}
                />
              )}
              {feuille === 'hide' && dossier.type === 'property' ? <RappelDuVerrou agence={dossier.agency?.name ?? null} /> : null}
              {erreur ? <p role="alert" className="text-ui text-muted-foreground">{erreur}</p> : null}
            </div>
          </FeuilleDuBas>
        ) : null}
      </Geste>
    </div>
  );
}

/* ─────────────────────────────────────────── Le pied ─────────────────────────────────────────── */

function LigneDePrise({
  prise,
  mienne,
  enCours,
  onPrendre,
}: {
  readonly prise: Dossier['claim'];
  readonly mienne: boolean;
  readonly enCours: boolean;
  readonly onPrendre: () => void;
}) {
  const t = useTranslations('superAdmin.moderation.dossier.prise');
  const f = useFormatteurs();
  if (prise && !mienne) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-accent/10 px-3 py-2 text-[0.8125rem] text-accent" data-testid="moderation-prise">
        <Hand className="size-4 flex-none stroke-2" aria-hidden="true" />
        <span className="flex-1">{t('autre', { name: prise.by?.name ?? '—', heure: f.heure(prise.claimed_at) })}</span>
      </p>
    );
  }
  return (
    <div className="flex items-center gap-2 text-[0.8125rem]" data-testid="moderation-prise">
      {mienne ? <Hand className="size-3.5 text-accent stroke-2" aria-hidden="true" /> : null}
      <span className={cn('flex-1', !mienne && 'text-muted-foreground')}>
        {mienne ? t('vous', { heure: f.heure(prise?.claimed_at) }) : t('libre')}
      </span>
      <Button type="button" size="sm" variant={mienne ? 'ghost' : 'outline'} disabled={enCours} onClick={onPrendre}>
        {mienne ? null : <Hand className="size-3.5 stroke-2" aria-hidden="true" />}
        {mienne ? t('rendre') : t('prendre')}
      </Button>
    </div>
  );
}

function ChampsDuMotif({
  idMotif,
  idPrecision,
  code,
  onCode,
  precision,
  onPrecision,
  ouverte,
  onOuvrir,
  desactive,
  invite = 'placeholder',
}: {
  readonly idMotif: string;
  readonly idPrecision: string;
  readonly code: ModerationReasonCode | '';
  readonly onCode: (code: ModerationReasonCode | '') => void;
  readonly precision: string;
  readonly onPrecision: (texte: string) => void;
  readonly ouverte: boolean;
  readonly onOuvrir: () => void;
  readonly desactive: boolean;
  /** CLO-11 — l'invite du motif selon le dossier (maquette : « Choisir pour refuser… », « … masquer ou supprimer… »). */
  readonly invite?: 'placeholder' | 'placeholderRefus' | 'placeholderAvis';
}) {
  const t = useTranslations('superAdmin.moderation.dossier.motif');
  const tMotifs = useTranslations('common.moderationReasons');
  const options = MODERATION_REASON_CODES.map((value) => ({ value, label: tMotifs(value) }));
  const requise = code === 'other';
  const manquante = requise && precision.trim() === '';
  return (
    <>
      <Select value={code} onValueChange={(v) => onCode((v as ModerationReasonCode | null) ?? '')} items={options} disabled={desactive}>
        <SelectTrigger id={idMotif} className="w-full bg-card" aria-label={t('libelle')}>
          <span className="font-normal text-muted-foreground">{t('libelle')}</span>
          <SelectValue placeholder={t(invite)} className="flex-1" />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {ouverte || requise || precision !== '' ? (
        <div className="space-y-1">
          <label htmlFor={idPrecision} className="block text-detail font-medium">
            {requise ? t('precisionObligatoire') : t('precision')}
          </label>
          <Textarea
            profil="texte-long"
            id={idPrecision}
            value={precision}
            onChange={(e) => onPrecision(e.target.value)}
            placeholder={t('precisionPlaceholder')}
            rows={2}
            maxLength={1000}
            disabled={desactive}
            aria-invalid={manquante || undefined}
            aria-describedby={manquante ? `${idPrecision}-erreur` : undefined}
          />
          {manquante ? <p id={`${idPrecision}-erreur`} role="alert" className="text-[0.6875rem] text-destructive">{t('precisionManquante')}</p> : null}
        </div>
      ) : (
        <button type="button" className="block w-full text-left text-detail font-medium text-primary hover:underline" onClick={onOuvrir} disabled={desactive}>
          {t('ajouterPrecision')}
        </button>
      )}
    </>
  );
}

/**
 * CONF-3 (TCK-3052, a-4) — le motif de la feuille du bas au téléphone, comme la maquette (`CorpsRetrait`) : la liste des
 * motifs en boutons radio de 44 px, la précision (obligatoire pour « Autre motif ») et ce qu'en garde le journal. Le
 * bureau garde son sélecteur compact dans la barre d'action.
 */
function MotifEnListe({
  id,
  idPrecision,
  code,
  onCode,
  precision,
  onPrecision,
}: {
  readonly id: string;
  readonly idPrecision: string;
  readonly code: ModerationReasonCode | '';
  readonly onCode: (code: ModerationReasonCode | '') => void;
  readonly precision: string;
  readonly onPrecision: (texte: string) => void;
}) {
  const t = useTranslations('superAdmin.moderation.dossier.motif');
  const tRetrait = useTranslations('superAdmin.biens.retrait');
  const tMotifs = useTranslations('common.moderationReasons');
  const requise = code === 'other';
  return (
    <>
      <fieldset id={id}>
        <legend className="mb-1.5 text-ui font-medium">{t('libelle')}</legend>
        <div className="overflow-hidden rounded-lg border border-border">
          {MODERATION_REASON_CODES.map((m) => (
            <label
              key={m}
              className={cn(
                'flex h-11 cursor-pointer items-center gap-2.5 border-b border-border px-3 text-corps last:border-b-0',
                code === m && 'bg-primary/[0.06] font-medium',
              )}
            >
              <input type="radio" name={id} value={m} checked={code === m} onChange={() => onCode(m)} className="size-4 accent-primary" />
              {tMotifs(m)}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={idPrecision} className="mb-1.5 block text-ui font-medium">
          {requise ? tRetrait('precisionExigee') : tRetrait('precision')}
        </label>
        <Textarea
          profil="texte-long"
          id={idPrecision}
          value={precision}
          onChange={(e) => onPrecision(e.target.value)}
          placeholder={t('placeholderRetrait')}
          rows={2}
          maxLength={1000}
        />
        <p className="mt-1 text-detail text-muted-foreground">{tRetrait('precisionJournal')}</p>
      </div>
    </>
  );
}

/** TCK-3674 — republier se motive en toutes lettres : les codes de motif nomment des fautes, pas une réparation. */
function MotifDeRepublication({ id, valeur, onChange }: { readonly id: string; readonly valeur: string; readonly onChange: (texte: string) => void }) {
  const t = useTranslations('superAdmin.moderation.dossier.motif');
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-detail font-medium">
        {t('republication')}
      </label>
      <Textarea
        profil="texte-long"
        id={id}
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('republicationPlaceholder')}
        rows={2}
        maxLength={1000}
      />
    </div>
  );
}

/** Le rappel du verrou et de l'agence prévenue, le même qu'au retrait du catalogue (TCK-3053). */
function RappelDuVerrou({ agence }: { readonly agence: string | null }) {
  const t = useTranslations('superAdmin.biens.retrait');
  return (
    <p className="flex gap-2.5 rounded-lg bg-muted/60 p-3 text-ui leading-snug">
      <Lock className="mt-0.5 size-4 flex-none text-encre-douce" strokeWidth={1.75} aria-hidden="true" />
      <span>
        {t.rich('verrou', { strong: (c) => <strong className="font-semibold">{c}</strong> })}{' '}
        {agence ? t('agencePrevenue', { agence }) : t('agencePrevenueSansNom')}
      </span>
    </p>
  );
}

function LectureSeule({ lien }: { readonly lien: string }) {
  return (
    <div className="space-y-2">
      <BandeauLectureSeule className="max-md:hidden" testId="moderation-lecture-seule" />
      <CopierLeLien lien={lien} className="w-full max-md:h-12" />
    </div>
  );
}

function BandeauLectureSeule({ className, testId }: { readonly className?: string; readonly testId?: string }) {
  const t = useTranslations('superAdmin.moderation');
  return (
    <p className={cn('flex items-center gap-2 rounded-lg bg-muted/70 px-3 py-2 text-[0.8125rem] text-foreground', className)} data-testid={testId}>
      <Info className="size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
      {t('lectureSeule')}
    </p>
  );
}

export function CopierLeLien({ lien, className }: { readonly lien: string; readonly className?: string }) {
  const t = useTranslations('superAdmin.moderation');
  const [copie, setCopie] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={() => {
        const absolu = typeof window === 'undefined' ? lien : new URL(lien, window.location.origin).toString();
        void navigator.clipboard?.writeText(absolu).then(() => setCopie(true));
      }}
    >
      <Copy className="size-3.5 stroke-2" aria-hidden="true" />
      {copie ? t('lienCopie') : t('copierLeLien')}
    </Button>
  );
}

/* ─────────────────────────────────────────── L'objet jugé ─────────────────────────────────────────── */

function Photos({ bien, hauteur = 'h-[6.5rem] max-md:h-[5.25rem]' }: { readonly bien: BienDuDossier; readonly hauteur?: string }) {
  const t = useTranslations('superAdmin.moderation.dossier.bien');
  const photos = bien.photos.filter((p) => p.url || p.thumb_url).slice(0, 3);
  if (photos.length === 0) return <p className="text-[0.8125rem] text-muted-foreground">{t('sansPhoto')}</p>;
  return (
    <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-lg" data-testid="moderation-photos">
      {photos.map((p, i) => (
        <div key={i} className={cn('overflow-hidden rounded-md bg-muted', hauteur)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- photo de bien servie par l'API (conversion publique, filigrane compris) : jamais par un loader. */}
          <img src={p.url ?? p.thumb_url ?? ''} alt={t('photoAlt', { n: i + 1, titre: bien.title ?? '' })} className="size-full object-cover" loading="lazy" />
        </div>
      ))}
    </div>
  );
}

function adresseDuBien(bien: BienDuDossier): string {
  return [bien.address_line, bien.neighborhood, bien.city].filter(Boolean).join(', ');
}

function LiensDuBien({ bien }: { readonly bien: BienDuDossier }) {
  const t = useTranslations('superAdmin.moderation.dossier.bien');
  const locale = useLocale();
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] font-medium">
      {bien.public_slug ? (
        <a href={`/${locale}/properties/${bien.public_slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
          {t('voirSurLeSite')}
          <ArrowUpRight className="size-3.5 stroke-2" aria-hidden="true" />
        </a>
      ) : null}
      {/* Le catalogue des biens n'est ouvert qu'au `super_admin` : le geste avant le lien. */}
      <Geste geste={GESTE_SUPER_ADMIN}>
        {bien.reference ? (
          <Link href={`/super-admin/properties?filter[search]=${encodeURIComponent(bien.reference)}`} className="text-primary hover:underline">
            {t('voirDansLeCatalogue')}
          </Link>
        ) : null}
      </Geste>
    </p>
  );
}

function FicheBien({ bien }: { readonly bien: BienDuDossier }) {
  const t = useTranslations('superAdmin.moderation.dossier.bien');
  const f = useFormatteurs();
  return (
    <>
      <Photos bien={bien} />
      <div data-testid="moderation-bien">
        <p className="font-display text-[1.0625rem] font-semibold tabular-nums">{bien.price !== null ? f.montantCourt(bien.price, bien.currency) : '—'}</p>
        <p className="text-[0.8125rem] text-muted-foreground">
          {[adresseDuBien(bien), bien.surface !== null ? t('surface', { surface: f.nombre(bien.surface) }) : null].filter(Boolean).join(' · ')}
        </p>
        {bien.description_excerpt ? <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-foreground">{bien.description_excerpt}</p> : null}
        <div className="mt-1.5">
          <LiensDuBien bien={bien} />
        </div>
      </div>
    </>
  );
}

function CarteComparee({ bien, agence, etiquette, communs }: { readonly bien: BienDuDossier; readonly agence: string | null; readonly etiquette: string; readonly communs: readonly string[] }) {
  const f = useFormatteurs();
  const t = useTranslations('superAdmin.moderation.dossier.bien');
  // Les champs communs aux deux annonces, surlignés. Calculés hors du JSX : un nom de champ écrit dans un
  // `className={…}` serait lu comme une classe par check:classes-emises.
  const surligne = (champ: string) => (communs.includes(champ) ? '-mx-1 rounded-[3px] bg-warning/15 px-1 font-medium' : '');
  const surligneDe = { prix: surligne('prix'), surface: surligne('surface'), adresse: surligne('adresse') };
  const photoCommune = communs.includes('photo');
  const photo = bien.photos.find((p) => p.thumb_url || p.url);
  return (
    <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-border" data-testid="moderation-annonce-comparee">
      <div className={cn('relative h-24 bg-muted', photoCommune && 'ring-2 ring-inset ring-warning/70')}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- photo de bien servie par l'API : jamais par un loader.
          <img src={photo.thumb_url ?? photo.url ?? ''} alt={t('photoAlt', { n: 1, titre: bien.title ?? '' })} className="size-full object-cover" loading="lazy" />
        ) : null}
        <span className="absolute left-1.5 top-1.5 rounded bg-card/95 px-1.5 py-0.5 text-[0.6875rem] font-semibold">{etiquette}</span>
      </div>
      <div className="space-y-0.5 p-2.5 text-detail leading-snug">
        <p className="line-clamp-2 text-[0.8125rem] font-semibold">{bien.title}</p>
        <p className="text-muted-foreground">{[agence, bien.reference].filter(Boolean).join(' · ')}</p>
        <p className="tabular-nums">
          <span className={surligneDe.prix}>{bien.price !== null ? f.montantCourt(bien.price, bien.currency) : '—'}</span>
        </p>
        {bien.surface !== null ? (
          <p>
            <span className={surligneDe.surface}>{t('surface', { surface: f.nombre(bien.surface) })}</span>
          </p>
        ) : null}
        <p>
          <span className={surligneDe.adresse}>{adresseDuBien(bien) || '—'}</span>
        </p>
      </div>
    </div>
  );
}

function CorpsDoublon({ dossier, paire, onPaire }: { readonly dossier: Dossier; readonly paire: number; readonly onPaire: (n: number) => void }) {
  const t = useTranslations('superAdmin.moderation.dossier.doublon');
  const n = dossier.duplicates.length;
  const courant = dossier.duplicates[Math.min(paire, n - 1)];
  const bien = dossier.property;
  if (!courant || !bien) return null;
  const communs = courant.signal === 'photo' ? ['photo'] : ['adresse', 'surface', 'prix'];
  return (
    <>
      <div className="flex items-start gap-2 rounded-lg bg-warning/[0.08] px-3 py-2.5 text-[0.8125rem]" data-testid="moderation-signal">
        <Layers className="mt-0.5 size-4 flex-none text-warning" aria-hidden="true" />
        <strong className="font-semibold">{t('signal', { signal: courant.signal })}</strong>
      </div>
      <div className="flex gap-2.5">
        {courant.matched ? (
          <CarteComparee bien={courant.matched} agence={courant.matched_agency?.name ?? null} etiquette={t('original')} communs={communs} />
        ) : (
          <p className="min-w-0 flex-1 rounded-lg border border-border p-3 text-detail text-muted-foreground">{t('originalIndisponible')}</p>
        )}
        <CarteComparee bien={bien} agence={dossier.agency?.name ?? null} etiquette={t('copie')} communs={communs} />
      </div>
      {n > 1 ? (
        <div className="flex items-center justify-between text-[0.8125rem]">
          <button type="button" disabled={paire === 0} onClick={() => onPaire(paire - 1)} className="inline-flex h-9 items-center gap-1 text-primary disabled:text-muted-foreground disabled:opacity-60">
            <ChevronLeft className="size-4 stroke-2" aria-hidden="true" />
            {t('pairePrecedente')}
          </button>
          <span className="tabular-nums" data-testid="moderation-paire">{t('paire', { n: paire + 1, total: n })}</span>
          <button type="button" disabled={paire >= n - 1} onClick={() => onPaire(paire + 1)} className="inline-flex h-9 items-center gap-1 text-primary disabled:text-muted-foreground disabled:opacity-60">
            {t('paireSuivante')}
            <ChevronRight className="size-4 stroke-2" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div className="rounded-lg border border-border px-3 py-2.5 text-[0.8125rem]">
        <p className="font-medium">{t('reunis', { count: n })}</p>
        <p className="mt-0.5 text-muted-foreground">{t('masquerFerme', { count: n })}</p>
      </div>
      <LiensDuBien bien={bien} />
    </>
  );
}

function CorpsSignalement({ dossier }: { readonly dossier: Dossier }) {
  const t = useTranslations('superAdmin.moderation.dossier.signalement');
  const tMotifs = useTranslations('common.moderationReasons');
  const f = useFormatteurs();
  const signalements = dossier.sources.filter((s) => s.source_type === 'property_report');
  return (
    <>
      {dossier.property ? <FicheBien bien={dossier.property} /> : null}
      <div>
        <h3 className="mb-1.5 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('signalePar', { count: signalements.length })}</h3>
        <ul className="divide-y divide-border rounded-lg border border-border" data-testid="moderation-signalements">
          {signalements.map((s) => (
            <li key={s.queue_id} className="px-3 py-2 text-[0.8125rem]">
              <p className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">{s.reporter?.name ?? t('anonyme')}</span>
                <span className="text-muted-foreground">· {f.jourMois(s.created_at)}</span>
                {s.reason_code ? <span className="ml-auto text-detail text-muted-foreground">{motifLu(tMotifs, s.reason_code)}</span> : null}
              </p>
              <p className="mt-0.5 text-foreground">{s.details ? `« ${s.details} »` : <span className="text-muted-foreground">{t('sansPrecision')}</span>}</p>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** Un code de motif connu du dictionnaire, sinon « Autre motif » (jamais le code brut). */
function motifLu(tMotifs: (cle: string) => string, code: string): string {
  return (MODERATION_REASON_CODES as readonly string[]).includes(code) ? tMotifs(code) : tMotifs('other');
}

function CorpsAvis({ dossier }: { readonly dossier: Dossier }) {
  const t = useTranslations('superAdmin.moderation.dossier.avis');
  const tMotifs = useTranslations('common.moderationReasons');
  const f = useFormatteurs();
  const avis = dossier.review;
  if (!avis) return null;
  const signaux = dossier.suspicious.signals.map((s) => t(`signaux.${s}`)).join(', ');
  return (
    <>
      <div className="rounded-lg border border-border p-3.5" data-testid="moderation-avis">
        <div className="flex items-center gap-2">
          <Etoiles note={avis.rating} taille="size-[1.125rem] md:size-[1rem]" />
          <span className="text-[0.8125rem] text-muted-foreground">{t('note', { note: avis.rating ?? 0 })}</span>
        </div>
        {avis.title ? <p className="mt-2 text-[0.9375rem] font-semibold">{avis.title}</p> : null}
        {avis.content ? <p className="mt-1 whitespace-pre-line text-ui leading-relaxed text-foreground">« {avis.content} »</p> : null}
      </div>
      {dossier.suspicious.flag ? (
        <div className="flex items-start gap-2 rounded-lg bg-warning/[0.08] px-3 py-2.5 text-[0.8125rem]" data-testid="moderation-suspect">
          <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" aria-hidden="true" />
          <span>
            <strong className="font-semibold">{t('suspect')}</strong> {signaux ? `${signaux}. ` : ''}
            {t('indice')}
          </span>
        </div>
      ) : null}
      <dl className="divide-y divide-border rounded-lg border border-border px-3 text-[0.8125rem]">
        <div className="flex gap-3 py-2">
          <dt className="w-[6.5rem] flex-none text-muted-foreground">{t('sur')}</dt>
          <dd>{[avis.target.type ? t(`cibles.${avis.target.type}`) : null, avis.target.label].filter(Boolean).join(' · ')}</dd>
        </div>
        <div className="flex gap-3 py-2">
          <dt className="w-[6.5rem] flex-none text-muted-foreground">{t('auteur')}</dt>
          <dd className="font-medium">{avis.author?.name ?? t('auteurInconnu')}</dd>
        </div>
        <div className="flex gap-3 py-2">
          <dt className="w-[6.5rem] flex-none text-muted-foreground">{t('eligibilite')}</dt>
          <dd className={cn(!avis.eligibility && 'font-medium text-warning')}>
            {avis.eligibility
              ? [t('preuve', { type: avis.eligibility.context_type }), avis.eligibility.context_label].filter(Boolean).join(' · ')
              : t('sansPreuve')}
          </dd>
        </div>
      </dl>
      {avis.reports.length > 0 ? (
        <div>
          <h3 className="mb-1.5 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('signalements')}</h3>
          <ul className="space-y-2" data-testid="moderation-signalements">
            {avis.reports.map((r, i) => (
              <li key={i} className="rounded-lg border border-border px-3 py-2 text-[0.8125rem]">
                <p className="flex flex-wrap items-center gap-x-2">
                  <span className="font-medium">{r.by?.name ?? t('anonyme')}</span>
                  {r.by_kind === 'agency' ? <span className="text-muted-foreground">({t('parLAgence')})</span> : null}
                  <span className="text-muted-foreground">· {f.jourMois(r.at)}</span>
                  <span className="ml-auto text-detail text-muted-foreground">{motifLu(tMotifs, r.reason_code)}</span>
                </p>
                {r.details ? <p className="mt-0.5 text-foreground">« {r.details} »</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

/** Les lettres que ce dossier accepte, pour l'aide du clavier : « C classer » n'apparaît pas sur un avis. */
function toucheesDuDossier(source: ModerationSourceType | undefined, decisions: readonly ModerationDecision[]) {
  const touches = new Set(source ? decisions.map((d) => toucheDeDecision(source, d)) : []);
  const oui = (lettre: string) => (touches.has(lettre) ? 'oui' : 'non');
  return { a: oui('A'), m: oui('M'), c: oui('C') };
}
