import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PageDesIntegrations } from '@/components/admin/super/integrations';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.integrations');
  return { title: t('metaTitle') };
}

/**
 * TCK-3076 (audit 13 § 9, décision 8a) — Paramètres › Intégrations : les comptes de paiement des agences, en table par
 * agence, filtrables par l'adresse (`?agence=<id>`), et leur panneau. Réservée au `super_admin`.
 */
export default async function SuperAdminIntegrationsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/integrations');
  if (reservee) return reservee;
  return <PageDesIntegrations />;
}
