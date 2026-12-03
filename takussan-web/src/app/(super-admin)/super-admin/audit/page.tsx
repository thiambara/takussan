import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CrossTenantAuditTable } from '@/components/admin/super/CrossTenantAuditTable';
import { PageHeader } from '@/components/console';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.audit');
  return { title: t('metaTitle') };
}

export default async function SuperAdminAuditPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/audit');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.audit');

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
      />
      <CrossTenantAuditTable />
    </div>
  );
}
