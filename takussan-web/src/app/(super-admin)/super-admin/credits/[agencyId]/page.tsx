import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { Portefeuille } from '@/components/admin/super/credits/Portefeuille';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

/**
 * Statique : le nom de l'agence n'est pas lu ici (une lecture serveur hors de la garde). Le portefeuille pose
 * « <agence> · Crédits · Console Takussan » dans le navigateur, une fois sa lecture faite.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.credits');
  return { title: t('metaTitlePortefeuilleSansNom') };
}

type Params = Promise<{ agencyId: string }>;

/** TCK-3049 (audit 10, chantier G) — le portefeuille d'une agence : lots, historique, journal, ajustement. */
export default async function Page({ params }: { params: Params }) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/credits/[agencyId]');
  if (reservee) return reservee;
  const { agencyId } = await params;
  const id = Number(agencyId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  return <Portefeuille agencyId={id} />;
}
