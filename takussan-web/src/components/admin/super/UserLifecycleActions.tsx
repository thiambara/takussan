'use client';

import { useTranslations } from 'next-intl';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAutorisation } from '@/components/admin/super/briques';
import { useToast } from '@/components/ui/toast';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { Autorisation } from '@/lib/navigation/inventaire-console';
import { postUserLifecycleAction, type UserLifecycleAction } from '@/lib/queries/super-admin';
import type { PlatformAbility } from '@/lib/platform-abilities';
import { ConfirmActionDialog } from './ConfirmActionDialog';

/** La phrase à retaper (jeton technique, comparé à la frappe), le geste exigé, le rendu. */
const GESTES: Record<UserLifecycleAction, { phrase: string; ability: PlatformAbility; destructive: boolean }> = {
  block: { phrase: 'BLOQUER', ability: 'platform.users.block', destructive: true },
  reactivate: { phrase: 'REACTIVER', ability: 'platform.users.block', destructive: false },
  erase: { phrase: 'EFFACER', ability: 'platform.users.erase', destructive: true },
};

/**
 * TCK-600, TCK-3087 — les gestes graves que le statut ET le niveau permettent, dans l'ordre du menu « ⋯ » : bloquer
 * (ou réactiver un compte bloqué), puis effacer. Rien sur un compte effacé, ni sur un opérateur (l'API le refuse :
 * `platform.revoke_operator_first`).
 */
export function gestesDuCycleDeVie(status: string | null, peut: Autorisation, operateur = false): UserLifecycleAction[] {
  if (status === 'deleted' || operateur) return [];
  return ([status === 'blocked' ? 'reactivate' : 'block', 'erase'] as const).filter((action) => peut(GESTES[action].ability));
}

/**
 * TCK-600 (sous-partie 3), TCK-3087 — le dialogue d'un geste grave sur un compte (bloquer, réactiver, effacer), ouvert
 * depuis le menu « ⋯ » de la fiche. Chaque geste exige un motif, la phrase retapée et, sur un refus de step-up, le
 * second facteur (TCK-1203). Un effacement refusé liste les obligations ouvertes (dans la modale) ; accepté, le toast
 * annonce sa date planifiée.
 */
export function UserLifecycleActions({
  userId,
  action,
  onClose,
}: {
  readonly userId: number;
  readonly action: UserLifecycleAction | null;
  readonly onClose: () => void;
}) {
  const t = useTranslations('superAdmin.userDetail.lifecycle');
  const fmt = useFormatteurs();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  // TCK-3037 — le dialogue juge lui-même son geste : un appelant qui l'ouvre sur une action que l'opérateur ne porte
  // pas n'ouvre rien (le menu « ⋯ » filtre déjà, par `gestesDuCycleDeVie`).
  const peut = useAutorisation();

  const mutation = useMutation({
    // TCK-1203 — bloquer, réactiver, effacer exigent un step-up : la garde, puis le rejeu.
    mutationFn: ({ action: geste, reason }: { action: UserLifecycleAction; reason: string }) =>
      avecGardeDoubleFacteur(() => postUserLifecycleAction(userId, geste, reason), garde),
    onSuccess: async (reponse, { action: geste }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['super-admin', 'user', userId] }),
        queryClient.invalidateQueries({ queryKey: ['super-admin', 'users'] }),
      ]);
      const planifie = geste === 'erase' ? (reponse.data as { scheduled_for?: string | null }).scheduled_for : null;
      toast.add({
        title: planifie ? t('toastErasureScheduled', { date: fmt.date(planifie) }) : t('toastDone'),
        type: 'success',
      });
      onClose();
    },
  });

  if (action === null || !peut(GESTES[action].ability)) return null;
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
          mutation.reset();
        }
      }}
      title={t(`${action}.title`)}
      description={t(`${action}.description`)}
      confirmPhrase={GESTES[action].phrase}
      confirmLabel={t(`${action}.label`)}
      destructive={GESTES[action].destructive}
      pending={mutation.isPending}
      reason={{ label: t('reasonLabel') }}
      error={mutation.error}
      onConfirm={(reason) => mutation.mutate({ action, reason })}
    />
  );
}
