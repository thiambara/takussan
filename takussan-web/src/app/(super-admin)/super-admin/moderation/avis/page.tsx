import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { FileDeModeration } from '@/components/admin/super/moderation/FileDeModeration';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.moderation');
  return { title: t('metaTitleAvis') };
}

/** TCK-3052 — « Modération », onglet Avis : la même file, l'avis lisible (note, titre, texte, auteur sans contact). */
export default async function SuperAdminModerationAvisPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/moderation/avis');
  if (reservee) return reservee;
  return <FileDeModeration onglet="review" />;
}
