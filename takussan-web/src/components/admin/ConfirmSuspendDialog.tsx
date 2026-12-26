'use client';

import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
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
import { nomAffichable, type IdentiteAvecId } from '@/lib/identite';
import type { TeamSuspensionAction } from '@/lib/queries/team-suspension';

type MinimalMember = IdentiteAvecId;

interface ConfirmSuspendDialogProps<T extends MinimalMember> {
  readonly target: { member: T; action: TeamSuspensionAction } | null;
  readonly onCancel: () => void;
  readonly onConfirm: (member: T, action: TeamSuspensionAction) => void;
  readonly isPending?: boolean;
  /** TCK-3954 (P342.08) — le geste prend l'accès à l'équipe ET l'accès de bailleur : la confirmation les nomme. */
  readonly deuxAcces?: boolean;
  /** P287.03 — l'échec du geste, au-dessus des boutons. Absent : l'appelant le dit ailleurs (la page Équipe). */
  readonly refus?: ReactNode;
}

/**
 * TCK-587 — confirmation de « Suspendre de l'agence » / « Réactiver dans l'agence ».
 *
 * Le texte dit que le COMPTE n'est pas touché : c'est toute la différence avec le blocage que la
 * console proposait avant ce ticket, qui coupait le membre de toutes ses agences à la fois.
 */
export function ConfirmSuspendDialog<T extends MinimalMember>({
  target,
  onCancel,
  onConfirm,
  isPending,
  deuxAcces = false,
  refus,
}: ConfirmSuspendDialogProps<T>) {
  const t = useTranslations('admin.team.suspension');
  const name = target ? nomAffichable(target.member) : '';
  const suspend = target?.action === 'suspend';

  return (
    <Dialog open={target !== null} onOpenChange={(next) => (!next ? onCancel() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {suspend ? t('suspendTitle', { name }) : t('reactivateTitle', { name })}
          </DialogTitle>
          <DialogDescription>
            {suspend ? t('suspendDescription', { name }) : t('reactivateDescription', { name })}
            {deuxAcces ? <span className="mt-2 block">{suspend ? t('suspendBothAccesses', { name }) : t('reactivateBothAccesses', { name })}</span> : null}
          </DialogDescription>
        </DialogHeader>
        {refus}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={isPending}>
            {t('cancel')}
          </Button>
          <Button
            variant={suspend ? 'destructive' : 'default'}
            onClick={() => (target ? onConfirm(target.member, target.action) : undefined)}
            disabled={isPending}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {suspend ? t('confirmSuspend') : t('confirmReactivate')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
