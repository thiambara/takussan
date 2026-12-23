import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Mesure } from '@/components/admin/super/mise-en-avant/Mesure';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.boosts');
  return { title: t('metaTitleOnglet', { onglet: t('onglets.mesure') }) };
}

/**
 * TCK-3048 (audit 10, chantier F) — « Mesure » : impressions, clics, taux de clic, crédits dépensés ; les jours à zéro gardés. Réservée au `super_admin` (`routes/api/admin-credits.php` ne déclare aucun
 * geste) : la garde serveur rend « Réservé » avant toute lecture, sans formulaire d'offre.
 */
export default async function SuperAdminBoostsMesurePage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/boosts/stats');
  if (reservee) return reservee;
  return <Mesure />;
}
