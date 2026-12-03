import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PageDesParametres } from '@/components/admin/super/platform-settings';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.settings');
  return { title: t('metaTitle') };
}

/**
 * TCK-3075 (audit 13 § 7, décision 7a) — Paramètres › Plateforme : les réglages de toute la plateforme, un sommaire,
 * une seule barre d'enregistrement, le récapitulatif « avant → après ». Réservée au `super_admin`.
 */
export default async function SuperAdminSettingsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/settings');
  if (reservee) return reservee;
  return <PageDesParametres />;
}
