import { getTranslations } from 'next-intl/server';
import { AdminPayoutsClient } from '@/components/billing/AdminPayoutsClient';
import { PageHeader } from '@/components/console';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export default async function Page() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/payouts');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.payouts');

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
      />
      <AdminPayoutsClient />
    </div>
  );
}
