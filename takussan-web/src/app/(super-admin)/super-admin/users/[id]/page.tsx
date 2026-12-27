import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { UserDetailPage } from '@/components/admin/super/user-detail';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.userDetail');
  // TCK-3087 — le nom de la personne n'est connu qu'à la lecture (cliente, journalisée : lire ici tracerait une
  // consultation de plus, et lirait avant la garde) : la fiche pose alors « <nom> · Console Takussan » (`useTitreDeLOnglet`).
  return { title: t('metaTitle') };
}

type Params = Promise<{ id: string }>;

export default async function Page({ params }: { params: Params }) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/users/[id]');
  if (reservee) return reservee;
  const { id } = await params;
  const userId = Number(id);

  if (!Number.isInteger(userId) || userId <= 0) {
    notFound();
  }

  return <UserDetailPage userId={userId} />;
}
