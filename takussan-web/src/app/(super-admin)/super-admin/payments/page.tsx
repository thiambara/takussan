import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PaymentsConsole } from '@/components/admin/super/payments';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.payments');
  return { title: t('metaTitle') };
}

/**
 * TCK-3042 (audit 10, chantier A) — « Paiements » : l'argent qui n'arrive pas, nommé (agence, bien, locataire), et les
 * notifications des fournisseurs en onglet. Réservée au `super_admin` (`admin/payments*` ne déclare aucun geste).
 */
export default async function SuperAdminPaymentsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/payments');
  if (reservee) return reservee;
  return <PaymentsConsole />;
}
