import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AgencesDansLAnnuaire } from '@/components/admin/super/mise-en-avant/AgencesDansLAnnuaire';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.boosts');
  return { title: t('metaTitleOnglet', { onglet: t('onglets.annuaire') }) };
}

/**
 * TCK-3048 (audit 10, chantier F) — « Agences dans l'annuaire » : la place en tête de l'annuaire d'une ville (ADR-0092), offerte ou achetée. Réservée au `super_admin` (`routes/api/admin-credits.php` ne déclare aucun
 * geste) : la garde serveur rend « Réservé » avant toute lecture, sans formulaire d'offre.
 */
export default async function SuperAdminBoostsAgencesDansLAnnuairePage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/boosts/agences');
  if (reservee) return reservee;
  return <AgencesDansLAnnuaire />;
}
