import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { RadarAdvertiserCard } from '@/components/admin/super/radar/annonceur/RadarAdvertiserCard';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.radar.advertiser');
  return { title: t('metaTitle') };
}

type Params = Promise<{ id: string }>;

/**
 * TCK-2388 (ADR-0077) — la fiche d'un annonceur du Radar : identité, annonces, message d'accord. Un identifiant
 * qui n'est pas un entier positif est un 404 ; l'API rend 403 sans `platform.radar.operate`.
 */
export default async function SuperAdminRadarAdvertiserPage({ params }: { params: Params }) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/radar/advertisers/[id]');
  if (reservee) return reservee;
  const { id } = await params;
  const advertiserId = Number(id);

  if (!Number.isInteger(advertiserId) || advertiserId <= 0) {
    notFound();
  }

  return <RadarAdvertiserCard id={advertiserId} />;
}
