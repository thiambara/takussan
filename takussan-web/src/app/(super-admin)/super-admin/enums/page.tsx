import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ValeursMetier } from '@/components/admin/super/business-enums';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.referentiels.titres');
  return { title: t('enums') };
}

/** TCK-3057 (ADR-0142 § 4) — Référentiels › Valeurs métier : les quatre listes, en lecture, libellées par le dictionnaire. */
export default async function SuperAdminEnumsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/enums');
  if (reservee) return reservee;
  return <ValeursMetier />;
}
