import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ReglesDesAlertes } from '@/components/admin/super/alertes/ReglesDesAlertes';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.alerts');
  return { title: t('metaTitleRegles') };
}

/** TCK-3039 (ADR-0142 § 7) — « Alertes », onglet « Règles » : `super_admin` seul (`admin/alert-rules`). */
export default async function SuperAdminAlertRulesPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/alerts/rules');
  if (reservee) return reservee;
  return <ReglesDesAlertes />;
}
