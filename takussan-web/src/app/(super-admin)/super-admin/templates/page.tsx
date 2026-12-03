import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ModelesDeNotification } from '@/components/admin/super/notification-templates';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.templates');
  return { title: t('metaTitle') };
}

/**
 * TCK-3058 — « Modèles de notification » : l'éditeur et l'aperçu vivant côte à côte, la portée dite (`meta` de la
 * liste). `<title>` « Modèles de notification · Console Takussan ».
 */
export default async function SuperAdminTemplatesPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page (`super_admin`), « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/templates');
  if (reservee) return reservee;
  return <ModelesDeNotification />;
}
