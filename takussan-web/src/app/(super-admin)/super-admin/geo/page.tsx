import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { QuartiersDuReferentiel } from '@/components/admin/super/referentiels/QuartiersDuReferentiel';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.referentiels.titres');
  return { title: t('geo') };
}

/**
 * TCK-2844 (ADR-0109), TCK-3027, TCK-3057 (ADR-0142 § 4, décision 4a) — Référentiels › Quartiers : les quartiers
 * approuvés, l'état de leur photo et de leurs textes, et la fiche d'un quartier. La file des propositions qui vivait
 * ici est dans « Propositions ».
 */
export default async function SuperAdminGeoPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/geo');
  if (reservee) return reservee;
  return <QuartiersDuReferentiel />;
}
