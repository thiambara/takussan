'use client';

import { useTranslations } from 'next-intl';

import { useApiQuery } from '@/hooks/useApiQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { ApiResponse } from '@/types/api';

interface ReferenceDejaUtiliseeProps {
  /** `/api/leases/{id}/payment-reference` ou `/api/bookings/{id}/payment-reference`. */
  readonly chemin: string;
  readonly reference: string | undefined;
}

/**
 * P349.08 — « cette référence a déjà servi », dit sous le champ avant l'envoi, sans jamais bloquer : un même virement
 * peut couvrir deux loyers. Une lecture qui échoue ne dit rien.
 */
export function ReferenceDejaUtilisee({ chemin, reference }: ReferenceDejaUtiliseeProps) {
  const saisie = (reference ?? '').trim();
  return saisie === '' ? null : <Signal chemin={chemin} reference={saisie} />;
}

function Signal({ chemin, reference }: { readonly chemin: string; readonly reference: string }) {
  const t = useTranslations('payments.saisie');
  const posee = useDebouncedValue(reference, 400);
  const lecture = useApiQuery<ApiResponse<{ already_used: boolean }>>(
    ['payments', 'reference', chemin, posee],
    `${chemin}?transaction_id=${encodeURIComponent(posee)}`,
    { staleTime: 0 },
  );
  return (
    <p role="status" className="mt-1 text-xs text-warning empty:hidden">
      {posee === reference && lecture.data?.data.already_used === true ? t('referenceDejaUtilisee') : null}
    </p>
  );
}
