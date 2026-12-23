import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Abonnements } from '@/components/admin/super/abonnements/Abonnements';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.plans');
  return { title: t('metaTitle') };
}

/**
 * TCK-3046 (audit 10, chantier C) — « Abonnements » : qui paie quoi (les abonnements des agences) et les plans de la
 * plateforme, édités dans un panneau qui dit l'impact. Réservée au `super_admin` (`admin/plans*`, `admin/subscriptions`).
 */
export default async function SuperAdminPlansPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/plans');
  if (reservee) return reservee;
  return <Abonnements />;
}
