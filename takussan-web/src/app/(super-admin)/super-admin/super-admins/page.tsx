import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PageDesOperateurs } from '@/components/admin/super/operateurs/PageDesOperateurs';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.operateurs');
  return { title: t('metaTitle') };
}

/**
 * TCK-3088 (audit 09 § 7, chantier H ; décision 5a) — « Opérateurs » : qui a les clés de la console, à quel niveau,
 * avec quelle protection. Réservée au `super_admin` (`admin/super-admins` ne déclare aucun geste).
 */
export default async function SuperAdminsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/super-admins');
  if (reservee) return reservee;
  return <PageDesOperateurs />;
}
