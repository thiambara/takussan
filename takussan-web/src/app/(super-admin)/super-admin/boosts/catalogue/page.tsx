import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { OffresEtPrix } from '@/components/admin/super/mise-en-avant/OffresEtPrix';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.boosts');
  return { title: t('metaTitleOnglet', { onglet: t('onglets.offres') }) };
}

/**
 * TCK-3048 (audit 10, chantier F) — « Offres et prix » : le catalogue, ses ventes du mois, la vente et le prix sous confirmation. Réservée au `super_admin` (`routes/api/admin-credits.php` ne déclare aucun
 * geste) : la garde serveur rend « Réservé » avant toute lecture, sans formulaire d'offre.
 */
export default async function SuperAdminBoostsOffresEtPrixPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/boosts/catalogue');
  if (reservee) return reservee;
  return <OffresEtPrix />;
}
