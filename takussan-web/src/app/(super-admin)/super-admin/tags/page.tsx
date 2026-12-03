import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { fetchConsoleTagsAction } from '@/app/actions/console';
import { TagsManager } from '@/components/admin-tags/TagsManager';
import { PageDesReferentiels } from '@/components/admin/super/referentiels/PageDesReferentiels';
import { LectureIndisponible } from '@/components/admin/super/briques';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('superAdmin.referentiels.titres');
  return { title: t('tags') };
}

/** TCK-3057 (ADR-0142 § 4) — Référentiels › Équipements et tags : la liste de `GET admin/tags` (TCK-3056). */
export default async function SuperAdminTagsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/tags');
  if (reservee) return reservee;
  const result = await fetchConsoleTagsAction();

  return (
    <PageDesReferentiels onglet="tags">
      {result.ok && result.data ? <TagsManager initialTags={result.data.data} /> : <LectureIndisponible quoi="liste" />}
    </PageDesReferentiels>
  );
}
