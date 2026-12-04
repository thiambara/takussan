import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { FileDePropositions } from '@/components/admin/super/FileDePropositions';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.referentiels.titres');
  return { title: t('proposals') };
}

/**
 * TCK-633 (AC5, ADR-0062 §7), TCK-3057 (ADR-0142 § 4) — Référentiels › Propositions : la file UNIQUE des équipements
 * et des quartiers saisis hors des listes (TCK-3056).
 */
export default async function SuperAdminTagProposalsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/tags/proposals');
  if (reservee) return reservee;
  return <FileDePropositions />;
}
