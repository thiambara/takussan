'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { Button } from '@/components/ui/button';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { postEndLease } from '@/lib/queries/super-admin';
import { Geste } from '@/components/admin/super/briques/Geste';
import { ConfirmActionDialog } from './ConfirmActionDialog';

/**
 * P345.02 (TCK-3991) — le bail d'un hôte bloqué, que personne d'autre ne peut terminer : la console y met fin, à la date que
 * l'API a dite. Une fois la fin posée, la ligne ne dit plus que cette date : l'effacement l'attend.
 */
export function FinDeBailParLaConsole({ bailId, date }: { readonly bailId: number; readonly date: string }) {
  const t = useTranslations('superAdmin.confirmDialog.obligations');
  const fmt = useFormatteurs();
  const garde = useGardeDoubleFacteur();
  const [ouvert, setOuvert] = useState(false);
  const fin = useMutation({
    mutationFn: (reason: string) => avecGardeDoubleFacteur(() => postEndLease(bailId, reason), garde),
    onSuccess: () => setOuvert(false),
  });

  if (fin.data) {
    return <span className="block" role="status">{t('geste.await_lease_end', { date: fmt.date(fin.data.data.effective_date) })}</span>;
  }

  return (
    <>
      <span className="block">{t('geste.end_lease_by_console', { date: fmt.date(date) })}</span>
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Button type="button" variant="outline" size="sm" className="mt-1" onClick={() => setOuvert(true)}>
          {t('finDeBail.action')}
        </Button>
      </Geste>
      <ConfirmActionDialog
        open={ouvert}
        onOpenChange={(o) => {
          setOuvert(o);
          if (!o) fin.reset();
        }}
        title={t('finDeBail.titre')}
        description={t('finDeBail.effet', { date: fmt.date(date) })}
        confirmLabel={t('finDeBail.action')}
        destructive
        pending={fin.isPending}
        reason={{ label: t('finDeBail.motif') }}
        error={fin.error}
        onConfirm={(reason) => fin.mutate(reason)}
      />
    </>
  );
}
