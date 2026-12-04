'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { codeMetierDe } from '@/lib/api';
import { cn } from '@/lib/utils';
import { RADAR_OUTREACH_OUTCOMES, RADAR_REASON_MAX, type RadarConsent, type RadarOutcomeRequest, type RadarOutreachOutcome } from '@/types/radar';
import { DISCORDANCES_RADAR } from '../codes-radar';
import { discordancesDe, ecartsDeLErreur, issueProposee } from './reponses';
import { useMessageEchecAnnonceur } from './useMessageEchecAnnonceur';

interface DialogueIssueProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** La réponse que l'API jugera : la plus récente du message, ou `null` si aucune n'est déposée. */
  readonly reponse: RadarConsent | null;
  /** Rend la promesse de l'API ; un refus la fait échouer, le dialogue le dit et reste ouvert. */
  readonly onConfirmer: (demande: RadarOutcomeRequest) => Promise<unknown>;
  /** TCK-3062 — l'envoi du message, pour le titre « Issue du message du 17 nov. » ; absent, le titre reste nu. */
  readonly envoyeLe?: string | null;
  /** TCK-3062 (clôture) — les annonces du message : l'attestation d'un accord les nomme (« pour l'annonce n° 1036 »). */
  readonly annonces?: readonly number[];
}

const CODE_MOTIF_EXIGE = 'radar.consent.reason_required';

/**
 * TCK-2388 — saisir l'issue d'un message : le seul geste qui CONFIRME une réponse. Prérempli par le classement de l'IA
 * (`ambiguous` ne propose rien). Trois garde-fous, tous doublés côté API :
 * - « accord » n'existe que pour une réponse déposée ;
 * - un accord que le verdict ne soutient pas (écarts listés, ou aucun verdict) exige un motif écrit ;
 * - STOP est définitif : un second geste explicite le confirme.
 *
 * TCK-3062 (clôture, décision de la session du 2026-12-04) — un quatrième, du seul écran : quand une réponse est
 * déposée, l'opérateur atteste l'avoir lue (« J'ai lu la réponse : elle accepte les clauses… »), et « Poser l'issue »
 * reste fermé tant que la case n'est pas cochée. Elle repart décochée à chaque ouverture et à chaque changement
 * d'issue (la phrase dit ce que l'issue choisie affirme). Elle n'est PAS doublée côté API : ADR-0077 et ADR-0081
 * inchangés. Sans réponse déposée, il n'y a rien à attester : pas de case.
 */
export function DialogueIssue({ open, onOpenChange, reponse, onConfirmer, envoyeLe = null, annonces = [] }: DialogueIssueProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.outcome');
  const fmt = useFormatteurs();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* TCK-3062 (maquette `DialogueIssue`, 560 px) — la réponse citée, les issues en une liste, le geste qui nomme l'issue. */}
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{envoyeLe ? t('titleDated', { date: fmt.date(envoyeLe) }) : t('title')}</DialogTitle>
          <DialogDescription className="text-pretty">{t('description')}</DialogDescription>
        </DialogHeader>
        {/* Le contenu se monte à l'ouverture : l'état (issue prérempliée, motif, étape STOP) repart à neuf. */}
        <FormulaireIssue reponse={reponse} annonces={annonces} onConfirmer={onConfirmer} onAnnuler={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

interface FormulaireIssueProps {
  readonly reponse: RadarConsent | null;
  readonly annonces: readonly number[];
  readonly onConfirmer: (demande: RadarOutcomeRequest) => Promise<unknown>;
  readonly onAnnuler: () => void;
}

function FormulaireIssue({ reponse, annonces, onConfirmer, onAnnuler }: FormulaireIssueProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.outcome');
  const messageEchec = useMessageEchecAnnonceur();
  const nom = useId();
  const champMotif = useId();
  const refMotif = useRef<HTMLTextAreaElement>(null);

  const [issue, setIssue] = useState<RadarOutreachOutcome | null>(() => issueProposee(reponse));
  const [motif, setMotif] = useState('');
  const [etapeStop, setEtapeStop] = useState(false);
  const [enCours, setEnCours] = useState(false);
  /** L'attestation de lecture : décochée au montage (chaque ouverture) et à chaque changement d'issue. */
  const [atteste, setAtteste] = useState(false);
  const [erreur, setErreur] = useState<unknown>(null);
  /** Les écarts que l'API a donnés avec son 422 « motif exigé » : `null` tant qu'elle n'a rien exigé. */
  const [ecartsServeur, setEcartsServeur] = useState<string[] | null>(null);

  const serveurExigeMotif = ecartsServeur !== null;
  // Ce que l'écran voit d'abord ; si l'API en voit davantage (un 422), c'est elle qu'on liste.
  const ecartsLocaux = discordancesDe(reponse);
  const ecarts = ecartsLocaux.length > 0 ? ecartsLocaux : (ecartsServeur ?? []);
  const motifExige = issue === 'consented' && (ecarts.length > 0 || serveurExigeMotif);
  const motifManquant = motifExige && motif.trim() === '';
  const sansReponse = reponse === null;
  const attestationManquante = !sansReponse && !atteste;

  // Un 422 « motif exigé » ramène le regard sur le champ à remplir.
  useEffect(() => {
    if (serveurExigeMotif) refMotif.current?.focus();
  }, [serveurExigeMotif]);

  const envoyer = async () => {
    if (issue === null) return;
    setEnCours(true);
    setErreur(null);
    try {
      const raison = motif.trim();
      await onConfirmer({ outcome: issue, ...(issue === 'consented' && raison !== '' ? { reason: raison } : {}) });
    } catch (e) {
      setErreur(e);
      setEtapeStop(false);
      if (codeMetierDe(e) === CODE_MOTIF_EXIGE) setEcartsServeur(ecartsDeLErreur(e));
    } finally {
      setEnCours(false);
    }
  };

  const valider = () => {
    if (issue === 'stop' && !etapeStop) {
      setEtapeStop(true);
      return;
    }
    void envoyer();
  };

  if (etapeStop) {
    return (
      <>
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" data-testid="radar-issue-stop">
          {t('stopWarning')}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={enCours} onClick={() => setEtapeStop(false)}>{t('back')}</Button>
          <Button type="button" variant="destructive" disabled={enCours} onClick={valider}>
            {enCours ? t('saving') : t('stopConfirm')}
          </Button>
        </DialogFooter>
      </>
    );
  }

  const proposee = issueProposee(reponse);
  const citation = reponse?.verdict?.reply_text ?? null;

  return (
    <>
      {citation ? (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-ui text-foreground" data-testid="radar-issue-citation">« {citation} »</p>
      ) : null}
      <fieldset disabled={enCours}>
        <legend className="mb-1.5 text-detail font-medium text-muted-foreground">{t('legend')}</legend>
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {RADAR_OUTREACH_OUTCOMES.map((code) => {
          const ferme = code === 'consented' && sansReponse;
          return (
            <label
              key={code}
              className={cn(
                'grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 px-3 py-2.5 text-ui has-[:checked]:bg-primary/5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring',
              )}
            >
              <input
                type="radio"
                name={nom}
                value={code}
                checked={issue === code}
                disabled={ferme}
                onChange={() => {
                  setIssue(code);
                  setAtteste(false);
                }}
                className="row-span-2 mt-1 accent-primary"
              />
              <span className="flex flex-wrap items-baseline gap-x-2 font-medium text-foreground">
                {t(`options.${code}`)}
                {code === proposee ? <span className="text-detail font-normal text-muted-foreground">{t('proposed')}</span> : null}
              </span>
              <span className="text-detail text-muted-foreground">{ferme ? t('noReply') : t(`hints.${code}`)}</span>
            </label>
          );
        })}
        </div>
      </fieldset>

      {issue === 'consented' && ecarts.length > 0 ? (
        <div className="rounded-lg border border-warning/60 bg-warning/5 p-3" data-testid="radar-issue-ecarts">
          <p className="text-sm font-medium text-foreground">{t('discordancesHeading')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-foreground">
            {ecarts.map((code) => (
              <li key={code}>{DISCORDANCES_RADAR[code] ? t(`discordances.${DISCORDANCES_RADAR[code]}`) : code}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {motifExige ? (
        <div className="space-y-1.5">
          <Label htmlFor={champMotif}>{t('reasonRequiredLabel')}</Label>
          <Textarea
            profil="texte-long"
            placeholder={t('reasonRequiredPlaceholder')}
            id={champMotif}
            ref={refMotif}
            value={motif}
            onChange={(event) => setMotif(event.target.value)}
            maxLength={RADAR_REASON_MAX}
            required
            aria-invalid={serveurExigeMotif && motif.trim() === ''}
            aria-describedby={`${champMotif}-aide`}
          />
          <p id={`${champMotif}-aide`} className="text-detail text-muted-foreground">{t('reasonRequiredHint')}</p>
        </div>
      ) : null}

      {!sansReponse && issue !== null ? (
        // La case de la partie connectée (`ui/Checkbox`, coche lucide), comme la maquette ; le libellé l'enveloppe : il est la cible.
        <label className="flex cursor-pointer items-start gap-2 text-ui text-foreground" data-testid="radar-issue-attestation">
          <Checkbox
            checked={atteste}
            disabled={enCours}
            onCheckedChange={(coche) => setAtteste(coche === true)}
            className="mt-px"
          />
          <span>
            {issue === 'consented'
              ? annonces.length > 0
                ? t('attestation.consented', { count: annonces.length, numeros: annonces.join(', ') })
                : t('attestation.consentedSansAnnonce')
              : t(`attestation.${issue}`)}
          </span>
        </label>
      ) : null}

      {erreur ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="radar-issue-erreur">
          {messageEchec(erreur)}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={enCours} onClick={onAnnuler}>{t('cancel')}</Button>
        <Button
          type="button"
          disabled={enCours || issue === null || motifManquant || attestationManquante || (issue === 'consented' && sansReponse)}
          onClick={valider}
        >
          {enCours ? t('saving') : issue === null ? t('confirm') : t('confirmOutcome', { outcome: t(`options.${issue}`) })}
        </Button>
      </DialogFooter>
    </>
  );
}
