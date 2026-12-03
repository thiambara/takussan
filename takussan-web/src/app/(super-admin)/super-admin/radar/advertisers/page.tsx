import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RadarAdvertiserList } from '@/components/admin/super/radar/annonceur/RadarAdvertiserList';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.radar.advertisers');
  return { title: t('metaTitle') };
}

/**
 * TCK-2388 (ADR-0077) → TCK-3061 — les six files d'annonceurs du Radar (« Réponses à lire » en tête), la file, la
 * recherche et la page dans l'adresse. L'API rend 403 sans `platform.radar.operate` : la garde ci-dessous, puis celle de
 * la liste, rendent « Réservé » sans rien demander.
 */
export default async function SuperAdminRadarAdvertisersPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/radar/advertisers');
  if (reservee) return reservee;
  return <RadarAdvertiserList />;
}
