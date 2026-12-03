import { getTranslations } from 'next-intl/server';
import { fetchConsoleTagsAction } from '@/app/actions/console';
import { TagsManager } from '@/components/admin-tags/TagsManager';
import { PageHeader } from '@/components/console';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';

export const dynamic = 'force-dynamic';

export default async function SuperAdminTagsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/tags');
  if (reservee) return reservee;
  const t = await getTranslations('superAdmin.pages.tags');
  const result = await fetchConsoleTagsAction();
  const tags = result.ok && result.data ? result.data.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        dessous={<SousNavigation />}
      />
      {!result.ok ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
          {t('loadError')} {result.message}
        </div>
      ) : (
        <TagsManager initialTags={tags} />
      )}
    </div>
  );
}
