import type { Metadata } from 'next';
import { getMeAction } from '@/app/actions/auth';
import { isAdmin, isAgent, isOwner } from '@/lib/roles';
import { getTranslations } from 'next-intl/server';
import { VisitesParLeTemps } from '@/components/visits/par-le-temps/VisitesParLeTemps';
import { MesVisites } from '@/components/visits/client/MesVisites';
import type { User } from '@/types/user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard.pages.visits');
  if (litParLeTemps((await getMeAction()).roles)) return { title: t('title') };
  return { title: (await getTranslations('visits.client'))('titre') };
}

/** TCK-2587 — le personnel et le bailleur lisent les visites PAR LE TEMPS ; les autres, « Mes visites ». L'onglet suit le H1. */
const litParLeTemps = (roles: User['roles']) => isAgent(roles) || isAdmin(roles) || isOwner(roles);

export default async function Page() {
  const t = await getTranslations('dashboard.pages.visits');
  const user = await getMeAction();

  // Aujourd'hui, À confirmer, À clore, Plus tard ; les onglets de statut restent sous « Par statut » / « Toutes ».
  if (litParLeTemps(user.roles)) {
    return <VisitesParLeTemps titre={t('title')} />;
  }

  // TCK-2587 (lot C) — le client lit « Mes visites » : la prochaine visite, l'avis à donner, les
  // demandes en attente, les passées. Il ouvrait sur l'onglet « Demandées 0 » (AC6).
  const tClient = await getTranslations('visits.client');
  return <MesVisites titre={tClient('titre')} />;
}
