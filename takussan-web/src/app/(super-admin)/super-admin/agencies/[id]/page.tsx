import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AgencyDetailPage } from '@/components/admin/super/agency-detail';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.agencyDetail');
  return { title: t('metaTitle') };
}

type Params = Promise<{ id: string }>;

export default async function Page({ params }: { params: Params }) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/agencies/[id]');
  if (reservee) return reservee;
  const { id } = await params;
  const agencyId = Number(id);

  if (!Number.isInteger(agencyId) || agencyId <= 0) {
    notFound();
  }

  return <AgencyDetailPage agencyId={agencyId} />;
}
