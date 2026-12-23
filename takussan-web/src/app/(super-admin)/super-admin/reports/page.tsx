import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ReportingShell } from '@/components/reporting/ReportingShell';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

// TCK-3047 — « Rapports · Console Takussan ».
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.reports');
  return { title: t('metaTitle') };
}

type Props = {
  readonly searchParams?: Promise<{ tab?: string | string[] }>;
};

/**
 * TCK-3047 — Rapports : le rapport du mois, puis Revenu · Croissance · Fidélité des agences · Parcours de location.
 * Ouverte aux trois niveaux (`platform.reports.view`). L'en-tête, la sous-navigation et le bandeau sont rendus par
 * `ReportingShell` (client) : ses actions — mois, comparaison, export de l'onglet actif — ont un état.
 */
export default async function Page({ searchParams }: Props = {}) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/reports');
  if (reservee) return reservee;
  const { tab } = (await searchParams) ?? {};

  return <ReportingShell initialTab={typeof tab === 'string' ? tab : undefined} />;
}
