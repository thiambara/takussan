'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { Geste } from '@/components/admin/super/briques/Geste';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { Button } from '@/components/ui/button';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { postDoublonRembourse } from '@/lib/queries/super-admin';
import type { PaymentSupervisionRow } from '@/types/super-admin';

/**
 * ADR-0159, point 7 — « Doublon remboursé » de la console : Takussan a encaissé cette somme en trop et l'a rendue au payeur. Le geste
 * le constate, il n'envoie rien.
 */
export function DoublonRembourse({ ligne }: { readonly ligne: PaymentSupervisionRow }) {
  const t = useTranslations('superAdmin.paiements.doublonRembourse');
  const fmt = useFormatteurs();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const constat = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => postDoublonRembourse(ligne), garde),
    onSuccess: () => {
      setOuvert(false);
      return queryClient.invalidateQueries({ queryKey: ['super-admin'] });
    },
  });

  return (
    <>
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Button type="button" variant="outline" size="sm" onClick={() => setOuvert(true)}>
          {t('action')}
        </Button>
      </Geste>
      <ConfirmActionDialog
        open={ouvert}
        onOpenChange={(o) => {
          setOuvert(o);
          if (!o) constat.reset();
        }}
        title={t('titre')}
        description={t('effet', {
          montant: fmt.montantCourt(ligne.amount, ligne.currency),
          payeur: ligne.counterparty?.name ?? '—',
          reference: ligne.reference_number ?? `#${ligne.id}`,
        })}
        confirmLabel={t('action')}
        pending={constat.isPending}
        error={constat.error}
        onConfirm={() => constat.mutate()}
      />
    </>
  );
}
