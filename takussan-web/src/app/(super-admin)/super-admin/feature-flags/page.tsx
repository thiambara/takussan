import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PageDesFonctionsActivables } from '@/components/admin/super/feature-flags';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.featureFlags');
  return { title: t('metaTitle') };
}

/**
 * TCK-3075 (audit 13 § 8, décision 10a) — Paramètres › Fonctions activables : une phrase par fonction, « Ouverte à »
 * en clair, « Pour vous » séparé de l'état général. Réservée au `super_admin`.
 */
export default async function SuperAdminFeatureFlagsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/feature-flags');
  if (reservee) return reservee;
  return <PageDesFonctionsActivables />;
}
