'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RADAR_REASON_MAX, type RadarConsent, type RadarSettleRequest } from '@/types/radar';
import { ReponseVerdict } from './ReponseVerdict';
import { refusLu } from './reponses';
import { useMessageEchecAnnonceur } from './useMessageEchecAnnonceur';

interface ReponseApresIssueProps {
  readonly reponse: RadarConsent;
  /** Le texte du message auquel elle répond. */
  readonly message: string;
  /** Pas de prise à soi, STOP, ou un autre geste en cours. */
  readonly desactive: boolean;
  /** Rend la promesse de l'API ; un refus la fait échouer, le bloc le dit. */
  readonly onTrancher: (demande: RadarSettleRequest) => Promise<unknown>;
}

/**
 * TCK-3191 (ADR-0143 amendé le 2026-12-23) — une réponse arrivée APRÈS l'issue finale de son message : l'issue ne bouge plus,
 * la réponse se tranche sur elle-même. « Lue, sans suite » rouvre les envois ; « STOP » est définitif, un second geste le
 * confirme. Un refus clair vaut STOP : le lire « sans suite » contre le verdict de l'IA demande un motif écrit, que l'API exige
 * aussi (422 `radar.consent.refusal_reason_required`).
 */
export function ReponseApresIssue({ reponse, message, desactive, onTrancher }: ReponseApresIssueProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.settle');
  const tIssue = useTranslations('superAdmin.pages.radar.advertiser.outcome');
  const messageEchec = useMessageEchecAnnonceur();
  const champMotif = useId();
  const [motif, setMotif] = useState('');
  const [etapeStop, setEtapeStop] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<unknown>(null);

  const refus = refusLu(reponse);
  const ferme = desactive || enCours;
  const raison = motif.trim();

  const trancher = async (demande: RadarSettleRequest) => {
    setEnCours(true);
    setErreur(null);
    try {
      await onTrancher(demande);
    } catch (e) {
      setErreur(e);
      setEtapeStop(false);
    } finally {
      setEnCours(false);
    }
  };

  return (
    <article className="space-y-3" data-testid="radar-reponse-apres-issue" data-reponse={reponse.id}>
      <p className="text-sm text-foreground">{t('hint')}</p>
      <ReponseVerdict reponse={reponse} message={message} />
      {etapeStop ? (
        <>
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{tIssue('stopWarning')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={enCours} onClick={() => setEtapeStop(false)}>{tIssue('back')}</Button>
            <Button type="button" variant="destructive" disabled={ferme} onClick={() => void trancher({ decision: 'stop' })}>
              {enCours ? tIssue('saving') : tIssue('stopConfirm')}
            </Button>
          </div>
        </>
      ) : (
        <>
          {refus ? (
            <div className="space-y-1.5">
              <p className="text-sm text-foreground">{t('refusal')}</p>
              <Label htmlFor={champMotif}>{t('reasonLabel')}</Label>
              <Textarea
                profil="texte-long"
                id={champMotif}
                value={motif}
                onChange={(event) => setMotif(event.target.value)}
                maxLength={RADAR_REASON_MAX}
                disabled={ferme}
                placeholder={t('reasonPlaceholder')}
              />
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={refus ? 'outline' : 'default'} disabled={ferme || (refus && raison === '')} onClick={() => void trancher({ decision: 'read', ...(refus ? { reason: raison } : {}) })}>
              {enCours ? tIssue('saving') : t('read')}
            </Button>
            <Button type="button" variant={refus ? 'destructive' : 'outline'} disabled={ferme} onClick={() => setEtapeStop(true)}>{t('stop')}</Button>
          </div>
        </>
      )}
      {erreur ? <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{messageEchec(erreur)}</p> : null}
    </article>
  );
}
