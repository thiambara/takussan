import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { FileDeModeration } from '@/components/admin/super/moderation/FileDeModeration';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { redirectionVersLesAvis } from '@/lib/queries/moderation-dossiers';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.moderation');
  return { title: t('metaTitle') };
}

/**
 * TCK-3052 (audit 11, chantier A, décision 1a) — « Modération », onglet Biens : la file en dossiers (un par objet
 * jugé), la liste de 40 px et le dossier de 480 px qui montre l'objet. Ouverte au `support` en lecture
 * (`platform.moderation.view`) ; décider reste au `super_admin`.
 */
export default async function SuperAdminModerationPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/moderation');
  if (reservee) return reservee;
  // AC6 — les liens d'avant (`?filter[type]=review` : l'accueil, le sujet d'un avis) mènent à l'onglet Avis.
  const versLesAvis = redirectionVersLesAvis(await searchParams);
  if (versLesAvis) redirect(versLesAvis);
  return <FileDeModeration onglet="property" />;
}
