import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { RadarAdvertiserCard } from '@/components/admin/super/radar/annonceur/RadarAdvertiserCard';
import { vueDesFiles } from '@/components/admin/super/radar/annonceur/files';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.radar.advertiser');
  return { title: t('metaTitle') };
}

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** TCK-3062 — la vue des files d'où l'on vient (`?queue=&q=&page=`) : une valeur répétée vaut sa première occurrence. */
function requeteDe(brute: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(brute)) {
    const premiere = Array.isArray(valeur) ? valeur[0] : valeur;
    if (premiere !== undefined) params.set(cle, premiere);
  }
  return params;
}

/**
 * TCK-2388 (ADR-0077) — la fiche d'un annonceur du Radar : identité, annonces, message d'accord. Un identifiant
 * qui n'est pas un entier positif est un 404 ; l'API rend 403 sans `platform.radar.operate`.
 */
export default async function SuperAdminRadarAdvertiserPage({ params, searchParams }: { params: Params; searchParams?: SearchParams }) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/radar/advertisers/[id]');
  if (reservee) return reservee;
  const { id } = await params;
  const advertiserId = Number(id);

  if (!Number.isInteger(advertiserId) || advertiserId <= 0) {
    notFound();
  }

  return <RadarAdvertiserCard id={advertiserId} vue={vueDesFiles(requeteDe((await searchParams) ?? {}))} />;
}
