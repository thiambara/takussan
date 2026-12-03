import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Reversements } from '@/components/admin/super/reversements/Reversements';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.payouts');
  return { title: t('metaTitle') };
}

/**
 * TCK-3044 (audit 10, chantier B) — « Reversements » : l'argent qui part vers les agences, par étapes (clôturer,
 * approuver par une autre personne, payer). Réservée au `super_admin` (`admin/payouts*` ne déclare aucun geste).
 */
export default async function SuperAdminPayoutsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/payouts');
  if (reservee) return reservee;
  return <Reversements />;
}
