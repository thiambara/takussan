import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SignauxWebDesVisiteursTable } from '@/components/admin/super/SignauxWebDesVisiteurs';
import { PageHeader } from '@/components/console';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';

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
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/web-vitals');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.webVitals');

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('subtitle')} dessous={<SousNavigation />} />
      <SignauxWebDesVisiteursTable />
    </div>
  );
}
