import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { MaintenanceConsole } from '@/components/admin/super/maintenance';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.maintenance');
  return { title: t('metaTitle') };
}

/**
 * TCK-3074 — H1 « Maintenance », `<title>` « Maintenance · Console Takussan ». La page entière (en-tête, carte d'état,
 * historique, gestes) vit dans `MaintenanceConsole` : le bouton d'en-tête et l'assistant partagent leur état.
 */
export default async function SuperAdminMaintenancePage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page (`super_admin`), « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/system/maintenance');
  if (reservee) return reservee;
  return <MaintenanceConsole />;
}
