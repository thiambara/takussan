'use client';

import { useId, useState, type ReactNode } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';

type Obligation = { type: string; id: number; label: string };

/** Les obligations ouvertes qu'un 422 `account_deletion.has_obligations` porte dans son corps. */
function obligationsDe(error: unknown): Obligation[] {
  if (!(error instanceof ApiError) || !error.data || typeof error.data !== 'object') return [];
  const liste = (error.data as { obligations?: unknown }).obligations;
  return Array.isArray(liste)
    ? liste.filter((o): o is Obligation => typeof o === 'object' && o !== null && typeof o.label === 'string')
    : [];
}

interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /**
   * Phrase the user must re-type to enable the confirm button (double confirmation).
   * TCK-3073 — facultative : un geste unitaire (rejouer UNE tâche) se confirme sans phrase ; la phrase reste aux
   * gestes de masse irréversibles (« Rejouer tout », « Supprimer »), cf. TCK-3070.
   */
  confirmPhrase?: string;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  /**
   * TCK-600 — un geste lourd (suspendre, lever, bloquer, effacer, retirer un opérateur) exige un
   * MOTIF : le bouton reste inactif tant qu'il est vide, et `onConfirm` le reçoit, rogné. Sans
   * cette prop, aucun champ, et `onConfirm` reçoit `''`.
   */
  // TCK-3084 — `minLength` : un motif trop court laisse le bouton inactif (la clôture d'un abonnement en exige 5).
  reason?: { label: string; maxLength?: number; minLength?: number };
  /** TCK-3084 — ce qui va se passer, rendu sous la description (« Ce qui se passe à la clôture »). */
  recapitulatif?: ReactNode;
  /** TCK-3738 — la saisie de `recapitulatif` est complète : `false` laisse le bouton inactif. */
  pret?: boolean;
  /** L'échec de l'API, affiché DANS la modale : la fermer l'aurait fait disparaître sans un mot. */
  error?: unknown;
  onConfirm: (reason: string) => void;
  /** P306.02 — où va le focus à la fermeture, quand la ligne du bouton d'ouverture a pu partir (`useFocusFinal`). */
  finalFocus?: DialogPrimitive.Popup.Props['finalFocus'];
}

/**
 * Double-confirmation modal for sensitive super-admin actions (verify /
 * suspend / impersonate). The operator must re-type the confirm phrase
 * before the primary action is enabled.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmPhrase,
  confirmLabel,
  destructive = false,
  pending = false,
  reason,
  recapitulatif, // TCK-3084
  pret = true,
  error,
  onConfirm,
  finalFocus,
}: ConfirmActionDialogProps) {
  const t = useTranslations('superAdmin.confirmDialog');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();
  const [typed, setTyped] = useState('');
  const [motif, setMotif] = useState('');
  const inputId = useId();
  const reasonId = useId();
  const enabled = pret && (confirmPhrase === undefined || typed.trim() === confirmPhrase) && (!reason || motif.trim().length >= Math.max(1, reason.minLength ?? 1)); // TCK-3084 — minLength

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // P287.09 — fermé pendant l'envoi, le dialogue emporterait le refus et la saisie : « Annuler » y est déjà inerte.
        if (pending) return;
        onOpenChange(o);
        if (!o) {
          setTyped('');
          setMotif('');
        }
      }}
    >
      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {recapitulatif ?? null /* TCK-3084 */}
        {reason ? (
          <div className="space-y-2">
            <label htmlFor={reasonId} className="block text-xs font-semibold text-muted-foreground">
              {reason.label}
            </label>
            <Textarea
              profil="texte-long"
              id={reasonId}
              placeholder={t('reasonPlaceholder')}
              value={motif}
              maxLength={reason.maxLength ?? 1000}
              onChange={(e) => setMotif(e.target.value)}
              data-testid="confirm-action-reason"
            />
          </div>
        ) : null}
        {/* TCK-3073 — sans phrase, aucun champ à retaper. */}
        {confirmPhrase !== undefined ? (
        <div className="space-y-2">
          {/* Le libellé est RELIÉ au champ (il ne l'était pas), et le champ est la primitive du DS :
              l'`<input>` nu n'avait ni fond de jeton ni anneau de focus visible. */}
          <label htmlFor={inputId} className="block text-xs font-semibold text-muted-foreground">
            {t('typePrompt')} <code className="rounded bg-muted px-1 font-mono text-foreground">{confirmPhrase}</code>
          </label>
          <Input
            profil="confirmation"
            id={inputId}
            placeholder={confirmPhrase}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            data-testid="confirm-action-input"
          />
        </div>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            <p>{messageErreur(error)}</p>
            {/* TCK-600 — un effacement refusé LISTE les obligations ouvertes (libellés de l'API). */}
            {obligationsDe(error).length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 ps-5">
                {obligationsDe(error).map((o) => (
                  <li key={`${o.type}-${o.id}-${o.label}`}>{o.label}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            {tCommon('actions.cancel')}
          </Button>
          <Button
            type="button"
            data-testid="confirm-action-submit"
            disabled={!enabled || pending}
            // P287.09 — `disabled` seul ferait perdre le focus au navigateur : il reste sur le bouton pendant l'envoi.
            focusableWhenDisabled={pending}
            variant={destructive ? 'destructive' : 'default'}
            onClick={() => onConfirm(reason ? motif.trim() : '')}
          >
            {pending ? t('pending') : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
