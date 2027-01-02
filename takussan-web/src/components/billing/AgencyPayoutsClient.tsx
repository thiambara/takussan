'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { EchecDeLecture } from '@/components/feedback';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { lectureManquante } from '@/lib/nature-de-l-erreur';
import { fetchMyPlatformPayouts } from '@/lib/queries/super-admin';
import { PayoutTable } from './PayoutTable';

export function AgencyPayoutsClient() {
  // ⚠ `emptyHint` n'est PAS dans `ATTRS_AFFICHAGE` du scanner (`scripts/i18n-scan.mjs`) : ce
  // libellé français était affiché et n'a JAMAIS été compté. Le total de la garde est un plancher,
  // pas un inventaire — TCK-292 le dit, et ce fichier en est le cas concret dans le lot H.
  const t = useTranslations('billing.platformPayouts.table');
  useLecturesDuServeur();
  const query = useQuery({
    queryKey: ['me', 'payouts'],
    queryFn: fetchMyPlatformPayouts,
  });
  useAttendreLesLectures();

  // P269.10 (TCK-3283) — des reversements non lus ne sont pas « aucun reversement ».
  if (lectureManquante(query)) return <EchecDeLecture lectures={[query]} />;

  return (
    <PayoutTable
      payouts={query.data?.data ?? []}
      isLoading={query.isLoading}
      emptyHint={t('emptyForAgency')}
      hideAgency
    />
  );
}
