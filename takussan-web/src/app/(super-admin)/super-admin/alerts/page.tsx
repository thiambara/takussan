import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JournalDesAlertes } from '@/components/admin/super/alertes/JournalDesAlertes';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.alerts');
  return { title: t('metaTitle') };
}

/**
 * TCK-3039 (ADR-0142 § 7) — « Alertes », onglet « Déclenchées » : le journal, lu au geste `platform.health.view`
 * et réduit par l'API à ce que le niveau reçoit. L'onglet « Règles » est `/super-admin/alerts/rules`.
 */
export default async function SuperAdminAlertsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/alerts');
  if (reservee) return reservee;
  return <JournalDesAlertes />;
}
