'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { commenceParUneVoyelle } from './utilisateurs/personne';

/** Le motif minimal que l'API accepte (`StartImpersonationRequest`). */
export const MOTIF_MINIMUM = 10;

/**
 * TCK-3082 — les refus de la cible (`ImpersonationService::refusal`), dits par le front
 * (`superAdmin.pages.users.impersonateRefusal.*`), jamais par le `message` de l'API.
 */
export const REFUS_D_IMPERSONATION: Readonly<Record<string, string>> = {
  'impersonation.target_self': 'targetSelf',
  'impersonation.target_operator': 'targetOperator',
  'impersonation.target_inactive': 'targetInactive',
};

interface ImpersonationStartDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetName: string;
  /** TCK-3087 — « qui » de la personne visée, sous le titre (« Locataire chez Dakar Immo »). */
  sousTitre?: string;
  pending: boolean;
  error: unknown;
  onConfirm: (reason: string) => void;
}

/**
 * TCK-600 (ADR-0055) — démarrer une session d'impersonation : l'effet est dit en clair (lecture
 * seule, 15 minutes, la personne sera prévenue), le motif est saisi, et la phrase de confirmation
 * est TRADUITE — elle était le littéral français `IMPERSONIFIER`, servi tel quel en anglais et en
 * wolof.
 */
export function ImpersonationStartDialog({
  open,
  onOpenChange,
  targetName,
  sousTitre,
  pending,
  error,
  onConfirm,
}: ImpersonationStartDialogProps) {
  const t = useTranslations('superAdmin.pages.users');
  // TCK-3087 — « Consulter en tant que … » (décision 4a) : l'effet en clair, sur la fiche seulement.
  const tC = useTranslations('superAdmin.personnes.consulter');
  const tConfirm = useTranslations('superAdmin.confirmDialog');
  const tCommon = useTranslations('common');
  const tRefus = useTranslations('superAdmin.pages.users.impersonateRefusal');
  const messageErreur = useMessageErreurApi({ tables: [{ t: tRefus, codes: REFUS_D_IMPERSONATION }] }); // TCK-3082
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const reasonId = useId();
  const phraseId = useId();
  const phrase = t('impersonateConfirmPhrase');
  const message = error ? messageErreur(error) : null;
  const pret = reason.trim().length >= MOTIF_MINIMUM && typed.trim() === phrase;

  return (
    <Dialog
      open={open}
      onOpenChange={(ouvert) => {
        onOpenChange(ouvert);
        if (!ouvert) {
          setReason('');
          setTyped('');
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tC('titre', { nom: targetName, elision: commenceParUneVoyelle(targetName) ? 'oui' : 'non' })}</DialogTitle>
          {sousTitre ? <DialogDescription>{sousTitre}</DialogDescription> : null}
        </DialogHeader>
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm leading-relaxed" data-testid="effet-de-la-consultation">
          <p className="text-[0.6875rem] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{tC('effetTitre')}</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-pretty">
            <li>{tC.rich('effet', { strong: (morceau) => <strong className="font-semibold">{morceau}</strong> })}</li>
            <li>{tC('bandeau')}</li>
            <li>{tC('journal')}</li>
          </ul>
        </div>
        <div className="space-y-2">
          <Label htmlFor={reasonId}>{tC('motif', { min: MOTIF_MINIMUM })}</Label>
          <Textarea
            profil="texte-long"
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={tC('motifExemple')}
            maxLength={1000}
            data-testid="impersonate-reason"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor={phraseId} className="block text-detail font-semibold text-muted-foreground">
            {tConfirm('typePrompt')} <code className="rounded bg-muted px-1 font-mono text-foreground">{phrase}</code>
          </label>
          <Input
            profil="confirmation"
            id={phraseId}
            placeholder={phrase}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            data-testid="confirm-action-input"
          />
        </div>
        <p className="text-detail text-muted-foreground">{tC('secondFacteur')}</p>
        {message ? <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{message}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {tCommon('actions.cancel')}
          </Button>
          <Button
            type="button"
            data-testid="confirm-action-submit"
            disabled={!pret || pending}
            onClick={() => onConfirm(reason.trim())}
          >
            {pending ? tConfirm('pending') : tC('commencer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
