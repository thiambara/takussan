import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { CatalogueDesBiens } from '@/components/admin/super/biens/CatalogueDesBiens';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.properties');
  return { title: t('metaTitle') };
}

/**
 * TCK-3053 (audit 11 § 2, chantier B) — « Biens » : le catalogue de tous les biens de toutes les agences. La page est
 * réservée au `super_admin` (inventaire, entrée `biens`) : un `support` ou un `viewer` lit « Réservé », par URL comme
 * par une tuile de l'accueil, et AUCUNE lecture ne part — jamais « Aucun bien à afficher » à qui n'a pas le droit.
 * (Ce docblock disait « can assume `super_admin` » : faux depuis ADR-0047, qui ouvre la console à `support` et
 * `viewer`.)
 */
export default async function SuperAdminPropertiesPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/properties');
  if (reservee) return reservee;
  return <CatalogueDesBiens />;
}
