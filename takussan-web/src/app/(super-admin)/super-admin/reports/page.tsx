import { getTranslations } from 'next-intl/server';
import { ReportingShell } from '@/components/reporting/ReportingShell';
import { PageHeader } from '@/components/console';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';

type Props = {
  readonly searchParams?: Promise<{ tab?: string | string[] }>;
};

export default async function Page({ searchParams }: Props = {}) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/reports');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.reports');
  const { tab } = (await searchParams) ?? {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        dessous={<SousNavigation />}
      />
      <ReportingShell initialTab={typeof tab === 'string' ? tab : undefined} />
    </div>
  );
}
