'use client';

import { useTranslations } from 'next-intl';

import { useBookings } from '@/lib/queries/bookings';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';

/**
 * TCK-3245 (P267.06, décision du porteur) — au moment de supprimer un bien, combien de demandes en attente il
 * porte : elles lui survivent et ne s'accepteront plus. Lu à l'ouverture du dialogue, qui ne monte qu'alors ;
 * ne bloque rien. Un compte illisible se dit, il ne se tait pas.
 */
export function DemandesEnAttenteDuBien({ propertyId }: { readonly propertyId: number }) {
  const t = useTranslations('propertyDashboard.actions');
  useLecturesDuServeur();
  const { data, isError } = useBookings({ propertyId, status: 'pending', per_page: 1 });
  useAttendreLesLectures();
  const count = data?.meta.total ?? 0;
  if (!isError && count === 0) return null;
  return (
    <p role="status" className="rounded-lg bg-warning/15 px-3 py-2 text-sm leading-snug text-foreground">
      {isError ? t('deletePendingUnread') : t('deletePending', { count })}
    </p>
  );
}
