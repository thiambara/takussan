import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { FileDesPassages } from '@/components/admin/super/passages/FileDesPassages';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.upgradeRequests');
  return { title: t('metaTitle') };
}

/**
 * TCK-3086 (audit 09, chantier F ; décision 3b) — la file des passages en agence. La page est serveur pour son
 * `<title>` (« Passages en agence · Console Takussan ») et sa garde (TCK-3037 : réservée au `super_admin` — sans le
 * geste, « Réservé » et rien de lu) ; la file, son URL et ses lectures vivent dans le composant client.
 */
export default async function SuperAdminAgencyUpgradeRequestsPage() {
  const reservee = await garderPageDeConsole('/super-admin/agency-upgrade-requests');
  if (reservee) return reservee;
  return <FileDesPassages />;
}
