import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PageHeader } from '@/components/console';
import { CustomerPayments } from '@/components/payments/CustomerPayments';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard.pages.myPayments');
  return { title: t('metaTitle') };
}

/**
 * P376.01 (TCK-4076) — ce que paie lui-même un compte qui tient aussi un profil : son loyer, ses quittances, ses
 * factures, comme un locataire les lit. Le client et le locataire ont le même à
 * `/app/payments`.
 */
export default async function MesPaiementsPage() {
  const t = await getTranslations('dashboard.pages.myPayments');
  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <CustomerPayments />
    </div>
  );
}
