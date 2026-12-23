'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { RadarOutcomeRequest, RadarOutreach } from '@/types/radar';
import { CanalMessage } from './CanalMessage';
import { DeposerReponse } from './DeposerReponse';
import { DialogueIssue } from './DialogueIssue';
import { ReponseVerdict } from './ReponseVerdict';
import { derniereReponse, reponsesRecentesDabord, verificationEnCours } from './reponses';

interface SuiviMessageProps {
  readonly message: RadarOutreach;
  /** Pas de prise à soi, STOP, ou un autre geste en cours : rien ne se dépose ni ne se décide. */
  readonly desactive: boolean;
  readonly depotEnCours: boolean;
  readonly relanceEnCours: boolean;
  /** TCK-2426 — une réponse reçue par l'API de l'annonceur attend son issue : l'API refuserait la préparation de la relance. */
  readonly relanceFermee: boolean;
  readonly sansReponseEnCours: boolean;
  readonly onDeposer: (fichiers: readonly File[]) => Promise<boolean>;
  readonly onIssue: (demande: RadarOutcomeRequest) => Promise<unknown>;
  readonly onRelancer: () => void;
  readonly onSansReponse: () => void;
  /** TCK-3062 — « Poser l'issue » de la tête d'état ouvre LE dialogue de ce message (un seul dialogue, pas deux). */
  readonly issueDemandee?: boolean;
  readonly onIssueFermee?: () => void;
}

/**
 * TCK-2388 — un message envoyé qui attend son issue : ses réponses (la plus récente d'abord, avec leur verdict), le
 * dépôt d'une nouvelle, le geste qui tranche, et la relance. L'échéance est celle de l'API (`follow_up.due_at`) :
 * ce panneau n'écrit aucun délai.
 *
 * Quand la file propose « sans réponse » (les relances sont épuisées et l'échéance passée), le geste principal
 * devient « Classer sans réponse » et la relance n'est plus offerte.
 */
export function SuiviMessage({
  message,
  desactive,
  depotEnCours,
  relanceEnCours,
  relanceFermee,
  sansReponseEnCours,
  onDeposer,
  onIssue,
  onRelancer,
  onSansReponse,
  issueDemandee = false,
  onIssueFermee,
}: SuiviMessageProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser');
  const tHistorique = useTranslations('superAdmin.pages.radar.advertiser.history');
  const fmt = useFormatteurs();
  const [dialogueLocal, setDialogueLocal] = useState(false);
  const dialogue = dialogueLocal || (issueDemandee && !desactive);
  const setDialogue = (ouvert: boolean) => {
    setDialogueLocal(ouvert);
    if (!ouvert) onIssueFermee?.();
  };
  // Lu une fois à l'affichage : « due depuis » ou « prévue le » ne dépend pas de la seconde.
  const [maintenant] = useState(() => Date.now());

  const reponses = reponsesRecentesDabord(message.consents);
  const derniere = derniereReponse(message.consents);
  const enAttente = verificationEnCours(message.consents);
  const suivi = message.follow_up;
  const echeance = suivi?.due_at ?? null;
  const due = echeance !== null && new Date(echeance).getTime() <= maintenant;
  const proposeSansReponse = suivi?.propose_no_answer === true;
  // TCK-3062 (maquette `AFaireReponse`) — une réponse à lire passe d'abord : l'en-tête du message et la relance la suivent,
  // à toute largeur ; sans réponse, au téléphone seul (`ReponseTelephone`).
  const apres = reponses.length > 0;

  return (
    // TCK-3062 — sans cadre (il vit dans « À faire », maquette `AFaireReponse`) ; au téléphone (`ReponseTelephone`), la réponse
    // et son verdict viennent d'abord, en cartes ; l'en-tête du message (envoi, canal) et la relance passent après le geste.
    <article className="flex flex-col gap-4 max-md:gap-3" data-testid="radar-suivi-message" data-outreach={message.id}>
      <header className={cn('flex flex-wrap items-start justify-between gap-2', apres ? 'order-1' : 'max-md:order-1')}>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            {message.sent_at !== null ? t('awaiting.sentAt', { date: fmt.dateTime(message.sent_at) }) : null}
          </p>
          {/* TCK-2426 — par où il est parti : une réponse par l'API n'arrive que sur un message envoyé par l'API. */}
          <p className="text-detail text-muted-foreground"><CanalMessage message={message} avecExplication /></p>
        </div>
        <span className="text-detail text-muted-foreground uppercase">{message.locale}</span>
      </header>

      {message.outcome !== null ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-foreground" data-testid="radar-suivi-issue">
          {t('awaiting.outcomeSet', {
            outcome: tHistorique(`outcomes.${message.outcome}`),
            date: message.outcome_at !== null ? fmt.dateTime(message.outcome_at) : '—',
          })}
        </p>
      ) : null}

      <section aria-label={t('reply.heading')} className="space-y-3">
        <h3 className={cn('text-sm font-semibold text-foreground', apres ? 'sr-only' : 'max-md:sr-only')}>{t('reply.heading')}</h3>
        {reponses.length === 0 ? <p className="text-sm text-muted-foreground">{t('reply.none')}</p> : null}
        {reponses.map((reponse) => <ReponseVerdict key={reponse.id} reponse={reponse} message={message.message} />)}
        {enAttente ? <p className="text-detail text-muted-foreground">{t('reply.waitVerdict')}</p> : null}
        <DeposerReponse onDeposer={onDeposer} desactive={desactive || enAttente} enCours={depotEnCours} />
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant={proposeSansReponse ? 'outline' : 'default'} disabled={desactive} onClick={() => setDialogue(true)}>
          {t('outcome.open')}
        </Button>
      </div>

      {suivi ? (
        <section aria-label={t('followUp.heading')} className={cn('space-y-2 border-t pt-3', apres ? 'order-2' : 'max-md:order-2')} data-testid="radar-suivi-relance">
          <h3 className="text-sm font-semibold text-foreground">{t('followUp.heading')}</h3>
          {echeance !== null ? (
            <p className="text-sm text-foreground">
              {due ? t('followUp.dueSince', { date: fmt.date(echeance) }) : t('followUp.dueOn', { date: fmt.date(echeance) })}
            </p>
          ) : null}
          {proposeSansReponse ? (
            <>
              <p className="text-detail text-muted-foreground">{t('followUp.noAnswerHint')}</p>
              <Button type="button" disabled={desactive || sansReponseEnCours} onClick={onSansReponse}>
                {sansReponseEnCours ? t('followUp.noAnswering') : t('followUp.noAnswer')}
              </Button>
            </>
          ) : due ? (
            <Button type="button" variant="outline" disabled={desactive || relanceFermee || relanceEnCours} onClick={onRelancer}>
              {relanceEnCours ? t('followUp.preparing') : t('followUp.prepare')}
            </Button>
          ) : null}
        </section>
      ) : null}

      <DialogueIssue open={dialogue} onOpenChange={setDialogue} reponse={derniere} envoyeLe={message.sent_at} annonces={message.listing_ids} onConfirmer={async (demande) => {
        await onIssue(demande);
        setDialogue(false);
      }} />
    </article>
  );
}
