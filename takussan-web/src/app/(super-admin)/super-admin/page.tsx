import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ConsoleQueues } from '@/components/admin/super/ConsoleQueues';
import { ConsoleRecentActivity } from '@/components/admin/super/ConsoleRecentActivity';
import { SystemMetricsGrid } from '@/components/admin/super/SystemMetricsGrid';
import { PageHeader } from '@/components/console';
import { AmorceLectures } from '@/components/providers/AmorceLectures';
import { lireAccueilConsole } from '@/lib/queries/accueil-console';
import { getOperatorToken } from '@/lib/session';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.pages.home');
  return { title: t('metaTitle') };
}

/**
 * TCK-360 — l'accueil de la console, inversé.
 *
 * L'ORDRE EST LE CONTENU : ce qui attend une action d'abord (les files), l'état de la plateforme
 * ensuite (les métriques), ce qui vient de se passer en bas (l'audit). La page précédente
 * commençait par huit nombres sans destination — la première chose qu'un super-admin y voyait
 * n'était pas ce qu'il avait à faire.
 *
 * TCK-1828 (P136.05) — les trois sections sont lues ici, avec le jeton de l'opérateur (celui du
 * relais `/api/super-admin/*`), et amorcées dans TanStack : elles rendent leurs données au premier
 * affichage. Une lecture en échec reste au navigateur.
 */
export default async function SuperAdminDashboardPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.home');
  const token = await getOperatorToken();
  const lectures = token ? await lireAccueilConsole(token) : [];

  return (
    <AmorceLectures lectures={lectures}>
      <div className="space-y-6">
        <PageHeader
          title={t('title')}
          description={t('subtitle')}
        />
        <ConsoleQueues />
        <section aria-labelledby="super-admin-metrics" className="space-y-3">
          <h2 id="super-admin-metrics" className="font-display text-base font-semibold text-foreground">
            {t('metricsTitle')}
          </h2>
          <SystemMetricsGrid />
        </section>
        <ConsoleRecentActivity />
      </div>
    </AmorceLectures>
  );
}
