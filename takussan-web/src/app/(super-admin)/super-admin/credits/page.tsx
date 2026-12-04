import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Credits } from '@/components/admin/super/credits/Credits';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.credits');
  return { title: t('metaTitle') };
}

/**
 * TCK-3049 (audit 10, chantier G) — « Crédits » : les crédits en circulation et les portefeuilles des agences. Réservée
 * au `super_admin` (`admin/credit-wallets*` ne déclare aucun geste).
 */
export default async function SuperAdminCreditsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/credits');
  if (reservee) return reservee;
  return <Credits />;
}
