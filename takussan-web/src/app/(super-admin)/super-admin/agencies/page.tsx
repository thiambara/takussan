import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ListeDesAgences } from '@/components/admin/super/agences/ListeDesAgences';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.agencies');
  return { title: t('metaTitle') };
}

/**
 * TCK-3083 (audit 09, chantier A) — la table de pilotage des agences. La page est serveur pour son `<title>`
 * (« Agences · Console Takussan ») et sa garde (TCK-3037 : sans le geste, « Réservé » et rien de lu) ; la liste, son
 * URL et sa lecture vivent dans le composant client.
 */
export default async function SuperAdminAgenciesPage() {
  const reservee = await garderPageDeConsole('/super-admin/agencies');
  if (reservee) return reservee;
  return <ListeDesAgences />;
}
