import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SignauxWebDesVisiteursTable } from '@/components/admin/super/SignauxWebDesVisiteurs';
import { PageHeader } from '@/components/console';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.webVitals');
  return { title: t('title') };
}

/**
 * TCK-3025 (ADR-0141 § 6) — `/super-admin/web-vitals` : les Core Web Vitals des vrais visiteurs du
 * site public, par gabarit. Lue au geste `platform.reports.view`, celui de la route d'API et de
 * l'entrée de la barre latérale.
 */
export default async function SuperAdminWebVitalsPage() {
  const t = await getTranslations('superAdmin.pages.webVitals');

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <SignauxWebDesVisiteursTable />
    </div>
  );
}
