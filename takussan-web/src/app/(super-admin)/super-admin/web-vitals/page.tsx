import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { VitesseDuSite } from '@/components/admin/super/SignauxWebDesVisiteurs';
import { AmorceLectures } from '@/components/providers/AmorceLectures';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { lireSignauxWeb } from '@/lib/queries/super-admin-web-vitals-server';
import { getOperatorToken } from '@/lib/session';

// TCK-3079 — « Vitesse du site · Console Takussan » ; le H1 est celui de Rapports.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.webVitals');
  return { title: t('metaTitle') };
}

/**
 * TCK-3025 (ADR-0141 § 6) — `/super-admin/web-vitals` : les Core Web Vitals des vrais visiteurs du site public, par
 * type de page. TCK-3079 (ADR-0142 § 4, décision 1a) — un ONGLET de Rapports : même en-tête, même `SousNavigation`
 * (l'onglet est cette route : l'adresse ne change pas, les liens déjà donnés restent bons). Lue au geste
 * `platform.reports.view`, les trois niveaux.
 */
export default async function SuperAdminWebVitalsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/web-vitals');
  if (reservee) return reservee;
  const token = await getOperatorToken();
  const lectures = token ? await lireSignauxWeb(token) : [];

  return (
    <AmorceLectures lectures={lectures}>
      <VitesseDuSite />
    </AmorceLectures>
  );
}
