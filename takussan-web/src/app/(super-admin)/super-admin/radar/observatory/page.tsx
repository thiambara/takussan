import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RadarObservatoire } from '@/components/admin/super/radar/observatoire/RadarObservatoire';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.radar.observatory');
  return { title: t('metaTitle') };
}

/** TCK-2393 (ADR-0083) — l'observatoire du Radar : classement des annonceurs et marché. L'API rend 403 sans `platform.radar.operate`. */
export default async function SuperAdminRadarObservatoryPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/radar/observatory');
  if (reservee) return reservee;
  return <RadarObservatoire />;
}
