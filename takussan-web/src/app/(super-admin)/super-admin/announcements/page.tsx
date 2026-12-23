import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AnnouncementsConsole } from '@/components/admin/super/announcements';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.announcements');
  return { title: t('metaTitle') };
}

/**
 * TCK-3055 (audit 11 § 7, chantier C) — Console › Annonces : la table des bandeaux et le composeur en tiroir, réservés
 * au `super_admin` (entrée `annonces` de l'inventaire).
 */
export default async function SuperAdminAnnouncementsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/announcements');
  if (reservee) return reservee;
  return <AnnouncementsConsole />;
}
