import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { DemandeDePassage, IdentifiantInvalide } from '@/components/admin/super/passages/DemandeDePassage';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.upgradeRequests.demande');
  // Le nom de la demandeuse n'est connu qu'à la lecture (cliente, journalisée) : le composant pose alors
  // « Demande de <nom> · Console Takussan » (`<title>` de React 19).
  return { title: t('metaTitle') };
}

type Params = Promise<{ id: string }>;

/**
 * TCK-3086 (audit 09, chantier F ; décision 3b) — une demande de passage, en page, avec sa colonne de décision. Garde
 * de page AVANT toute lecture (TCK-3037).
 */
export default async function SuperAdminAgencyUpgradeRequestPage({ params }: { params: Params }) {
  const reservee = await garderPageDeConsole('/super-admin/agency-upgrade-requests/[id]');
  if (reservee) return reservee;
  const { id } = await params;
  const demandeId = Number(id);
  if (!Number.isInteger(demandeId) || demandeId <= 0) return <IdentifiantInvalide />;
  return <DemandeDePassage id={demandeId} />;
}
